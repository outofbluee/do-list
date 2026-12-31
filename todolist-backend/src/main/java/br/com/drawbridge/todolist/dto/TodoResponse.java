package br.com.drawbridge.todolist.dto;

import java.time.LocalDate;

import com.fasterxml.jackson.annotation.JsonFormat;

public record TodoResponse(Long id, String name, String description, boolean done, int priority,
		@JsonFormat(shape = JsonFormat.Shape.STRING) LocalDate dueDate, boolean overdue) {
}
