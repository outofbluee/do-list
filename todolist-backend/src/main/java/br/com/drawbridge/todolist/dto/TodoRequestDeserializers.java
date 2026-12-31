package br.com.drawbridge.todolist.dto;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.regex.Pattern;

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

	static class DateValue extends ValueDeserializer<LocalDate> {
		private static final Pattern ISO_DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");

		@Override
		public LocalDate deserialize(JsonParser parser, DeserializationContext context) {
			if (parser.hasToken(JsonToken.VALUE_STRING)) {
				var value = parser.getString();
				if (ISO_DATE.matcher(value).matches()) {
					try {
						return LocalDate.parse(value);
					} catch (DateTimeParseException ex) {
						return context.reportInputMismatch(LocalDate.class, "Expected a valid calendar date");
					}
				}
			}
			return context.reportInputMismatch(LocalDate.class, "Expected a date string in YYYY-MM-DD format");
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
