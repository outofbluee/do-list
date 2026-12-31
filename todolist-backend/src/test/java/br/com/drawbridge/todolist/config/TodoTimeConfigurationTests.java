package br.com.drawbridge.todolist.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.ZoneId;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.SystemEnvironmentPropertySource;

class TodoTimeConfigurationTests {

	private final ApplicationContextRunner context = new ApplicationContextRunner()
			.withInitializer(new ConfigDataApplicationContextInitializer())
			.withUserConfiguration(TodoTimeConfiguration.class);

	@Test
	void defaultsToMaceio() {
		context.run(application ->
				assertThat(application.getBean(Clock.class).getZone()).isEqualTo(ZoneId.of("America/Maceio")));
	}

	@Test
	void acceptsAConfiguredZone() {
		context.withPropertyValues("todo.time-zone=Pacific/Auckland").run(application ->
				assertThat(application.getBean(Clock.class).getZone()).isEqualTo(ZoneId.of("Pacific/Auckland")));
	}

	@Test
	void acceptsZoneFromEnvironment() {
		context.withInitializer(application -> application.getEnvironment().getPropertySources().addFirst(
				new SystemEnvironmentPropertySource("timeZoneTestEnvironment", Map.of("TODO_TIME_ZONE", "UTC"))))
				.run(application -> assertThat(application.getBean(Clock.class).getZone()).isEqualTo(ZoneId.of("UTC")));
	}

	@ParameterizedTest
	@ValueSource(strings = {"Not/AZone", ""})
	void rejectsInvalidZoneDuringStartup(String invalidZone) {
		context.withPropertyValues("todo.time-zone=" + invalidZone).run(application ->
				assertThat(application.getStartupFailure())
						.hasStackTraceContaining("todo.time-zone must be a valid time zone ID."));
	}
}
