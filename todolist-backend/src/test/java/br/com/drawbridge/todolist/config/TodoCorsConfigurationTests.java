package br.com.drawbridge.todolist.config;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import br.com.drawbridge.todolist.controller.TodoController;
import br.com.drawbridge.todolist.model.service.TodoService;

@WebMvcTest(TodoController.class)
@Import({TodoCorsConfigurationTests.CustomOrigin.class, TodoTimeConfiguration.class})
class TodoCorsConfigurationTests {

	@Autowired
	private MockMvc mvc;

	@MockitoBean
	private TodoService service;

	@TestConfiguration(proxyBeanMethods = false)
	static class CustomOrigin {
		@Bean
		static DynamicPropertyRegistrar customOrigin(ConfigurableEnvironment environment) {
			return registry -> environment.getPropertySources().addFirst(new SystemEnvironmentPropertySource(
					"corsTestEnvironment", Map.of("TODO_CORS_ALLOWED_ORIGINS", " https://app.example , http://dev.example:4000 ")));
		}
	}

	@ParameterizedTest
	@ValueSource(strings = {"https://app.example", "http://dev.example:4000"})
	void customOriginsReplaceDefaults(String origin) throws Exception {
		mvc.perform(options("/todos/5").header(HttpHeaders.ORIGIN, origin)
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "DELETE"))
				.andExpect(status().isOk())
				.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, origin))
				.andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS));
		mvc.perform(options("/todos/5").header(HttpHeaders.ORIGIN, "http://localhost:3000")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "DELETE"))
				.andExpect(status().isForbidden())
				.andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
	}

	@ParameterizedTest
	@ValueSource(strings = {"*", "https://*.example", "https://app.example/path", "https://app.example?",
			"https://app.example#", "http://app.example:65536", "http://app.example:", "https://user@app.example",
			"https://app.example,", "null", "file://example"})
	void invalidOriginsFailInsteadOfBroadeningAccess(String invalidOrigin) {
		assertThatThrownBy(() -> new TodoCorsConfiguration("https://valid.example," + invalidOrigin))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("TODO_CORS_ALLOWED_ORIGINS");
	}
}
