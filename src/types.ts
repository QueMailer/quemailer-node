// Public request/response types, matching the QueMailer HTTP API.

/** An address object. A bare string ("a@x.com" or "Name <a@x.com>") also works. */
export interface Address {
  email: string;
  name?: string;
}

/** Any field that takes an address: an object or a string form. */
export type EmailAddress = Address | string;

export interface Attachment {
  /** MIME type, e.g. "application/pdf" or "image/png". */
  type: string;
  /** File name shown to the recipient. */
  name: string;
  /** Base64-encoded content. */
  content: string;
  /**
   * Makes this an inline image instead of an attachment. Reference it from your
   * HTML as <img src="cid:logo@acme.com"> with content_id "logo@acme.com".
   */
  content_id?: string;
}

export interface SendEmailParams {
  from: EmailAddress;
  /** Recipients (max 50 across to/cc/bcc). */
  to: EmailAddress[];
  subject: string;
  html?: string;
  text?: string;
  cc?: EmailAddress[];
  bcc?: EmailAddress[];
  /** Reply-To address: object, "Name <a@x.com>" string, or bare address. */
  reply_to?: EmailAddress;
  /** Custom headers (string keys and values). */
  headers?: Record<string, string>;
  attachments?: Attachment[];
}

/** The send response: a unique id for the accepted message. */
export interface SendEmailResponse {
  message_id: string;
}

/** Per-email outcome in a batch response, returned in input order. */
export interface BatchEmailResult {
  status: "success" | "error" | "spam";
  message_id?: string;
  /** Present on an "error" item: the per-email HTTP status (e.g. 422). */
  status_code?: number;
  /** Present on an "error" item, e.g. "validation_error". */
  error_type?: ErrorType;
  message?: string;
  errors?: ValidationErrors;
}

/** The batch response: one result per input email, in order. */
export interface BatchEmailResponse {
  results: BatchEmailResult[];
}

export interface BatchOptions {
  /**
   * Idempotency key sent as the Idempotency-Key header. Retrying with the same
   * key and the same body returns the original response and sends nothing
   * again. Create one key per distinct batch (e.g. a UUID) and reuse it across
   * retries: 1–255 printable ASCII characters, no spaces.
   */
  idempotencyKey?: string;
}

export interface MessageStatus {
  messageId: string;
  from: string;
  subject: string;
  recipientCount: number;
  acceptedAt: string;
  recipients: {
    recipientId: string;
    address: string;
    field: string;
    status: string;
    failureReason?: string;
  }[];
  meta?: { spam_recipients: string[] };
}

/** Either shape the `errors` object may take: a string or a nested map. */
export type ValidationErrors = Record<string, string | Record<string, string>>;

export type ErrorType =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation_error"
  | "rate_limit_exceeded"
  | "internal_error";

export interface ClientOptions {
  apiKey: string;
  /** API origin, default https://api.quemailer.com */
  baseUrl?: string;
  /** Request timeout in ms, default 30000. */
  timeout?: number;
}
