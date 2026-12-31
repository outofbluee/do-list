package br.com.drawbridge.todolist.controller;

import java.beans.PropertyEditorSupport;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;

import org.springframework.web.bind.WebDataBinder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.InitBinder;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import br.com.drawbridge.todolist.dto.TodoCreateRequest;
import br.com.drawbridge.todolist.dto.TodoDoneRequest;
import br.com.drawbridge.todolist.dto.TodoEditRequest;
import br.com.drawbridge.todolist.dto.TodoResponse;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.service.TodoService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;

@RestController
@RequestMapping("/todos")
public class TodoController {

	private final TodoService todoService;
	private final Clock clock;

	// Constructor-based Dependency Injection
	public TodoController(TodoService todoService, Clock clock) {
		this.todoService = todoService;
		this.clock = clock;
	}

	// Spring's default number conversion also accepts hex and removes internal whitespace.
	@InitBinder("id")
	void bindDecimalId(WebDataBinder binder) {
		binder.registerCustomEditor(Long.class, new PropertyEditorSupport() {
			@Override
			public void setAsText(String text) {
				setValue(Long.valueOf(text));
			}
		});
	}

	@PostMapping
	List<TodoResponse> create(@Valid @RequestBody TodoCreateRequest request) {
		return toResponses(todoService.create(request.name(), request.description(), request.priority(), request.dueDate()));
	}

	@GetMapping
	List<TodoResponse> list() {
		return toResponses(todoService.list());
	}

	@PatchMapping("/{id}")
	List<TodoResponse> edit(@PathVariable("id") @Positive Long id, @Valid @RequestBody TodoEditRequest request) {
		return toResponses(todoService.edit(id, request.name(), request.description(), request.priority(), request.dueDate()));
	}

	@PatchMapping("/{id}/done")
	List<TodoResponse> setDone(@PathVariable("id") @Positive Long id, @Valid @RequestBody TodoDoneRequest request) {
		return toResponses(todoService.setDone(id, request.done()));
	}

	@DeleteMapping("/{id}")
	List<TodoResponse> delete(@PathVariable("id") @Positive Long id) {
		return toResponses(todoService.delete(id));
	}

	private List<TodoResponse> toResponses(List<Todo> todos) {
		var today = LocalDate.now(clock);
		return todos.stream()
				.map(todo -> new TodoResponse(todo.getId(), todo.getName(), todo.getDescription(),
						todo.isDone(), todo.getPriority(), todo.getDueDate(), todo.isOverdue(today)))
				.toList();
	}
}
