package br.com.drawbridge.todolist.model.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import java.util.List;

import org.hibernate.SessionFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import br.com.drawbridge.todolist.exception.TodoNotFoundException;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.repository.TodoRepository;
import jakarta.persistence.EntityManagerFactory;

@SpringBootTest
@ActiveProfiles("test")
class TodoServiceIntegrationTests {

	@Autowired
	private TodoService service;

	@MockitoSpyBean
	private TodoRepository repository;

	@AfterEach
	void clearTasks() {
		repository.deleteAllInBatch();
	}

	@Test
	void createsNewPendingTasksAndReturnsTheUpdatedOrder() {
		var first = service.create("Read", null, 3).getFirst();
		var tasks = service.create("Read", "Chapter one", 1);

		assertThat(tasks).extracting(Todo::getPriority).containsExactly(1, 3);
		var second = tasks.getFirst();
		assertThat(second.getId()).isNotNull().isNotEqualTo(first.getId());
		assertThat(second.isDone()).isFalse();
		assertThat(repository.findById(second.getId())).hasValueSatisfying(saved ->
				assertThat(saved).usingRecursiveComparison().isEqualTo(second));
		assertThat(repository.findById(first.getId())).hasValueSatisfying(saved ->
				assertThat(saved).usingRecursiveComparison().isEqualTo(first));
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void editPersistsFieldsAndReordersTasksWithTheSameState(boolean done) {
		var task = service.create("Write", "Notes", 3).getFirst();
		var other = service.create("Read", null, 2).getFirst();
		service.setDone(task.getId(), done);
		service.setDone(other.getId(), done);

		var tasks = service.edit(task.getId(), "Buy coffee", null, 2);

		assertThat(tasks).extracting(Todo::getName).containsExactly("Buy coffee", "Read");
		var saved = repository.findById(task.getId()).orElseThrow();
		assertThat(saved.isDone()).isEqualTo(done);
		assertThat(saved.getName()).isEqualTo("Buy coffee");
		assertThat(saved.getDescription()).isNull();
		assertThat(saved.getPriority()).isEqualTo(2);
	}

	@Test
	void completionAndReopeningPersistOncePerTransition(@Autowired EntityManagerFactory factory) {
		var task = service.create("Read", "Chapter one", 1).getFirst();
		service.create("Write", null, 3);
		var statistics = factory.unwrap(SessionFactory.class).getStatistics();
		boolean previous = statistics.isStatisticsEnabled();
		statistics.setStatisticsEnabled(true);
		try {
			for (boolean done : new boolean[] {true, false}) {
				long before = statistics.getEntityUpdateCount();
				var tasks = service.setDone(task.getId(), done);
				var repeated = service.setDone(task.getId(), done);

				assertThat(statistics.getEntityUpdateCount()).isEqualTo(before + 1);
				var expectedNames = done ? List.of("Write", "Read") : List.of("Read", "Write");
				assertThat(tasks).extracting(Todo::getName).containsExactlyElementsOf(expectedNames);
				assertThat(repeated).usingRecursiveComparison().isEqualTo(tasks);
				var saved = repository.findById(task.getId()).orElseThrow();
				assertThat(saved.isDone()).isEqualTo(done);
				assertThat(saved.getName()).isEqualTo("Read");
				assertThat(saved.getDescription()).isEqualTo("Chapter one");
				assertThat(saved.getPriority()).isEqualTo(1);
			}
		} finally {
			statistics.setStatisticsEnabled(previous);
		}
	}

	@Test
	void legacyUpdatePersistsAllFieldsOnTheExistingRow() {
		var id = service.create("Read", null, 1).getFirst().getId();

		var tasks = service.updateLegacy(id, "Write", "", true, 3);

		assertThat(tasks).hasSize(1);
		var saved = repository.findById(id).orElseThrow();
		assertThat(saved.getName()).isEqualTo("Write");
		assertThat(saved.getDescription()).isEmpty();
		assertThat(saved.getPriority()).isEqualTo(3);
		assertThat(saved.isDone()).isTrue();
		assertThat(tasks.getFirst()).usingRecursiveComparison().isEqualTo(saved);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void deletionLeavesNoTaskForSubsequentOperations(boolean done) {
		var id = service.create("Read", null, 1).getFirst().getId();
		service.setDone(id, done);

		assertThat(service.delete(id)).isEmpty();
		assertThat(repository.findById(id)).isEmpty();
		assertThatThrownBy(() -> service.delete(id)).isInstanceOf(TodoNotFoundException.class);
		assertThatThrownBy(() -> service.edit(id, "Write", "", 3)).isInstanceOf(TodoNotFoundException.class);
		assertThatThrownBy(() -> service.setDone(id, !done)).isInstanceOf(TodoNotFoundException.class);
		assertThatThrownBy(() -> service.updateLegacy(id, "Write", "", done, 3))
				.isInstanceOf(TodoNotFoundException.class);
		assertThat(repository.count()).isZero();
	}

	@Test
	void rollsBackInsertIfRefreshingTheListFails(@Autowired JdbcTemplate jdbc) {
		assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
		doAnswer(invocation -> {
			assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isTrue();
			assertThat(jdbc.queryForObject("select count(*) from todos", Long.class)).isEqualTo(1L);
			throw new IllegalStateException("List refresh failed");
		}).when(repository).findAll(any(Sort.class));

		assertThatThrownBy(() -> service.create("Read", null, 1))
				.isInstanceOf(IllegalStateException.class).hasMessage("List refresh failed");

		assertThat(repository.count()).isZero();
	}

	@Test
	void databaseWriteFailureLeavesOriginalFieldsAndStateIntact() {
		var task = service.create("Read", "Chapter one", 1).getFirst();

		// Bypass MVC validation to exercise the actual column length constraint at flush.
		assertThatThrownBy(() -> service.updateLegacy(task.getId(), "Write", "x".repeat(256), true, 3))
				.isInstanceOf(DataIntegrityViolationException.class);

		var saved = repository.findById(task.getId()).orElseThrow();
		assertThat(saved).usingRecursiveComparison().isEqualTo(task);
	}
}
