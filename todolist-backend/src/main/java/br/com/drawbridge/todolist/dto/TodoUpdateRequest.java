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
		@NotNull @Positive Long id,
		@JsonDeserialize(using = TodoRequestDeserializers.TextValue.class)
		@NotBlank @Size(max = 255) String name,
		@JsonDeserialize(using = TodoRequestDeserializers.TextValue.class)
		@Size(max = 255) String description,
		@JsonDeserialize(using = TodoRequestDeserializers.BooleanValue.class)
		@NotNull Boolean done,
		@JsonDeserialize(using = TodoRequestDeserializers.IntValue.class)
		@NotNull @Min(1) @Max(3) Integer priority) {
}
