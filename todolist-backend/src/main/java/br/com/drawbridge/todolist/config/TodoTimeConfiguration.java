package br.com.drawbridge.todolist.config;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.ZoneId;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class TodoTimeConfiguration {

	@Bean
	Clock todoClock(@Value("${todo.time-zone}") String timeZone) {
		try {
			return Clock.system(ZoneId.of(timeZone));
		} catch (DateTimeException ex) {
			throw new IllegalArgumentException("todo.time-zone must be a valid time zone ID.", ex);
		}
	}
}
