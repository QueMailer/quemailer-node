# QueMailer Node.js SDK

Official Node.js & TypeScript SDK for [QueMailer](https://quemailer.com) — a transactional email API for apps and websites.

[![npm](https://img.shields.io/npm/v/quemailer.svg)](https://www.npmjs.com/package/quemailer)
[![types](https://img.shields.io/npm/types/quemailer.svg)](https://www.npmjs.com/package/quemailer)
[![license](https://img.shields.io/npm/l/quemailer.svg)](./LICENSE)
[![node](https://img.shields.io/node/v/quemailer.svg)](https://nodejs.org)

Send the email your app depends on — password resets, receipts, notifications — through one clean API. One email or up to 100 in a single batch, with attachments, inline images and safe retries.

```bash
npm install quemailer
```

To send you need an API key and a verified sending domain from the QueMailer dashboard.

## Features

- **Send one email, or up to 100** in a single batch request
- **To, CC and BCC** with up to 50 recipients per email, plus reply-to and custom headers
- **Attachments and inline images** — a plain-text part is generated for you when you send only HTML
- **Idempotent batches** — retry a timed-out batch with the same key and it never double-sends
- **Typed errors** — `QueMailerError` with the API message, field errors, and `isValidationError` / `isAuthenticationError` / `isRateLimitError` checks
- **Zero runtime dependencies**, ESM + CommonJS builds, TypeScript types included
- Node.js 22+

## Quick start

```ts
import { QueMailer } from "quemailer";

const qm = new QueMailer("qm_your_api_key");

const { message_id } = await qm.send({
  from: { email: "hello@yourdomain.com", name: "Your App" },
  to: [{ email: "user@example.com" }],
  subject: "Welcome!",
  html: "<h1>Hello!</h1><p>Thanks for signing up.</p>",
});

console.log(message_id);
```

Addresses accept an object `{ email, name }` or a string — `"user@example.com"` or `"Name <user@example.com>"`.

## Usage

### Send an email

```ts
await qm.send({
  from: { email: "hello@yourdomain.com", name: "Your App" },
  to: [
    { email: "user@example.com" },
    { email: "another@example.com", name: "John Doe" },
  ],
  subject: "Hello!",
  html: "<h1>Welcome</h1>",
  text: "Welcome", // optional — generated from html if omitted
});
```

### CC, BCC and reply-to

```ts
await qm.send({
  from: { email: "hello@yourdomain.com" },
  to: [{ email: "user@example.com" }],
  cc: [{ email: "cc@example.com" }],
  bcc: [{ email: "bcc@example.com" }],
  reply_to: { email: "support@yourdomain.com", name: "Support" },
  subject: "Hello",
  html: "<p>Hello world</p>",
});
```

### Attachments

```ts
import { readFileSync } from "node:fs";

await qm.send({
  from: { email: "hello@yourdomain.com" },
  to: [{ email: "user@example.com" }],
  subject: "Your invoice",
  html: "<p>Your invoice is attached.</p>",
  attachments: [
    {
      type: "application/pdf",
      name: "invoice.pdf",
      content: readFileSync("invoice.pdf").toString("base64"),
    },
  ],
});
```

### Inline images

Give an attachment a `content_id` and reference it from the HTML with `cid:`:

```ts
await qm.send({
  from: { email: "hello@yourdomain.com" },
  to: [{ email: "user@example.com" }],
  subject: "Welcome",
  html: '<img src="cid:logo@yourdomain.com" alt="Logo">',
  attachments: [
    {
      type: "image/png",
      name: "logo.png",
      content: readFileSync("logo.png").toString("base64"),
      content_id: "logo@yourdomain.com",
    },
  ],
});
```

### Batch sending

Send up to 100 emails in one request. Each is validated and billed on its own, and you get one result per email in input order — a single bad address never blocks the rest.

```ts
const { results } = await qm.batch([
  {
    from: { email: "hello@yourdomain.com" },
    to: [{ email: "user1@example.com" }],
    subject: "Hello User 1",
    html: "<p>Welcome!</p>",
  },
  {
    from: { email: "hello@yourdomain.com" },
    to: [{ email: "user2@example.com" }],
    subject: "Hello User 2",
    html: "<p>Welcome!</p>",
  },
]);

for (const r of results) {
  if (r.status === "success") console.log("Sent:", r.message_id);
  else console.warn("Not sent:", r.status, r.message); // "error" or "spam"
}
```

The call itself throws only on a whole-batch failure — auth, insufficient credit, a malformed body, or an empty array. Per-email problems come back inside `results`.

### Idempotent retries

Pass an `idempotencyKey` to make a batch safe to retry. Create the key **once** and reuse it across retries: a repeat with the same key and body returns the original response and sends nothing again.

```ts
import { randomUUID } from "node:crypto";

const key = randomUUID();

await qm.batch(emails, { idempotencyKey: key });
// ...network blip, retry with the same key — no double send:
await qm.batch(emails, { idempotencyKey: key });
```

Single `send()` calls are **not** deduplicated — a retried `send()` can send twice. For exactly-once delivery, use `batch()` (it may hold a single email) with a key.

### Message status

A 200 from `send()` means the message was accepted and billed, not that it was delivered. Poll its status:

```ts
const status = await qm.getMessage(message_id);

console.log(status.recipientCount, status.acceptedAt);
for (const r of status.recipients) {
  console.log(r.address, r.field, r.status, r.failureReason ?? "");
}
```

## Configuration

```ts
// API key only
const qm = new QueMailer("qm_your_api_key");

// with options
const qm = new QueMailer({
  apiKey: "qm_your_api_key",
  baseUrl: "https://api.quemailer.com", // optional
  timeout: 30000, // optional, in milliseconds
});
```

## Error handling

```ts
import { QueMailer, QueMailerError } from "quemailer";

try {
  await qm.send({ /* ... */ });
} catch (error) {
  if (error instanceof QueMailerError) {
    console.log(error.message);   // human-readable message
    console.log(error.code);      // HTTP status (0 = network, 408 = timeout)
    console.log(error.errors);    // per-field detail, {} when none
    console.log(error.requestId); // quote this in a bug report

    if (error.isValidationError) { /* 422 */ }
    if (error.isAuthenticationError) { /* 401 / 403 */ }
    if (error.isRateLimitError) { /* 429 — the server sets Retry-After */ }
  }
}
```

The server enforces the rate limit and returns `429` with a `Retry-After` header; wait that long and send the same request again. The SDK does not retry on its own — read `error.retryAfter` (seconds) to pace your retry:

```ts
try {
  await qm.send(msg);
} catch (error) {
  if (error instanceof QueMailerError && error.isRateLimitError) {
    await new Promise((r) => setTimeout(r, (error.retryAfter ?? 5) * 1000));
    // ...then resend the same request
  }
}
```

## TypeScript

Everything is typed. Import what you need:

```ts
import {
  QueMailer,
  QueMailerError,
  type SendEmailParams,
  type SendEmailResponse,
  type BatchEmailResult,
  type BatchEmailResponse,
  type BatchOptions,
  type MessageStatus,
  type Address,
  type Attachment,
} from "quemailer";
```

`QueMailer` is also the default export: `import QueMailer from "quemailer"`.

## Limits and behaviour

| | |
|---|---|
| Base URL | `https://api.quemailer.com` |
| API key | Passed as a Bearer token. Create it in the dashboard; it can be restricted to one sending domain |
| From address | Must use a domain you have verified in QueMailer |
| Recipients | Up to 50 per request across `to`, `cc` and `bcc` |
| Subject | Up to 998 characters |
| Body | Up to 2 MiB (text + HTML combined) |
| Attachments | Up to 10 MB per email, combined |
| Assembled message | Up to 32 MB |
| Batch | Up to 100 emails per request |
| Billing | One credit per unique recipient across `to`/`cc`/`bcc`; an address repeated across fields counts once |
| Rate limit (per workspace) | 50 emails/second across every send path combined (a `send()` counts as 1, a `batch()` as its email count); the batch endpoint also allows up to 10 requests/second. Over either, `429` with `Retry-After: 5` — wait, then resend |

## Requirements

- Node.js 22 or higher

## License

MIT
