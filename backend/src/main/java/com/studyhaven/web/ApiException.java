package com.studyhaven.web;

import java.util.List;
import org.springframework.http.HttpStatus;

/** An expected failure that becomes a clean JSON error response (never a stack trace). */
public class ApiException extends RuntimeException {
    public record FieldError(String field, String message) {}

    private final HttpStatus status;
    private final String code;
    private final List<FieldError> fields;
    private final Long retryAfterSeconds;

    public ApiException(HttpStatus status, String code, String message, List<FieldError> fields, Long retryAfterSeconds) {
        super(message);
        this.status = status; this.code = code; this.fields = fields; this.retryAfterSeconds = retryAfterSeconds;
    }
    public ApiException(HttpStatus status, String code, String message) { this(status, code, message, List.of(), null); }

    public static ApiException badRequest(String field, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "The request is not valid.", List.of(new FieldError(field, message)), null);
    }
    public static ApiException conflict(String code, String message) { return new ApiException(HttpStatus.CONFLICT, code, message); }
    public static ApiException notFound(String message) { return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", message); }
    public static ApiException unauthorized(String message) { return new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", message); }
    public static ApiException forbidden(String message) { return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", message); }
    public static ApiException tooMany(long retryAfterSeconds) {
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "Too many attempts. Try again later.", List.of(), retryAfterSeconds);
    }

    public HttpStatus status() { return status; }
    public String code() { return code; }
    public List<FieldError> fields() { return fields; }
    public Long retryAfterSeconds() { return retryAfterSeconds; }
}
