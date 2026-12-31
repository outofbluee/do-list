package br.com.drawbridge.todolist.dto;

import java.time.LocalDate;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

@JsonIgnoreProperties(ignoreUnknown = true)
public record TodoCreateRequest(
		@JsonDeserialize(using = TodoRequestDeserializers.TextValue.class)
		@NotBlank(message = "Name must not be blank.")
		@Size(max = 255, message = "Name must be at most 255 characters.") String name,
		@JsonDeserialize(using = TodoRequestDeserializers.TextValue.class)
		@Size(max = 255, message = "Description must be at most 255 characters.") String description,
		@JsonDeserialize(using = TodoRequestDeserializers.IntValue.class)
		@NotNull(message = "Priority is required.")
		@Min(value = 1, message = "Priority must be at least 1.")
		@Max(value = 3, message = "Priority must be at most 3.") Integer priority,
		@JsonDeserialize(using = TodoRequestDeserializers.DateValue.class)
		@DueDateRange LocalDate dueDate) {
}
