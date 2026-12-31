package br.com.drawbridge.todolist.dto;

import static java.lang.annotation.ElementType.FIELD;
import static java.lang.annotation.ElementType.PARAMETER;
import static java.lang.annotation.RetentionPolicy.RUNTIME;

import java.lang.annotation.Retention;
import java.lang.annotation.Target;
import java.time.LocalDate;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

@Constraint(validatedBy = DueDateRange.Validator.class)
@Target({FIELD, PARAMETER})
@Retention(RUNTIME)
public @interface DueDateRange {
	String message() default "Due date must be between 1000-01-01 and 9999-12-31.";

	Class<?>[] groups() default {};

	Class<? extends Payload>[] payload() default {};

	class Validator implements ConstraintValidator<DueDateRange, LocalDate> {
		private static final LocalDate MIN = LocalDate.of(1000, 1, 1);
		private static final LocalDate MAX = LocalDate.of(9999, 12, 31);

		@Override
		public boolean isValid(LocalDate value, ConstraintValidatorContext context) {
			return value == null || (!value.isBefore(MIN) && !value.isAfter(MAX));
		}
	}
}
