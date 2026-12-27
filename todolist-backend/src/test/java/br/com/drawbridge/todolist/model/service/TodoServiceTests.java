package br.com.drawbridge.todolist.model.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Sort;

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

		var result = service.create(task);

		var calls = inOrder(repository);
		calls.verify(repository).save(task);
		calls.verify(repository).findAll(LIST_ORDER);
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

	@Test
	void updateSavesExistingTaskBeforeReturningRefreshedList() {
		var task = new Todo("Buy coffee", "", 1);
		task.setId(5L);
		task.setDone(true);
		when(repository.findAll(LIST_ORDER)).thenReturn(List.of(task));

		var result = service.update(task);

		var calls = inOrder(repository);
		calls.verify(repository).save(task);
		calls.verify(repository).findAll(LIST_ORDER);
		assertThat(result).containsExactly(task);
	}

	@Test
	void deleteRemovesRequestedIdBeforeReturningRemainingTasks() {
		var remaining = new Todo("Read book", "", 2);
		when(repository.findAll(LIST_ORDER)).thenReturn(List.of(remaining));

		var result = service.delete(5L);

		var calls = inOrder(repository);
		calls.verify(repository).deleteById(5L);
		calls.verify(repository).findAll(LIST_ORDER);
		assertThat(result).containsExactly(remaining);
	}
}
