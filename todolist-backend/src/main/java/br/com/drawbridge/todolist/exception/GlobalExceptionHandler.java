package br.com.drawbridge.todolist.exception;

import java.net.URI;
import java.util.List;

import org.springframework.beans.TypeMismatchException;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.util.UrlPathHelper;

import jakarta.servlet.http.HttpServletRequest;

@RestControllerAdvice
@Order(0)
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

	private static final URI ABOUT_BLANK = URI.create("about:blank");

	@ExceptionHandler(TodoNotFoundException.class)
	ResponseEntity<Object> handleTodoNotFound(TodoNotFoundException ex, WebRequest request) {
		return respond(ex, HttpHeaders.EMPTY, HttpStatus.NOT_FOUND, request,
				"TODO_NOT_FOUND", "The requested task was not found.");
	}

	@Override
	protected ResponseEntity<Object> handleHandlerMethodValidationException(
			HandlerMethodValidationException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		if (ex.isForReturnValue()) {
			return super.handleHandlerMethodValidationException(ex, headers, status, request);
		}
		if (!ex.getValueResults().isEmpty()) {
			return respond(ex, headers, status, request, "INVALID_PARAMETER", "A request parameter is invalid.");
		}
		var fields = ex.getBeanResults().stream().flatMap(result -> result.getFieldErrors().stream()).toList();
		return validationError(ex, headers, status, request, fields);
	}

	@Override
	protected ResponseEntity<Object> handleMethodArgumentNotValid(
			MethodArgumentNotValidException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return validationError(ex, headers, status, request, ex.getBindingResult().getFieldErrors());
	}

	private ResponseEntity<Object> validationError(Exception ex, HttpHeaders headers, HttpStatusCode status,
			WebRequest request, List<FieldError> fields) {
		var problem = problem(status, "VALIDATION_ERROR", "One or more fields are invalid.", servletRequest(request));
		var errors = fields.stream()
				.map(error -> new FieldViolation(error.getField(), error.getDefaultMessage()))
				.toList();
		problem.setProperty("errors", errors);
		return handleExceptionInternal(ex, problem, problemHeaders(headers), status, request);
	}

	@Override
	protected ResponseEntity<Object> handleHttpMessageNotReadable(
			HttpMessageNotReadableException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return respond(ex, headers, status, request, "INVALID_REQUEST_BODY", "The request body is missing or invalid.");
	}

	@Override
	protected ResponseEntity<Object> handleTypeMismatch(
			TypeMismatchException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return respond(ex, headers, status, request, "INVALID_PARAMETER", "A request parameter is invalid.");
	}

	@Override
	protected ResponseEntity<Object> handleNoHandlerFoundException(
			NoHandlerFoundException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return respond(ex, headers, status, request, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
	}

	@Override
	protected ResponseEntity<Object> handleNoResourceFoundException(
			NoResourceFoundException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return respond(ex, headers, status, request, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
	}

	@Override
	protected ResponseEntity<Object> handleHttpRequestMethodNotSupported(
			HttpRequestMethodNotSupportedException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return respond(ex, headers, status, request, "METHOD_NOT_ALLOWED", "The HTTP method is not supported.");
	}

	@Override
	protected ResponseEntity<Object> handleHttpMediaTypeNotSupported(
			HttpMediaTypeNotSupportedException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		return respond(ex, headers, status, request, "UNSUPPORTED_MEDIA_TYPE", "The request media type is not supported.");
	}

	private ResponseEntity<Object> respond(
			Exception ex, HttpHeaders headers, HttpStatusCode status, WebRequest request, String code, String detail) {
		var problem = problem(status, code, detail, servletRequest(request));
		return handleExceptionInternal(ex, problem, problemHeaders(headers), status, request);
	}

	static ProblemDetail problem(HttpStatusCode status, String code, String detail, HttpServletRequest request) {
		var problem = ProblemDetail.forStatusAndDetail(status, detail);
		problem.setType(ABOUT_BLANK);
		var path = UrlPathHelper.defaultInstance.removeSemicolonContent(request.getRequestURI());
		problem.setInstance(URI.create(path));
		problem.setProperty("code", code);
		return problem;
	}

	private static HttpServletRequest servletRequest(WebRequest request) {
		return ((ServletWebRequest) request).getRequest();
	}

	private static HttpHeaders problemHeaders(HttpHeaders original) {
		var headers = new HttpHeaders();
		headers.addAll(original);
		headers.setContentType(MediaType.APPLICATION_PROBLEM_JSON);
		return headers;
	}

	private record FieldViolation(String field, String message) {
	}
}
