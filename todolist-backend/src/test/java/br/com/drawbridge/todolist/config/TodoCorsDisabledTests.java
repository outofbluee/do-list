package br.com.drawbridge.todolist.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import br.com.drawbridge.todolist.controller.TodoController;
import br.com.drawbridge.todolist.model.service.TodoService;

@WebMvcTest(controllers = TodoController.class, properties = "TODO_CORS_ALLOWED_ORIGINS=")
@Import(TodoTimeConfiguration.class)
class TodoCorsDisabledTests {

	@Autowired
	private MockMvc mvc;

	@MockitoBean
	private TodoService service;

	@Test
	void emptyConfigurationDisablesCrossOriginRequests() throws Exception {
		mvc.perform(options("/todos/5").header(HttpHeaders.ORIGIN, "http://localhost:3000")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "DELETE"))
				.andExpect(status().isForbidden())
				.andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
	}
}
