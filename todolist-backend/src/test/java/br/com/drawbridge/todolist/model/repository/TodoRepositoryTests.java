package br.com.drawbridge.todolist.model.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase.Replace.NONE;

import java.sql.Types;
import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.test.context.ActiveProfiles;

import br.com.drawbridge.todolist.H2TestDataSourceConfiguration;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.service.TodoService;
import jakarta.persistence.EntityManager;

@DataJpaTest
@AutoConfigureTestDatabase(replace = NONE)
@ActiveProfiles("test")
@Import(H2TestDataSourceConfiguration.class)
class TodoRepositoryTests {

	@Autowired
	private TodoRepository repository;

	@Autowired
	private EntityManager entityManager;

	@Test
	void savesTaskWithGeneratedIdAndReadsItsFieldsBack() {
		var task = new Todo("Buy coffee", "Get whole beans", 2, null);

		var saved = repository.saveAndFlush(task);

		assertThat(saved.getId()).isNotNull();
		entityManager.clear();
		assertThat(repository.findById(saved.getId())).hasValueSatisfying(reloaded -> {
			assertThat(reloaded.getName()).isEqualTo("Buy coffee");
			assertThat(reloaded.getDescription()).isEqualTo("Get whole beans");
			assertThat(reloaded.getPriority()).isEqualTo(2);
			assertThat(reloaded.isDone()).isFalse();
		});
	}

	@Test
	void listsPendingTasksFirstThenSortsByPriorityAndName() {
		var completed = new Todo("Archive receipts", "", 1, null);
		completed.setDone(true);
		repository.saveAllAndFlush(List.of(
				completed,
				new Todo("Write notes", "", 1, null),
				new Todo("Arrange files", "", 3, null),
				new Todo("Check mail", "", 2, null),
				new Todo("Read book", "", 1, null)));
		entityManager.clear();
		var service = new TodoService(repository);

		var tasks = service.list();

		assertThat(tasks).extracting(Todo::getName)
				.containsExactly("Read book", "Write notes", "Check mail", "Arrange files", "Archive receipts");
	}

	@Test
	void persistsCompletionOfExistingTask() {
		var task = repository.saveAndFlush(new Todo("Read book", "", 2, null));
		var id = task.getId();
		entityManager.detach(task);
		task.setDone(true);

		repository.saveAndFlush(task);

		entityManager.clear();
		assertThat(repository.findById(id)).hasValueSatisfying(reloaded -> assertThat(reloaded.isDone()).isTrue());
	}

	@Test
	void dueDateIsAPlainSqlDate(@Autowired JdbcTemplate jdbc) {
		var date = LocalDate.of(1582, 10, 10);
		var id = repository.saveAndFlush(new Todo("Task", null, 1, date)).getId();
		entityManager.clear();

		assertThat(repository.findById(id).orElseThrow().getDueDate()).isEqualTo(date);
		var type = jdbc.query("select due_date from todos", (ResultSetExtractor<Integer>)
				rows -> rows.getMetaData().getColumnType(1));
		assertThat(type).isEqualTo(Types.DATE);
	}

	@Test
	void deletesTaskById() {
		var task = repository.saveAndFlush(new Todo("Read book", "", 2, null));

		repository.deleteById(task.getId());
		repository.flush();

		entityManager.clear();
		assertThat(repository.findById(task.getId())).isEmpty();
	}
}
