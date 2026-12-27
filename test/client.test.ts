// Run: npm test  (builds to dist/, then runs with node:test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { QueMailer, QueMailerError } from "../dist/index.js";

type Stub = { status: number; body?: unknown; raw?: string; headers?: Record<string, string> };

function stubFetch(handler: (url: string, init: RequestInit) => Stub) {
  (globalThis as any).fetch = async (url: string, init: RequestInit) => {
    const r = handler(url, init);
    const text = r.raw ?? JSON.stringify(r.body ?? {});
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      statusText: "",
      headers: { get: (k: string) => (r.headers || {})[k.toLowerCase()] ?? null },
      text: async () => text,
    } as unknown as Response;
  };
}

test("constructor: accepts a bare api-key string and rejects a blank key", () => {
  const qm = new QueMailer("qm_abc");
  assert.ok(qm instanceof QueMailer);
  assert.throws(() => new QueMailer("  "), (e: unknown) => e instanceof QueMailerError && (e as QueMailerError).code === 401);
  assert.throws(() => new QueMailer({ apiKey: "" }), (e: unknown) => e instanceof QueMailerError);
});

test("send: returns the message id, sets auth + accept headers, and never sends an idempotency key", async () => {
  let captured: { url: string; init: RequestInit } | null = null;
  stubFetch((url, init) => {
    captured = { url, init };
    return { status: 200, body: { message_id: "m1" } };
  });
  const qm = new QueMailer({ apiKey: "qm_abc_def", baseUrl: "https://api.test" });
  const res = await qm.send({ from: "a@b.com", to: ["c@d.com"], subject: "s", text: "t" });

  assert.equal(res.message_id, "m1");
  const h = captured!.init.headers as Record<string, string>;
  assert.equal(h.Authorization, "Bearer qm_abc_def");
  assert.equal(h.Accept, "application/json");
  assert.equal(h["Idempotency-Key"], undefined); // single sends are never deduplicated
  assert.equal(captured!.url, "https://api.test/v1/messages");
});

test("send: client-side validation throws a 422 QueMailerError before any request", async () => {
  stubFetch(() => {
    throw new Error("fetch must not be called");
  });
  const qm = new QueMailer("k");
  await assert.rejects(
    () => qm.send({ from: "a@b.com", to: ["c@d.com"], subject: "", text: "t" }),
    (e: unknown) => e instanceof QueMailerError && (e as QueMailerError).isValidationError && (e as QueMailerError).code === 422,
  );
});

test("batch: wraps emails, carries the idempotency key, returns per-item results, and rejects an empty array", async () => {
  let captured: { url: string; init: RequestInit } | null = null;
  stubFetch((url, init) => {
    captured = { url, init };
    return {
      status: 207,
      body: {
        results: [
          { status: "success", message_id: "m1" },
          { status: "error", status_code: 422, error_type: "validation_error", message: "Domain x not found" },
        ],
      },
    };
  });
  const qm = new QueMailer({ apiKey: "k", baseUrl: "https://api.test" });
  const res = await qm.batch(
    [
      { from: "a@b.com", to: ["c@d.com"], subject: "s", text: "t" },
      { from: "a@x.com", to: ["e@f.com"], subject: "s", text: "t" },
    ],
    { idempotencyKey: "batch-1" },
  );

  assert.equal(captured!.url, "https://api.test/v1/messages/batch");
  const h = captured!.init.headers as Record<string, string>;
  assert.equal(h["Idempotency-Key"], "batch-1");
  const body = JSON.parse(captured!.init.body as string);
  assert.equal(body.emails.length, 2);
  assert.equal(res.results.length, 2);
  assert.equal(res.results[0].status, "success");
  assert.equal(res.results[1].status, "error");

  await assert.rejects(() => qm.batch([]), (e: unknown) => e instanceof QueMailerError);
});

test("error responses map to a QueMailerError with code, errorType, field errors, request id, and getters", async () => {
  stubFetch(() => ({
    status: 422,
    body: { status_code: 422, message: "Validation failed", errors: { subject: '"subject" is required' } },
    headers: { "x-request-id": "req-9" },
  }));
  const qm = new QueMailer({ apiKey: "k", baseUrl: "https://api.test" });
  await assert.rejects(
    () => qm.batch([{ from: "a@b.com", to: ["c@d.com"], subject: "s", text: "t" }], { idempotencyKey: "x" }),
    (e: unknown) => {
      const err = e as QueMailerError;
      assert.ok(err instanceof QueMailerError);
      assert.equal(err.code, 422);
      assert.equal(err.errorType, "validation_error");
      assert.equal(err.message, "Validation failed");
      assert.equal(err.requestId, "req-9");
      assert.equal(err.errors.subject, '"subject" is required');
      assert.ok(err.isValidationError);
      return true;
    },
  );
});

test("a non-JSON rate-limit body still surfaces the 429 status and the Retry-After seconds", async () => {
  stubFetch(() => ({ status: 429, raw: "<html>429 Too Many Requests</html>", headers: { "retry-after": "5" } }));
  const qm = new QueMailer({ apiKey: "k", baseUrl: "https://api.test" });
  await assert.rejects(
    () => qm.getMessage("m1"),
    (e: unknown) => {
      const err = e as QueMailerError;
      assert.equal(err.code, 429);
      assert.ok(err.isRateLimitError);
      assert.equal(err.retryAfter, 5);
      return true;
    },
  );
});

test("an aborted request surfaces as a 408 timeout error", async () => {
  (globalThis as any).fetch = async () => {
    const e = new Error("aborted");
    e.name = "AbortError";
    throw e;
  };
  const qm = new QueMailer({ apiKey: "k", baseUrl: "https://api.test", timeout: 5 });
  await assert.rejects(
    () => qm.getMessage("m1"),
    (e: unknown) => (e as QueMailerError).code === 408,
  );
});
