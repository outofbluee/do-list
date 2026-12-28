package br.com.drawbridge.todolist.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import jakarta.validation.constraints.NotNull;
import tools.jackson.databind.annotation.JsonDeserialize;

@JsonIgnoreProperties(ignoreUnknown = true)
public record TodoDoneRequest(
		@JsonDeserialize(using = TodoRequestDeserializers.BooleanValue.class)
		@NotNull(message = "Done is required.") Boolean done) {
}
