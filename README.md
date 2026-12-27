# quemailer

Official Node.js/TypeScript SDK for the [QueMailer](https://quemailer.com) email API.

```bash
npm install quemailer
```

Ships both ESM and CommonJS, so `import` and `require` both work. Requires Node.js 22+.

## Quick start

```ts
import { QueMailer } from "quemailer";

const qm = new QueMailer("qm_your_api_key"); // or { apiKey, baseUrl?, timeout? }

const res = await qm.send({
  from: { email: "noreply@mail.quemailer.com", name: "Updates" }, // domain must be verified + in the key's scope
  to: [{ email: "customer@example.com", name: "Customer" }],
  subject: "Welcome",
  html: "<p>Thanks for signing up.</p>", // a text part is generated if you omit text
  reply_to: "Support <help@quemailer.com>",
});

console.log(res.message_id);

const status = await qm.getMessage(res.message_id);
```

Addresses (`from`, `reply_to`, and entries of `to`/`cc`/`bcc`) may be an object `{ email, name }` or a string (`"a@x.com"` or `"Name <a@x.com>"`).

## Configuration

```ts
const qm = new QueMailer("qm_your_api_key");
// or:
const qm = new QueMailer({
  apiKey: "qm_your_api_key",
  baseUrl: "https://api.quemailer.com", // optional
  timeout: 30000, // optional, ms
});
```

## Batch

Send up to 100 emails in one request. Each is validated and billed independently; the response has one result per email, in input order.

```ts
import { randomUUID } from "node:crypto";

const key = randomUUID(); // create once, reuse across retries of this batch

const { results } = await qm.batch(
  [
    { from: "noreply@mail.quemailer.com", to: ["a@example.com"], subject: "Hi A", html: "<p>Hi</p>" },
    { from: "noreply@mail.quemailer.com", to: ["b@example.com"], subject: "Hi B", html: "<p>Hi</p>" },
  ],
  { idempotencyKey: key }, // optional; makes a retried batch safe
);

for (const r of results) {
  if (r.status === "success") console.log(r.message_id);
  else console.warn(r.status, r.message); // "error" or "spam"
}
```

The call throws a `QueMailerError` only on a whole-batch failure (auth, insufficient credit for the sum of recipients, a malformed body, or an empty array). Per-email problems are reported inside `results`, not thrown.

## Error handling

```ts
import { QueMailer, QueMailerError } from "quemailer";

try {
  await qm.send({ from: "noreply@mail.quemailer.com", to: ["a@example.com"], subject: "Hi", html: "<p>Hi</p>" });
} catch (error) {
  if (error instanceof QueMailerError) {
    console.log(error.message, error.code, error.errorType, error.errors, error.requestId);
    if (error.isValidationError) { /* 422 */ }
    if (error.isAuthenticationError) { /* 401 / 403 */ }
    if (error.isRateLimitError) { /* 429 — the server sets Retry-After */ }
  }
}
```

`code` is the HTTP status (0 for a network failure, 408 for a timeout). `errors` is the per-field detail (`{}` when absent). The server enforces the rate limit and sends `Retry-After`; the SDK does not retry on its own.

## Notes

- **Per-recipient billing.** One credit per unique recipient across To/Cc/Bcc. An address repeated across fields is counted once.
- **Idempotency.** Single sends are never deduplicated — a retried `send()` can send twice. For safe retries use `batch()` (which may hold a single email) with an `idempotencyKey`: retrying with the same key and the same body returns the original response and sends nothing again.
- **Acceptance ≠ delivery.** `send()` resolving means the message was accepted and billed, not that it was delivered. Poll `getMessage()` or use webhooks for delivery/bounce/complaint.

## Attachments

```ts
await qm.send({
  from: "noreply@mail.quemailer.com",
  to: ["a@example.com"],
  subject: "Your receipt",
  html: '<p>Attached. <img src="cid:logo@acme.com"></p>',
  attachments: [
    { type: "application/pdf", name: "receipt.pdf", content: base64Pdf },
    { type: "image/png", name: "logo.png", content: base64Png, content_id: "logo@acme.com" }, // inline image
  ],
});
```

Limits: 50 recipients/request (combined across to/cc/bcc), 2 MiB body, 10 MB attachments combined.

## TypeScript

Exported types: `SendEmailParams`, `SendEmailResponse`, `BatchEmailResult`, `BatchEmailResponse`, `BatchOptions`, `MessageStatus`, `Address`, `EmailAddress`, `Attachment`, `ValidationErrors`, `ErrorType`, `ClientOptions`, and the `QueMailer` class (also the default export) and `QueMailerError`.
