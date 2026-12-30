package br.com.drawbridge.todolist.config;

import java.net.URI;
import java.util.Arrays;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration(proxyBeanMethods = false)
public class TodoCorsConfiguration implements WebMvcConfigurer {

	private final String[] origins;

	public TodoCorsConfiguration(@Value("${todo.cors.allowed-origins}") String configuredOrigins) {
		origins = configuredOrigins.isBlank() ? new String[0] : Arrays.stream(configuredOrigins.split(",", -1))
				.map(String::strip)
				.map(TodoCorsConfiguration::validateOrigin)
				.distinct()
				.toArray(String[]::new);
	}

	private static String validateOrigin(String origin) {
		try {
			URI uri = URI.create(origin);
			if (("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))
					&& uri.getHost() != null && uri.getUserInfo() == null
					&& uri.getRawPath().isEmpty() && uri.getRawQuery() == null && uri.getRawFragment() == null
					&& !uri.getRawAuthority().endsWith(":") && uri.getPort() <= 65535) {
				return origin;
			}
		} catch (IllegalArgumentException ignored) {
			// Report the configuration key without echoing its contents.
		}
		throw new IllegalArgumentException("TODO_CORS_ALLOWED_ORIGINS must contain only HTTP(S) origins.");
	}

	@Override
	public void addCorsMappings(CorsRegistry registry) {
		registry.addMapping("/todos/**")
				.allowedOrigins(origins)
				.allowedMethods("GET", "HEAD", "POST", "PATCH", "DELETE");
	}
}
