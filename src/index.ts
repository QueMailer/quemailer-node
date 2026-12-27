import { QueMailer } from "./client";

export { QueMailer } from "./client";
export { QueMailerError } from "./errors";
export type {
  Address,
  EmailAddress,
  Attachment,
  SendEmailParams,
  SendEmailResponse,
  BatchOptions,
  BatchEmailResult,
  BatchEmailResponse,
  MessageStatus,
  ValidationErrors,
  ErrorType,
  ClientOptions,
} from "./types";

export default QueMailer;
