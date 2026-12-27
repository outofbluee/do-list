package br.com.drawbridge.todolist.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

@JsonIgnoreProperties(ignoreUnknown = true)
public record TodoUpdateRequest(
		@JsonDeserialize(using = TodoRequestDeserializers.LongValue.class)
		@NotNull(message = "ID is required.")
		@Positive(message = "ID must be positive.") Long id,
		@JsonDeserialize(using = TodoRequestDeserializers.TextValue.class)
		@NotBlank(message = "Name must not be blank.")
		@Size(max = 255, message = "Name must be at most 255 characters.") String name,
		@JsonDeserialize(using = TodoRequestDeserializers.TextValue.class)
		@Size(max = 255, message = "Description must be at most 255 characters.") String description,
		@JsonDeserialize(using = TodoRequestDeserializers.BooleanValue.class)
		@NotNull(message = "Done is required.") Boolean done,
		@JsonDeserialize(using = TodoRequestDeserializers.IntValue.class)
		@NotNull(message = "Priority is required.")
		@Min(value = 1, message = "Priority must be at least 1.")
		@Max(value = 3, message = "Priority must be at most 3.") Integer priority) {
}
