package br.com.drawbridge.todolist.dto;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

// Keep scalar coercion disabled for the task request fields only.
final class TodoRequestDeserializers {

	private TodoRequestDeserializers() {
	}

	static class TextValue extends ValueDeserializer<String> {
		@Override
		public String deserialize(JsonParser parser, DeserializationContext context) {
			if (parser.hasToken(JsonToken.VALUE_STRING)) {
				return parser.getString();
			}
			return context.reportInputMismatch(String.class, "Expected a JSON string");
		}
	}

	static class IntValue extends ValueDeserializer<Integer> {
		@Override
		public Integer deserialize(JsonParser parser, DeserializationContext context) {
			if (parser.hasToken(JsonToken.VALUE_NUMBER_INT)) {
				return parser.getIntValue();
			}
			return context.reportInputMismatch(Integer.class, "Expected a JSON integer");
		}
	}

	static class LongValue extends ValueDeserializer<Long> {
		@Override
		public Long deserialize(JsonParser parser, DeserializationContext context) {
			if (parser.hasToken(JsonToken.VALUE_NUMBER_INT)) {
				return parser.getLongValue();
			}
			return context.reportInputMismatch(Long.class, "Expected a JSON integer");
		}
	}

	static class BooleanValue extends ValueDeserializer<Boolean> {
		@Override
		public Boolean deserialize(JsonParser parser, DeserializationContext context) {
			if (parser.hasToken(JsonToken.VALUE_TRUE) || parser.hasToken(JsonToken.VALUE_FALSE)) {
				return parser.getBooleanValue();
			}
			return context.reportInputMismatch(Boolean.class, "Expected a JSON boolean");
		}
	}
}
