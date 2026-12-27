// Typed error. Provider internals and secrets are never exposed.
import type { ErrorType, ValidationErrors } from "./types";

// Map an HTTP status to a stable error type, matching the QueMailer API.
const ERROR_TYPE_MAP: Record<number, ErrorType> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  422: "validation_error",
  429: "rate_limit_exceeded",
};

export class QueMailerError extends Error {
  /** HTTP status (0 for a network failure, 408 for a timeout). */
  readonly code: number;
  readonly errorType: ErrorType;
  /** Per-field detail from the API's `errors` object; `{}` when absent. */
  readonly errors: ValidationErrors;
  /** The server's X-Request-Id, when present — quote it in bug reports. */
  readonly requestId?: string;
  /** Seconds to wait before retrying, from the Retry-After header on a 429. */
  readonly retryAfter?: number;

  constructor(
    message: string,
    code = 0,
    errors: ValidationErrors = {},
    errorType?: ErrorType,
    requestId?: string,
    retryAfter?: number,
  ) {
    super(message);
    this.name = "QueMailerError";
    this.code = code;
    this.errors = errors;
    this.errorType = errorType ?? ERROR_TYPE_MAP[code] ?? "internal_error";
    this.requestId = requestId;
    this.retryAfter = retryAfter;
  }

  get isValidationError(): boolean {
    return this.errorType === "validation_error" || this.code === 422;
  }

  get isAuthenticationError(): boolean {
    return (
      this.errorType === "unauthorized" ||
      this.errorType === "forbidden" ||
      this.code === 401 ||
      this.code === 403
    );
  }

  get isRateLimitError(): boolean {
    return this.errorType === "rate_limit_exceeded" || this.code === 429;
  }
}
