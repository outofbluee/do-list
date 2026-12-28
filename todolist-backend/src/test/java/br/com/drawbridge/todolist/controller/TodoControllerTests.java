package br.com.drawbridge.todolist.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.service.TodoService;

@WebMvcTest(TodoController.class)
class TodoControllerTests {

	private static final String EXPECTED_LIST = """
			[
			  {"id":7,"name":"Write notes","description":null,"done":true,"priority":2},
			  {"id":5,"name":"Buy coffee","description":"","done":false,"priority":1}
			]
			""";

	@Autowired
	private MockMvc mvc;

	@MockitoBean
	private TodoService service;

	@Test
	void listReturnsAllFieldsInTheOrderSuppliedByTheService() throws Exception {
		when(service.list()).thenReturn(responseTasks());

		mvc.perform(get("/todos"))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));
		verify(service).list();
	}

	@Test
	void createIgnoresClientIdAndDoneAndReturnsTheList() throws Exception {
		when(service.create("Buy coffee", "Whole beans", 1)).thenReturn(responseTasks());

		mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":99,"name":"Buy coffee","description":"Whole beans","done":true,"priority":1}
				"""))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));

		verify(service).create("Buy coffee", "Whole beans", 1);
	}

	@ParameterizedTest
	@ValueSource(ints = {1, 2, 3})
	void createAcceptsEveryAllowedPriority(int priority) throws Exception {
		when(service.create("Buy coffee", null, priority)).thenReturn(List.of());

		mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"name":"Buy coffee","priority":%d}
						""".formatted(priority)))
				.andExpect(status().isOk())
				.andExpect(content().json("[]", JsonCompareMode.STRICT));

		verify(service).create("Buy coffee", null, priority);
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("validDescriptions")
	void createAcceptsNameAtLimitAndPreservesOptionalDescription(
			String scenario, String descriptionField, String description) throws Exception {
		var name = "n".repeat(255);

		mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"name":"%s","priority":2%s}
						""".formatted(name, descriptionField)))
				.andExpect(status().isOk());

		verify(service).create(name, description, 2);
	}

	private static Stream<Arguments> validDescriptions() {
		var descriptionAtLimit = "d".repeat(255);
		return Stream.of(
				Arguments.of("absent", "", null),
				Arguments.of("null", ",\"description\":null", null),
				Arguments.of("empty", ",\"description\":\"\"", ""),
				Arguments.of("255 characters", ",\"description\":\"" + descriptionAtLimit + "\"", descriptionAtLimit));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("validDescriptions")
	void editUsesPathIdAndOnlyEditableFields(String scenario, String descriptionField, String description)
			throws Exception {
		var name = "n".repeat(255);
		when(service.edit(5L, name, description, 2)).thenReturn(responseTasks());

		mvc.perform(patch("/todos/5").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":99,"done":true,"name":"%s","priority":2%s}
				""".formatted(name, descriptionField)))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));

		verify(service).edit(5L, name, description, 2);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void setDoneUsesOnlyPathIdAndRequestedState(boolean done) throws Exception {
		when(service.setDone(5L, done)).thenReturn(responseTasks());

		mvc.perform(patch("/todos/5/done").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":99,"name":"Ignored","description":"Ignored","priority":1,"done":%s}
				""".formatted(done)))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));

		verify(service).setDone(5L, done);
	}

	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"done\":null}"})
	void setDoneRequiresAnExplicitState(String body) throws Exception {
		mvc.perform(patch("/todos/5/done").contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isBadRequest())
				.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
				.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
				.andExpect(jsonPath("$.errors[0].field").value("done"))
				.andExpect(jsonPath("$.errors[0].message").value("Done is required."));
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(strings = {"\"true\"", "\"false\"", "1", "0", "[]", "{}"})
	void setDoneRejectsNonBooleanJson(String value) throws Exception {
		mvc.perform(patch("/todos/5/done").contentType(MediaType.APPLICATION_JSON)
				.content("{\"done\":" + value + "}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST_BODY"));
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(strings = {"http://localhost:3000", "http://127.0.0.1:3000", "http://127.0.0.1:5500"})
	void preflightAllowsPatchForExistingOrigins(String origin) throws Exception {
		for (String path : List.of("/todos/5", "/todos/5/done")) {
			mvc.perform(options(path).header(HttpHeaders.ORIGIN, origin)
					.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "PATCH")
					.header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "content-type"))
					.andExpect(status().isOk())
					.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, origin))
					.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, "PATCH"));
		}
		verifyNoInteractions(service);
	}

	@Test
	void preflightRejectsOtherOrigins() throws Exception {
		mvc.perform(options("/todos/5/done").header(HttpHeaders.ORIGIN, "https://other.example")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "PATCH"))
				.andExpect(status().isForbidden())
				.andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void updatePreservesValidFieldsAndReturnsTheList(boolean done) throws Exception {
		when(service.updateLegacy(4_000_000_005L, "Buy coffee", "", done, 3)).thenReturn(responseTasks());

		mvc.perform(put("/todos").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":4000000005,"name":"Buy coffee","description":"","done":%s,"priority":3}
				""".formatted(done)))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));

		verify(service).updateLegacy(4_000_000_005L, "Buy coffee", "", done, 3);
	}

	@ParameterizedTest
	@MethodSource("invalidSharedFields")
	void createEditAndUpdateRejectInvalidTaskFieldsBeforeCallingService(String fields) throws Exception {
		assertRejected(post("/todos"), "{" + fields + "}");
		assertRejected(patch("/todos/5"), "{" + fields + "}");
		assertRejected(put("/todos"), "{\"id\":5,\"done\":false," + fields + "}");
	}

	private static Stream<String> invalidSharedFields() {
		var names = Stream.of("null", "\"\"", "\"   \"", "\" \\t\\n\"", "\"" + "n".repeat(256) + "\"", "17")
				.map(value -> "\"name\":" + value + ",\"priority\":2");
		var descriptions = Stream.of("\"" + "d".repeat(256) + "\"", "false")
				.map(value -> "\"name\":\"Task\",\"priority\":2,\"description\":" + value);
		var priorities = Stream.of("null", "-1", "0", "4", "1.5", "2.0", "\"2\"", "true", "2147483648")
				.map(value -> "\"name\":\"Task\",\"priority\":" + value);
		var missing = Stream.of("\"priority\":2", "\"name\":\"Task\"");
		return Stream.of(names, descriptions, priorities, missing).flatMap(stream -> stream);
	}

	@ParameterizedTest
	@MethodSource("invalidUpdateFields")
	void updateRejectsInvalidIdOrDoneBeforeCallingService(String fields) throws Exception {
		assertRejected(put("/todos"), "{\"name\":\"Task\",\"priority\":2," + fields + "}");
	}

	private static Stream<String> invalidUpdateFields() {
		var ids = Stream.of("null", "0", "-1", "1.5", "\"5\"", "9223372036854775808")
				.map(value -> "\"done\":false,\"id\":" + value);
		var doneValues = Stream.of("null", "\"false\"", "0")
				.map(value -> "\"id\":5,\"done\":" + value);
		return Stream.of(ids, doneValues, Stream.of("\"done\":false", "\"id\":5")).flatMap(stream -> stream);
	}

	@Test
	void createAndUpdateRejectMalformedJsonBeforeCallingService() throws Exception {
		assertRejected(post("/todos"), "{\"name\":");
		assertRejected(put("/todos"), "{\"id\":5,");
	}

	@Test
	void deleteReturnsTheList() throws Exception {
		when(service.delete(42L)).thenReturn(responseTasks());

		mvc.perform(delete("/todos/{id}", 42L))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));
		verify(service).delete(42L);
	}

	private void assertRejected(MockHttpServletRequestBuilder request, String body) throws Exception {
		mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isBadRequest());
		verifyNoInteractions(service);
	}

	private static List<Todo> responseTasks() {
		var completed = new Todo("Write notes", null, 2);
		completed.setId(7L);
		completed.setDone(true);
		var pending = new Todo("Buy coffee", "", 1);
		pending.setId(5L);
		return List.of(completed, pending);
	}
}
