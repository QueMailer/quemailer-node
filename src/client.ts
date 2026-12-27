import { QueMailerError } from "./errors";
import type {
  BatchEmailResponse,
  BatchOptions,
  ClientOptions,
  EmailAddress,
  MessageStatus,
  SendEmailParams,
  SendEmailResponse,
  ValidationErrors,
} from "./types";

const DEFAULT_BASE = "https://api.quemailer.com";

/**
 * QueMailer API client. One credit is charged per unique recipient across
 * To/Cc/Bcc. Single sends are not deduplicated; for safe retries use `batch`
 * with an idempotency key (a batch may hold a single email).
 */
export class QueMailer {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeout: number;

  constructor(config: string | ClientOptions) {
    if (typeof config === "string") {
      this.apiKey = config;
      this.baseUrl = DEFAULT_BASE;
      this.timeout = 30000;
    } else {
      this.apiKey = config.apiKey;
      this.baseUrl = (config.baseUrl ?? DEFAULT_BASE).replace(/\/$/, "");
      this.timeout = config.timeout ?? 30000;
    }
    if (!this.apiKey?.trim()) throw new QueMailerError("API key is required", 401);
  }

  /**
   * Send a message. Returns the message id. A 200 response means the message
   * was accepted and billed, not that it was delivered — check the message
   * status or your logs for the final outcome.
   */
  async send(params: SendEmailParams): Promise<SendEmailResponse> {
    this.validate(params);
    return this.request<SendEmailResponse>("POST", "/v1/messages", params);
  }

  /**
   * Send up to 100 emails in one request, each validated and billed
   * independently. Returns one result per email in input order; inspect each
   * result's `status` ("success" | "error" | "spam"). The call itself only
   * throws on a whole-batch failure (auth, credit, a malformed body) or an
   * empty array. Pass an idempotency key via `opts` to make a retry safe.
   */
  async batch(emails: SendEmailParams[], opts?: BatchOptions): Promise<BatchEmailResponse> {
    if (!emails?.length) {
      throw new QueMailerError("emails array is required and cannot be empty", 422, {
        emails: "at least one email is required",
      }, "validation_error");
    }
    const headers = opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : undefined;
    return this.request<BatchEmailResponse>("POST", "/v1/messages/batch", { emails }, headers);
  }

  /** Fetch the current status of a sent message. */
  async getMessage(messageId: string): Promise<MessageStatus> {
    return this.request<MessageStatus>("GET", `/v1/messages/${encodeURIComponent(messageId)}`);
  }

  private async request<T>(method: string, path: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          ...extraHeaders,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });

      const requestId = res.headers.get("x-request-id") ?? undefined;
      const retryAfterRaw = res.headers.get("retry-after");
      const retryAfter = retryAfterRaw != null && retryAfterRaw !== "" && Number.isFinite(Number(retryAfterRaw))
        ? Number(retryAfterRaw)
        : undefined;
      const text = await res.text();
      // The rate-limit / DDoS layer can return a non-JSON 429/502, so parse
      // defensively and keep the HTTP status even when the body isn't JSON.
      let data: Record<string, unknown> = {};
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = {};
        }
      }
      if (!res.ok) {
        throw new QueMailerError(
          (data.message as string) ?? res.statusText ?? "request failed",
          res.status,
          (data.errors as ValidationErrors) ?? {},
          data.error_type as never,
          requestId,
          retryAfter,
        );
      }
      return data as T;
    } catch (e) {
      if (e instanceof QueMailerError) throw e;
      if ((e as Error).name === "AbortError") throw new QueMailerError("request timed out", 408);
      throw new QueMailerError((e as Error).message, 0);
    } finally {
      clearTimeout(timer);
    }
  }

  // Lightweight client-side check so obvious mistakes fail before a round trip.
  // Kept no stricter than the server, which does the authoritative validation.
  private validate(p: SendEmailParams): void {
    const errors: Record<string, string> = {};
    const from = emailOf(p.from);
    if (!from) errors.from = '"from" is required';
    else if (!isEmail(from)) errors.from = '"from" is not a valid address';
    if (!p.to?.length || !p.to.some((t) => isEmail(emailOf(t)))) {
      errors.to = '"to" must contain at least one valid recipient';
    }
    if (!p.subject) errors.subject = '"subject" is required';
    if (!p.html && !p.text) errors.body = 'either "html" or "text" is required';
    if (Object.keys(errors).length) {
      throw new QueMailerError(Object.values(errors)[0], 422, errors, "validation_error");
    }
  }
}

// emailOf pulls the bare address out of either address form.
function emailOf(a: EmailAddress | undefined): string {
  if (!a) return "";
  if (typeof a === "object") return a.email ?? "";
  const m = a.match(/<([^>]+)>/);
  return (m ? m[1] : a).trim();
}

function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}
