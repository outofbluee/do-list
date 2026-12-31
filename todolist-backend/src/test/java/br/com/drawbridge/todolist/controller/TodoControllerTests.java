package br.com.drawbridge.todolist.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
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
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import br.com.drawbridge.todolist.dto.TodoResponse;
import br.com.drawbridge.todolist.model.entity.Todo;
import br.com.drawbridge.todolist.model.service.TodoService;

@WebMvcTest(TodoController.class)
class TodoControllerTests {

	private static final String EXPECTED_LIST = """
			[
			  {"id":7,"name":"Write notes","description":null,"done":true,"priority":2,"dueDate":"2027-01-14","overdue":false},
			  {"id":5,"name":"Buy coffee","description":"","done":false,"priority":1,"dueDate":null,"overdue":false}
			]
			""";

	@Autowired
	private MockMvc mvc;

	@TestBean
	private Clock clock;

	static Clock clock() {
		return Clock.fixed(Instant.parse("2027-01-15T12:00:00Z"), ZoneId.of("America/Maceio"));
	}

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
	void createIgnoresClientIdDoneAndOverdueAndReturnsTheList() throws Exception {
		when(service.create("Buy coffee", "Whole beans", 1, null)).thenReturn(responseTasks());

		mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":99,"name":"Buy coffee","description":"Whole beans","done":true,"priority":1,"overdue":true}
				"""))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));

		verify(service).create("Buy coffee", "Whole beans", 1, null);
	}

	@ParameterizedTest
	@ValueSource(ints = {1, 2, 3})
	void createAcceptsEveryAllowedPriority(int priority) throws Exception {
		when(service.create("Buy coffee", null, priority, null)).thenReturn(List.of());

		mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"name":"Buy coffee","priority":%d}
						""".formatted(priority)))
				.andExpect(status().isOk())
				.andExpect(content().json("[]", JsonCompareMode.STRICT));

		verify(service).create("Buy coffee", null, priority, null);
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

		verify(service).create(name, description, 2, null);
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
		when(service.edit(5L, name, description, 2, null)).thenReturn(responseTasks());

		mvc.perform(patch("/todos/5").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":99,"done":true,"overdue":true,"name":"%s","priority":2%s}
				""".formatted(name, descriptionField)))
				.andExpect(status().isOk())
				.andExpect(content().json(EXPECTED_LIST, JsonCompareMode.STRICT));

		verify(service).edit(5L, name, description, 2, null);
	}

	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void setDoneUsesOnlyPathIdAndRequestedState(boolean done) throws Exception {
		when(service.setDone(5L, done)).thenReturn(responseTasks());

		mvc.perform(patch("/todos/5/done").contentType(MediaType.APPLICATION_JSON).content("""
				{"id":99,"name":"Ignored","description":"Ignored","priority":1,"dueDate":"ignored","overdue":true,"done":%s}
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
					.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS,
							containsString("PATCH")))
					.andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS));
		}
		verifyNoInteractions(service);
	}

	@Test
	void preflightAllowsDelete() throws Exception {
		mvc.perform(options("/todos/5").header(HttpHeaders.ORIGIN, "http://localhost:3000")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "DELETE"))
				.andExpect(status().isOk())
				.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:3000"))
				.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS,
						containsString("DELETE")));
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
	@MethodSource("invalidSharedFields")
	void createAndEditRejectInvalidTaskFieldsBeforeCallingService(String fields) throws Exception {
		assertRejected(post("/todos"), "{" + fields + "}");
		assertRejected(patch("/todos/5"), "{" + fields + "}");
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

	@Test
	void createAndEditRejectMalformedJsonBeforeCallingService() throws Exception {
		assertRejected(post("/todos"), "{\"name\":");
		assertRejected(patch("/todos/5"), "{\"id\":5,");
	}

	@ParameterizedTest
	@ValueSource(strings = {"1000-01-01", "9999-12-31", "2024-02-29", "2027-01-14", "2027-01-15", "2027-01-16"})
	void createAndEditAcceptFourDigitCalendarDates(String date) throws Exception {
		var dueDate = LocalDate.parse(date);
		var task = new Todo("Task", null, 2, dueDate);
		task.setId(5L);
		when(service.create("Task", null, 2, dueDate)).thenReturn(List.of(task));
		when(service.edit(5L, "Task", null, 2, dueDate)).thenReturn(List.of(task));

		for (var request : List.of(post("/todos"), patch("/todos/5"))) {
			mvc.perform(request.contentType(MediaType.APPLICATION_JSON)
					.content("{\"name\":\"Task\",\"priority\":2,\"dueDate\":\"" + date + "\"}"))
					.andExpect(status().isOk())
					.andExpect(jsonPath("$[0].dueDate").value(date))
					.andExpect(jsonPath("$[0].overdue").value(dueDate.isBefore(LocalDate.of(2027, 1, 15))));
		}
		verify(service).create("Task", null, 2, dueDate);
		verify(service).edit(5L, "Task", null, 2, dueDate);
	}

	@Test
	void nullDueDateIsAcceptedOnBothWriteRoutes() throws Exception {
		var body = "{\"name\":\"Task\",\"priority\":2,\"dueDate\":null}";
		for (var request : List.of(post("/todos"), patch("/todos/5"))) {
			mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body))
					.andExpect(status().isOk());
		}
		verify(service).create("Task", null, 2, null);
		verify(service).edit(5L, "Task", null, 2, null);
	}

	@ParameterizedTest
	@ValueSource(strings = {
		"\"2025-02-29\"", "\"1900-02-29\"", "\"2027-02-30\"", "\"2027-04-31\"", "\"2027-13-01\"",
		"\"2027-00-01\"", "\"2027-01-00\"", "\"2027-01-15T00:00:00\"", "\"2027-01-15Z\"", "\"2027-1-5\"",
		"\"15/01/2027\"", "\"\"", "\" 2027-01-15\"", "\"2027-01-15 \"", "\"+10000-01-01\"",
		"20270115", "[2027,1,15]", "{}", "true"
	})
	void invalidDueDateRepresentationDoesNotReachService(String value) throws Exception {
		for (var request : List.of(post("/todos"), patch("/todos/5"))) {
			mvc.perform(request.contentType(MediaType.APPLICATION_JSON)
					.content("{\"name\":\"Task\",\"priority\":2,\"dueDate\":" + value + "}"))
					.andExpect(status().isBadRequest())
					.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
					.andExpect(jsonPath("$.code").value("INVALID_REQUEST_BODY"));
		}
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(strings = {"0999-12-31", "0000-01-01"})
	void dueDatesBelowTheSupportedRangeProduceFieldErrors(String value) throws Exception {
		for (var request : List.of(post("/todos"), patch("/todos/5"))) {
			mvc.perform(request.contentType(MediaType.APPLICATION_JSON)
					.content("{\"name\":\"Task\",\"priority\":2,\"dueDate\":\"" + value + "\"}"))
					.andExpect(status().isBadRequest())
					.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
					.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
					.andExpect(jsonPath("$.errors[0].field").value("dueDate"))
					.andExpect(jsonPath("$.errors[0].message").value("Due date must be between 1000-01-01 and 9999-12-31."));
		}
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void completionAndReopeningRecalculateOverdueWithoutChangingTheDate(boolean done) throws Exception {
		var task = new Todo("Task", null, 1, LocalDate.of(2027, 1, 14));
		task.setId(5L);
		task.setDone(done);
		when(service.setDone(5L, done)).thenReturn(List.of(task));

		mvc.perform(patch("/todos/5/done").contentType(MediaType.APPLICATION_JSON)
				.content("{\"done\":" + done + ",\"dueDate\":null,\"overdue\":" + done + "}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].done").value(done))
				.andExpect(jsonPath("$[0].dueDate").value("2027-01-14"))
				.andExpect(jsonPath("$[0].overdue").value(!done));
		verify(service).setDone(5L, done);
	}

	@Test
	void oneDatePerListEvenIfMidnightPassesDuringMapping() {
		var zone = ZoneId.of("America/Maceio");
		var before = Clock.fixed(Instant.parse("2027-01-16T02:59:59Z"), zone);
		var after = Clock.fixed(Instant.parse("2027-01-16T03:00:00Z"), zone);
		var changingClock = mock(Clock.class);
		when(changingClock.getZone()).thenReturn(zone);
		when(changingClock.instant()).thenReturn(before.instant(), after.instant());
		var due = LocalDate.of(2027, 1, 15);
		when(service.list()).thenReturn(List.of(new Todo("A", null, 1, due), new Todo("B", null, 1, due)));
		var controller = new TodoController(service, changingClock);

		assertThat(controller.list()).noneMatch(TodoResponse::overdue);
		assertThat(controller.list()).allMatch(TodoResponse::overdue);
		verify(changingClock, times(2)).instant();
		verify(service, times(2)).list();
		verifyNoMoreInteractions(service);
	}

	@Test
	void sameInstantCanBeOverdueInUtcAndStillDueTodayInMaceio() {
		var instant = Instant.parse("2027-01-16T01:00:00Z");
		var due = LocalDate.of(2027, 1, 15);
		when(service.list()).thenReturn(List.of(new Todo("Task", null, 1, due)));
		var maceio = new TodoController(service, Clock.fixed(instant, ZoneId.of("America/Maceio")));
		var utc = new TodoController(service, Clock.fixed(instant, ZoneId.of("UTC")));

		assertThat(maceio.list().getFirst().overdue()).isFalse();
		assertThat(utc.list().getFirst().overdue()).isTrue();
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
		var completed = new Todo("Write notes", null, 2, LocalDate.of(2027, 1, 14));
		completed.setId(7L);
		completed.setDone(true);
		var pending = new Todo("Buy coffee", "", 1, null);
		pending.setId(5L);
		return List.of(completed, pending);
	}
}
