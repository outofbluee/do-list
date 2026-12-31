package br.com.drawbridge.todolist.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import br.com.drawbridge.todolist.config.TodoTimeConfiguration;
import br.com.drawbridge.todolist.controller.TodoController;
import br.com.drawbridge.todolist.model.service.TodoService;

@WebMvcTest(TodoController.class)
@Import(TodoTimeConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class GlobalExceptionHandlerTests {

	@Autowired
	private MockMvc mvc;

	@MockitoBean
	private TodoService service;

	@ParameterizedTest
	@ValueSource(strings = {"{\"priority\":2}", "{\"name\":null,\"priority\":2}", "{\"name\":\"   \",\"priority\":2}"})
	void reportsMissingNullOrBlankName(String body) throws Exception {
		var result = mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON).content(body));

		expectProblem(result, HttpStatus.BAD_REQUEST, "/todos", "VALIDATION_ERROR", "One or more fields are invalid.")
				.andExpect(jsonPath("$.errors", containsInAnyOrder(
						Map.of("field", "name", "message", "Name must not be blank."))));
		verifyNoInteractions(service);
	}

	@Test
	void reportsEveryViolationWithoutEchoingRejectedValuesOrQueryParameters() throws Exception {
		var description = "private-description".repeat(14);
		var result = mvc.perform(post("/todos").queryParam("token", "private-query")
				.header(HttpHeaders.ACCEPT_LANGUAGE, "pt-BR")
				.contentType(MediaType.APPLICATION_JSON).content("""
						{"name":"%s","description":"%s","priority":4}
						""".formatted(" ".repeat(256), description)));

		expectProblem(result, HttpStatus.BAD_REQUEST, "/todos", "VALIDATION_ERROR", "One or more fields are invalid.")
				.andExpect(jsonPath("$.errors", containsInAnyOrder(
						Map.of("field", "name", "message", "Name must not be blank."),
						Map.of("field", "name", "message", "Name must be at most 255 characters."),
						Map.of("field", "description", "message", "Description must be at most 255 characters."),
						Map.of("field", "priority", "message", "Priority must be at most 3."))))
				.andExpect(response -> assertThat(response.getResponse().getContentAsString())
						.doesNotContain("private-description", "private-query", "rejectedValue"));
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(strings = {
			"",
			"{\"name\": \"private-body\"",
			"{\"name\":\"Task\",\"priority\":1.5}",
			"{\"name\":\"Task\",\"priority\":\"private-body\"}",
			"{\"name\":{\"private-body\":true},\"priority\":1}",
			"{\"name\":\"Task\",\"description\":false,\"priority\":1}"
	})
	void rejectsUnreadableBodiesWithoutParserDetails(String body) throws Exception {
		var result = mvc.perform(post("/todos").contentType(MediaType.APPLICATION_JSON).content(body));

		expectProblem(result, HttpStatus.BAD_REQUEST, "/todos", "INVALID_REQUEST_BODY",
				"The request body is missing or invalid.")
				.andExpect(jsonPath("$.errors").doesNotHaveJsonPath())
				.andExpect(response -> assertThat(response.getResponse().getContentAsString())
						.doesNotContain("private-body", "Jackson", "HttpMessageNotReadableException",
								"Unexpected end-of-input", "Expected a JSON"));
		verifyNoInteractions(service);
	}

	@Test
	void reportsInvalidPathParameter() throws Exception {
		expectProblem(mvc.perform(delete("/todos/abc")), HttpStatus.BAD_REQUEST, "/todos/abc",
				"INVALID_PARAMETER", "A request parameter is invalid.")
				.andExpect(jsonPath("$.errors").doesNotHaveJsonPath());
		verifyNoInteractions(service);
	}

	@ParameterizedTest
	@ValueSource(strings = {"abc", "0x10", "1 2", " ", "9223372036854775808", "0", "-1"})
	void rejectsInvalidIdsBeforeAccessingTasks(String id) throws Exception {
		var path = "/todos/" + id;
		var edit = patch(path).contentType(MediaType.APPLICATION_JSON).content("""
				{"name":"Task","priority":1}
				""");
		var done = patch(path + "/done").contentType(MediaType.APPLICATION_JSON).content("{\"done\":true}");
		for (var request : List.of(edit, done, delete(path))) {
			var result = mvc.perform(request);
			expectProblem(result, HttpStatus.BAD_REQUEST, result.andReturn().getRequest().getRequestURI(),
					"INVALID_PARAMETER", "A request parameter is invalid.")
					.andExpect(jsonPath("$.errors").doesNotHaveJsonPath());
		}
		verifyNoInteractions(service);
	}

	@Test
	void editPreservesAllFieldErrorsWhenPathIdIsValid() throws Exception {
		var result = mvc.perform(patch("/todos/5").contentType(MediaType.APPLICATION_JSON).content("""
				{"name":"  ","priority":0}
				"""));

		expectProblem(result, HttpStatus.BAD_REQUEST, "/todos/5", "VALIDATION_ERROR", "One or more fields are invalid.")
				.andExpect(jsonPath("$.errors", containsInAnyOrder(
						Map.of("field", "name", "message", "Name must not be blank."),
						Map.of("field", "priority", "message", "Priority must be at least 1."))));
		verifyNoInteractions(service);
	}

	@Test
	void missingTaskReturnsDomainProblemForEveryExistingTaskOperation(CapturedOutput output) throws Exception {
		when(service.edit(5L, "Task", null, 1, null)).thenThrow(new TodoNotFoundException());
		when(service.setDone(5L, true)).thenThrow(new TodoNotFoundException());
		when(service.delete(5L)).thenThrow(new TodoNotFoundException());

		var edit = patch("/todos/5").contentType(MediaType.APPLICATION_JSON).content("""
				{"name":"Task","priority":1}
				""");
		var done = patch("/todos/5/done").contentType(MediaType.APPLICATION_JSON).content("{\"done\":true}");
		for (var request : List.of(edit, done, delete("/todos/5"))) {
			var result = mvc.perform(request.queryParam("token", "private-query"));
			expectProblem(result, HttpStatus.NOT_FOUND, result.andReturn().getRequest().getRequestURI(),
					"TODO_NOT_FOUND", "The requested task was not found.")
					.andExpect(jsonPath("$.errors").doesNotHaveJsonPath());
		}
		assertThat(output.getAll()).doesNotContain("Unexpected exception while handling an MVC request");
	}

	@Test
	void reportsMissingHttpResource() throws Exception {
		expectProblem(mvc.perform(get("/missing")), HttpStatus.NOT_FOUND, "/missing",
				"RESOURCE_NOT_FOUND", "The requested resource was not found.")
				.andExpect(jsonPath("$.errors").doesNotHaveJsonPath())
				.andExpect(result -> assertThat(result.getResolvedException()).isInstanceOf(NoResourceFoundException.class));
		verifyNoInteractions(service);
	}

	@Test
	void preservesAllowForUnsupportedMethod() throws Exception {
		for (var request : List.of(patch("/todos"), put("/todos"))) {
			expectProblem(mvc.perform(request), HttpStatus.METHOD_NOT_ALLOWED, "/todos",
					"METHOD_NOT_ALLOWED", "The HTTP method is not supported.")
					.andExpect(header().string(HttpHeaders.ALLOW,
							allOf(containsString("GET"), containsString("POST"), not(containsString("PUT")))))
					.andExpect(jsonPath("$.errors").doesNotHaveJsonPath());
		}
		verifyNoInteractions(service);
	}

	@Test
	void preservesAcceptForUnsupportedRequestMediaType() throws Exception {
		var result = mvc.perform(post("/todos").contentType(MediaType.TEXT_PLAIN).content("private-body"));

		expectProblem(result, HttpStatus.UNSUPPORTED_MEDIA_TYPE, "/todos", "UNSUPPORTED_MEDIA_TYPE",
				"The request media type is not supported.")
				.andExpect(header().string(HttpHeaders.ACCEPT, containsString(MediaType.APPLICATION_JSON_VALUE)))
				.andExpect(jsonPath("$.errors").doesNotHaveJsonPath());
		verifyNoInteractions(service);
	}

	@Test
	void logsUnexpectedFailureAndReturnsOnlyPublicDetails(CapturedOutput output) throws Exception {
		when(service.list()).thenThrow(new IllegalStateException("private-sql /private/file fake-password"));

		expectProblem(mvc.perform(get("/todos;jsessionid=private-session").queryParam("token", "private-query")),
				HttpStatus.INTERNAL_SERVER_ERROR, "/todos", "INTERNAL_ERROR", "An unexpected error occurred.")
				.andExpect(jsonPath("$.errors").doesNotHaveJsonPath())
				.andExpect(response -> assertThat(response.getResponse().getContentAsString())
						.doesNotContain("private-sql", "/private/file", "fake-password", "IllegalStateException",
								"stackTrace", "private-query", "private-session"));

		assertThat(output.getAll()).contains("ERROR", "Unexpected exception while handling an MVC request",
				"java.lang.IllegalStateException: private-sql", "\tat ");
	}

	@Test
	void preservesFrameworkHandlingForUnacceptableResponseType() throws Exception {
		mvc.perform(get("/todos").accept(MediaType.IMAGE_PNG))
				.andExpect(status().isNotAcceptable())
				.andExpect(header().string(HttpHeaders.ACCEPT, containsString(MediaType.APPLICATION_JSON_VALUE)));
	}

	@Test
	void honorsWrappedSpringHttpStatusAndHeaders() throws Exception {
		var signaled = new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS) {
			@Override
			public HttpHeaders getHeaders() {
				var headers = new HttpHeaders();
				headers.set(HttpHeaders.RETRY_AFTER, "30");
				return headers;
			}
		};
		when(service.list()).thenThrow(new IllegalStateException(signaled));

		mvc.perform(get("/todos"))
				.andExpect(status().isTooManyRequests())
				.andExpect(header().string(HttpHeaders.RETRY_AFTER, "30"))
				.andExpect(jsonPath("$.code").doesNotHaveJsonPath());
	}

	@Test
	void leavesAnnotatedHttpStatusToTheFrameworkResolver() throws Exception {
		when(service.list()).thenThrow(new AnnotatedStatus());

		mvc.perform(get("/todos")).andExpect(status().isConflict());
	}

	@Test
	void doesNotConvertServletWrappedJvmErrorsIntoInternalProblems() {
		var error = new LinkageError("synthetic JVM failure");
		when(service.list()).thenThrow(error);

		assertThatThrownBy(() -> mvc.perform(get("/todos"))).hasRootCause(error);
	}

	private static ResultActions expectProblem(
			ResultActions result, HttpStatus statusCode, String path, String code, String detail) throws Exception {
		return result.andExpectAll(
				status().is(statusCode.value()),
				content().contentType(MediaType.APPLICATION_PROBLEM_JSON),
				jsonPath("$.type").value("about:blank"),
				jsonPath("$.title").value(statusCode.getReasonPhrase()),
				jsonPath("$.status").value(statusCode.value()),
				jsonPath("$.detail").value(detail),
				jsonPath("$.instance").value(path),
				jsonPath("$.code").value(code));
	}

	@ResponseStatus(HttpStatus.CONFLICT)
	private static class AnnotatedStatus extends RuntimeException {
	}
}
