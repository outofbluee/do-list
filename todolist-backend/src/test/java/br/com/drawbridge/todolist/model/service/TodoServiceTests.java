package br.com.drawbridge.todolist.model.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.stream.Stream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Sort;

import br.com.drawbridge.todolist.exception.TodoNotFoundException;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.repository.TodoRepository;

@ExtendWith(MockitoExtension.class)
class TodoServiceTests {

	private static final Sort LIST_ORDER = Sort.by(Sort.Direction.ASC, "done", "priority", "name");

	@Mock
	private TodoRepository repository;

	private TodoService service;

	@BeforeEach
	void setUp() {
		service = new TodoService(repository);
	}

	@Test
	void createSavesTaskBeforeReturningRefreshedList() {
		var task = new Todo("Buy coffee", "", 1);
		var existing = new Todo("Read book", "", 2);
		when(repository.findAll(LIST_ORDER)).thenReturn(List.of(task, existing));

		var result = service.create("Buy coffee", "", 1);

		var calls = inOrder(repository);
		var created = ArgumentCaptor.forClass(Todo.class);
		calls.verify(repository).save(created.capture());
		calls.verify(repository).findAll(LIST_ORDER);
		assertThat(created.getValue().getId()).isNull();
		assertThat(created.getValue().isDone()).isFalse();
		assertThat(created.getValue()).usingRecursiveComparison().isEqualTo(task);
		assertThat(result).containsExactly(task, existing);
	}

	@Test
	void listRequestsAscendingOrderByDonePriorityAndName() {
		var first = new Todo("Buy coffee", "", 1);
		var second = new Todo("Read book", "", 2);
		when(repository.findAll(LIST_ORDER)).thenReturn(List.of(first, second));

		var result = service.list();

		verify(repository).findAll(LIST_ORDER);
		assertThat(result).containsExactly(first, second);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void editChangesOnlyEditableFields(boolean done) {
		var task = existingTask(done);

		var result = service.edit(5L, "Read book", null, 3);

		assertThat(result).containsExactly(task);
		assertThat(task.getId()).isEqualTo(5L);
		assertThat(task.getName()).isEqualTo("Read book");
		assertThat(task.getDescription()).isNull();
		assertThat(task.getPriority()).isEqualTo(3);
		assertThat(task.isDone()).isEqualTo(done);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void setDoneChangesOnlyCompletion(boolean done) {
		var task = existingTask(!done);

		var result = service.setDone(5L, done);

		assertThat(result).containsExactly(task);
		assertThat(task.getId()).isEqualTo(5L);
		assertThat(task.isDone()).isEqualTo(done);
		assertThat(task.getName()).isEqualTo("Buy coffee");
		assertThat(task.getDescription()).isEqualTo("Beans");
		assertThat(task.getPriority()).isEqualTo(1);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void repeatedStateRequestOnlyReadsTheTaskAndList(boolean done) {
		var task = existingTask(done);

		var result = service.setDone(5L, done);

		assertThat(result).containsExactly(task);
		assertThat(task.isDone()).isEqualTo(done);
		verify(repository).findById(5L);
		verify(repository).findAll(LIST_ORDER);
		verifyNoMoreInteractions(repository);
	}

	@Test
	void legacyUpdateChangesExistingTaskAndReturnsRefreshedList() {
		var task = existingTask(false);

		var result = service.updateLegacy(5L, "Read book", "Chapter one", true, 2);

		var calls = inOrder(repository);
		calls.verify(repository).findById(5L);
		calls.verify(repository).findAll(LIST_ORDER);
		assertThat(result).containsExactly(task);
		assertThat(task.getId()).isEqualTo(5L);
		assertThat(task.getName()).isEqualTo("Read book");
		assertThat(task.getDescription()).isEqualTo("Chapter one");
		assertThat(task.getPriority()).isEqualTo(2);
		assertThat(task.isDone()).isTrue();
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void deleteRemovesExistingTaskBeforeReturningRemainingTasks(boolean done) {
		var task = new Todo("Buy coffee", "Beans", 1);
		task.setId(5L);
		task.setDone(done);
		when(repository.findById(5L)).thenReturn(Optional.of(task));
		var remaining = new Todo("Read book", "", 2);
		when(repository.findAll(LIST_ORDER)).thenReturn(List.of(remaining));

		var result = service.delete(5L);

		var calls = inOrder(repository);
		calls.verify(repository).findById(5L);
		calls.verify(repository).delete(task);
		calls.verify(repository).findAll(LIST_ORDER);
		assertThat(result).containsExactly(remaining);
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("existingTaskOperations")
	void missingTaskStopsBeforeAnyWrite(String operation, Consumer<TodoService> action) {
		when(repository.findById(5L)).thenReturn(Optional.empty());

		assertThatThrownBy(() -> action.accept(service)).isInstanceOf(TodoNotFoundException.class);

		verify(repository).findById(5L);
		verifyNoMoreInteractions(repository);
	}

	private static Stream<Arguments> existingTaskOperations() {
		return Stream.of(
				Arguments.of("edit", (Consumer<TodoService>) service -> service.edit(5L, "Read", null, 1)),
				Arguments.of("complete", (Consumer<TodoService>) service -> service.setDone(5L, true)),
				Arguments.of("reopen", (Consumer<TodoService>) service -> service.setDone(5L, false)),
				Arguments.of("legacy update", (Consumer<TodoService>) service -> service.updateLegacy(5L, "Read", null, true, 1)),
				Arguments.of("delete", (Consumer<TodoService>) service -> service.delete(5L)));
	}

	private Todo existingTask(boolean done) {
		var task = new Todo("Buy coffee", "Beans", 1);
		task.setId(5L);
		task.setDone(done);
		when(repository.findById(5L)).thenReturn(Optional.of(task));
		when(repository.findAll(LIST_ORDER)).thenReturn(List.of(task));
		return task;
	}
}
