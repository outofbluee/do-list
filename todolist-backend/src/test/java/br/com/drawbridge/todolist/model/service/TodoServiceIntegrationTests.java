package br.com.drawbridge.todolist.model.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import java.time.LocalDate;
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
		var first = service.create("Read", null, 3, null).getFirst();
		var due = LocalDate.of(2024, 2, 29);
		var tasks = service.create("Read", "Chapter one", 1, due);

		assertThat(tasks).extracting(Todo::getPriority).containsExactly(1, 3);
		var second = tasks.getFirst();
		assertThat(second.getId()).isNotNull().isNotEqualTo(first.getId());
		assertThat(second.isDone()).isFalse();
		assertThat(first.getDueDate()).isNull();
		assertThat(second.getDueDate()).isEqualTo(due);
		assertThat(repository.findById(second.getId())).hasValueSatisfying(saved ->
				assertThat(saved).usingRecursiveComparison().isEqualTo(second));
		assertThat(repository.findById(first.getId())).hasValueSatisfying(saved ->
				assertThat(saved).usingRecursiveComparison().isEqualTo(first));
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void editPersistsFieldsAndReordersTasksWithTheSameState(boolean done) {
		var task = service.create("Write", "Notes", 3, null).getFirst();
		var other = service.create("Read", null, 2, null).getFirst();
		service.setDone(task.getId(), done);
		service.setDone(other.getId(), done);

		var due = LocalDate.of(2027, 1, 15);
		var tasks = service.edit(task.getId(), "Buy coffee", null, 2, due);

		assertThat(tasks).extracting(Todo::getName).containsExactly("Buy coffee", "Read");
		var saved = repository.findById(task.getId()).orElseThrow();
		assertThat(saved.isDone()).isEqualTo(done);
		assertThat(saved.getName()).isEqualTo("Buy coffee");
		assertThat(saved.getDescription()).isNull();
		assertThat(saved.getPriority()).isEqualTo(2);
		assertThat(saved.getDueDate()).isEqualTo(due);
	}

	@Test
	void changesAndRemovesDueDateAcrossTransactions() {
		var id = service.create("Task", null, 1, LocalDate.of(1000, 1, 1)).getFirst().getId();
		assertThat(repository.findById(id).orElseThrow().getDueDate()).isEqualTo(LocalDate.of(1000, 1, 1));
		service.edit(id, "Task", null, 1, LocalDate.of(9999, 12, 31));
		assertThat(repository.findById(id).orElseThrow().getDueDate()).isEqualTo(LocalDate.of(9999, 12, 31));
		service.edit(id, "Task", null, 1, null);
		assertThat(repository.findById(id).orElseThrow().getDueDate()).isNull();
	}

	@Test
	void completionAndReopeningPersistOncePerTransition(@Autowired EntityManagerFactory factory) {
		var due = LocalDate.of(2024, 2, 29);
		var task = service.create("Read", "Chapter one", 1, due).getFirst();
		service.create("Write", null, 3, null);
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
				assertThat(saved.getDueDate()).isEqualTo(due);
			}
		} finally {
			statistics.setStatisticsEnabled(previous);
		}
	}

	@Test
	void editPersistsEmptyDescriptionOnTheExistingRow() {
		var id = service.create("Read", null, 1, null).getFirst().getId();
		service.setDone(id, true);

		var tasks = service.edit(id, "Write", "", 3, null);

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
		var id = service.create("Read", null, 1, null).getFirst().getId();
		service.setDone(id, done);

		assertThat(service.delete(id)).isEmpty();
		assertThat(repository.findById(id)).isEmpty();
		assertThatThrownBy(() -> service.delete(id)).isInstanceOf(TodoNotFoundException.class);
		assertThatThrownBy(() -> service.edit(id, "Write", "", 3, null)).isInstanceOf(TodoNotFoundException.class);
		assertThatThrownBy(() -> service.setDone(id, !done)).isInstanceOf(TodoNotFoundException.class);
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

		assertThatThrownBy(() -> service.create("Read", null, 1, null))
				.isInstanceOf(IllegalStateException.class).hasMessage("List refresh failed");

		assertThat(repository.count()).isZero();
	}

	@Test
	void databaseWriteFailureLeavesOriginalFieldsAndStateIntact() {
		var due = LocalDate.of(2024, 2, 29);
		var task = service.create("Read", "Chapter one", 1, due).getFirst();

		// Bypass MVC validation to exercise the actual column length constraint at flush.
		assertThatThrownBy(() -> service.edit(task.getId(), "Write", "x".repeat(256), 3, due.plusDays(1)))
				.isInstanceOf(DataIntegrityViolationException.class);

		var saved = repository.findById(task.getId()).orElseThrow();
		assertThat(saved).usingRecursiveComparison().isEqualTo(task);
	}
}
