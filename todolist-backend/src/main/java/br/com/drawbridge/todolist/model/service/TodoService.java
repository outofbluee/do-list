package br.com.drawbridge.todolist.model.service;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.drawbridge.todolist.exception.TodoNotFoundException;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.repository.TodoRepository;

@Service
public class TodoService {

	private static final Sort LIST_ORDER = Sort.by("done", "priority", "name");

	private final TodoRepository todoRepository;

	public TodoService(TodoRepository todoRepository) {
		this.todoRepository = todoRepository;
	}

	@Transactional
	public List<Todo> create(String name, String description, int priority) {
		todoRepository.save(new Todo(name, description, priority));
		return list();
	}

	@Transactional(readOnly = true)
	public List<Todo> list() {
		return todoRepository.findAll(LIST_ORDER);
	}

	@Transactional
	public List<Todo> edit(Long id, String name, String description, int priority) {
		updateFields(requireTodo(id), name, description, priority);
		return list();
	}

	@Transactional
	public List<Todo> setDone(Long id, boolean done) {
		var todo = requireTodo(id);
		if (todo.isDone() != done) {
			todo.setDone(done);
		}
		return list();
	}

	@Transactional
	public List<Todo> updateLegacy(Long id, String name, String description, boolean done, int priority) {
		var todo = requireTodo(id);
		updateFields(todo, name, description, priority);
		todo.setDone(done);
		return list();
	}

	@Transactional
	public List<Todo> delete(Long id) {
		todoRepository.delete(requireTodo(id));
		return list();
	}

	private Todo requireTodo(Long id) {
		return todoRepository.findById(id).orElseThrow(TodoNotFoundException::new);
	}

	private static void updateFields(Todo todo, String name, String description, int priority) {
		todo.setName(name);
		todo.setDescription(description);
		todo.setPriority(priority);
	}
}
