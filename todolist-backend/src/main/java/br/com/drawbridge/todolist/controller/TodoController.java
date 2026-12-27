package br.com.drawbridge.todolist.controller;

import java.util.List;

import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import br.com.drawbridge.todolist.dto.TodoCreateRequest;
import br.com.drawbridge.todolist.dto.TodoResponse;
import br.com.drawbridge.todolist.dto.TodoUpdateRequest;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.service.TodoService;
import jakarta.validation.Valid;

@RestController
@CrossOrigin(origins = {
	"http://localhost:3000",
	"http://127.0.0.1:3000",
	"http://127.0.0.1:5500"
})
@RequestMapping("/todos")
public class TodoController {

	private TodoService todoService;

	// Constructor-based Dependency Injection
	public TodoController(TodoService todoService) {
		this.todoService = todoService;
	}

	@PostMapping
	List<TodoResponse> create(@Valid @RequestBody TodoCreateRequest request) {
		var todo = new Todo(request.name(), request.description(), request.priority());
		return toResponses(todoService.create(todo));
	}

	@GetMapping
	List<TodoResponse> list() {
		return toResponses(todoService.list());
	}

	@PutMapping
	List<TodoResponse> update(@Valid @RequestBody TodoUpdateRequest request) {
		var todo = new Todo(request.name(), request.description(), request.priority());
		todo.setId(request.id());
		todo.setDone(request.done());
		return toResponses(todoService.update(todo));
	}

	@DeleteMapping("/{id}")
	List<TodoResponse> delete(@PathVariable("id") Long id) {
		return toResponses(todoService.delete(id));
	}

	private static List<TodoResponse> toResponses(List<Todo> todos) {
		return todos.stream()
				.map(todo -> new TodoResponse(todo.getId(), todo.getName(), todo.getDescription(),
						todo.isDone(), todo.getPriority()))
				.toList();
	}
}
