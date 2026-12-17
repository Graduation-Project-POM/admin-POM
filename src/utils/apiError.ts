import axios from "axios";
import i18n from "../i18n";

/**
 * One place that turns any failure (axios error, thrown DisplayError, plain
 * Error) into something the UI can show: a translated message, the kind of
 * failure, and per-field messages when the backend said which input was wrong.
 *
 * Backend error shapes handled:
 *  - AppException middleware:   { status, code, message, details? }
 *  - ASP.NET model validation:  { title, status, errors: { Field: [msg] } }
 *  - Plain BadRequest("text"):  a string body
 *  - Unhandled exception (500): { code: "SERVER_ERROR", message, detail } —
 *    message/detail may hold exception text in development and are never shown.
 */

export type ApiErrorKind =
  | "network" // no response at all (offline, server down, CORS, certificate)
  | "validation" // 400/422 with per-field errors
  | "auth" // 401
  | "forbidden" // 403
  | "notFound" // 404
  | "conflict" // 409 (business rule: duplicate, has history, ...)
  | "rateLimit" // 429
  | "server" // 5xx
  | "business" // other 4xx with a backend message
  | "unknown"; // not an HTTP error (a bug, or a DisplayError raised by the page)

export interface ParsedApiError {
  kind: ApiErrorKind;
  status?: number;
  /** Backend machine-readable code, e.g. "EMAIL_EXISTS". */
  code?: string;
  /** User-facing, already translated where a translation exists. */
  message: string;
  /** Per-field messages keyed by camelCase field name (backend name, before any form alias). */
  fieldErrors: Record<string, string>;
}

interface BackendErrorBody {
  code?: unknown;
  message?: unknown;
  title?: unknown;
  errors?: unknown;
  details?: unknown;
}

/**
 * Backend codes that are about one specific input. The key on the right is the
 * conventional form field name; forms whose field is named differently pass an
 * alias (see `mapFieldErrors`).
 */
const CODE_FIELDS: Record<string, string> = {
  EMAIL_EXISTS: "email",
  INVALID_EMAIL: "email",
  USERNAME_EXISTS: "userName",
  PHONE_EXISTS: "phoneNumber",
  WEAK_PASSWORD: "password",
  PASSWORD_UNCHANGED: "newPassword",
  EMAIL_UNCHANGED: "newEmail",
};

// Errors already shown to the user (toast or field), so a handler further up
// the chain does not show the same failure a second time.
const reported = new WeakSet<object>();
// Errors that must not be shown at all: the session ended and the app is
// already navigating to the sign-in page, or the request was cancelled.
const silenced = new WeakSet<object>();

export const markReported = (err: unknown) => {
  if (err && typeof err === "object") reported.add(err);
};
export const wasReported = (err: unknown) =>
  !!err && typeof err === "object" && reported.has(err);
export const markSilent = (err: unknown) => {
  if (err && typeof err === "object") silenced.add(err);
};
export const isSilentError = (err: unknown) =>
  (!!err && typeof err === "object" && silenced.has(err)) || axios.isCancel(err);

// The backend's machine-readable error code (e.g. "PHONE_EXISTS"), if any.
export function getApiErrorCode(err: unknown): string | undefined {
  if (err instanceof DisplayError) return getApiErrorCode(err.cause);
  if (!axios.isAxiosError(err)) return undefined;
  const data = err.response?.data as BackendErrorBody | undefined;
  return typeof data?.code === "string" ? data.code : undefined;
}

/** Seconds from a Retry-After header, if the server sent one. */
export function getRetryAfterSeconds(err: unknown): number | undefined {
  if (!axios.isAxiosError(err)) return undefined;
  const raw = err.response?.headers?.["retry-after"];
  const seconds = Number(raw);
  return raw != null && Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

/** "Examples[0].Input" / "$.firstName" / "dto.FirstName" -> "input" / "firstName" / "firstName". */
export function normalizeFieldKey(key: string): string {
  const last = key.replace(/^\$\.?/, "").split(".").pop() ?? key;
  const bare = last.replace(/\[\d+\]/g, "");
  return bare ? bare.charAt(0).toLowerCase() + bare.slice(1) : bare;
}

const kindForStatus = (status: number, hasFieldErrors: boolean): ApiErrorKind => {
  if (hasFieldErrors && (status === 400 || status === 422)) return "validation";
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 404) return "notFound";
  if (status === 409) return "conflict";
  if (status === 429) return "rateLimit";
  if (status >= 500) return "server";
  return "business";
};

const isEnglish = () => (i18n.resolvedLanguage ?? i18n.language ?? "en").startsWith("en");

/** Parses any thrown value. `fallback` is the message used when nothing better is known. */
export function parseApiError(err: unknown, fallback: string): ParsedApiError {
  if (err instanceof DisplayError) {
    return { kind: "unknown", message: err.message, fieldErrors: { ...err.fieldErrors } };
  }

  if (!axios.isAxiosError(err)) {
    // A programming error, not something the user can act on. Never show its text.
    return { kind: "unknown", message: fallback, fieldErrors: {} };
  }

  if (!err.response) {
    return {
      kind: "network",
      message: i18n.t(
        "errors.serverUnreachable",
        "Cannot reach the server. Check your connection and try again.",
      ),
      fieldErrors: {},
    };
  }

  const status = err.response.status;
  const raw = err.response.data as BackendErrorBody | string | undefined;
  const data: BackendErrorBody | undefined = raw && typeof raw === "object" ? raw : undefined;
  const code = typeof data?.code === "string" ? data.code : undefined;

  const withRetry = (text: string) => {
    const seconds = getRetryAfterSeconds(err);
    return seconds && (status === 429 || status === 503)
      ? `${text} ${i18n.t("errors.retryAfter", { seconds })}`
      : text;
  };

  // Per-field messages from ASP.NET model validation.
  const fieldErrors: Record<string, string> = {};
  if (data?.errors && typeof data.errors === "object") {
    for (const [key, value] of Object.entries(data.errors as Record<string, unknown>)) {
      const first = Array.isArray(value) ? value.find((m) => typeof m === "string" && m) : value;
      if (typeof first !== "string" || !first) continue;
      const field = normalizeFieldKey(key);
      if (!field || fieldErrors[field]) continue;
      // Framework messages are English only; in other languages say it plainly.
      fieldErrors[field] = isEnglish()
        ? first
        : i18n.t("errors.fieldInvalid", "This value is not valid.");
    }
  }
  // A code that names one input (EMAIL_EXISTS, ...) is also a field error.
  if (code && CODE_FIELDS[code]) {
    fieldErrors[CODE_FIELDS[code]] = i18n.exists(`errors.${code}`)
      ? i18n.t(`errors.${code}`)
      : typeof data?.message === "string"
        ? data.message
        : fallback;
  }

  const kind = kindForStatus(status, Object.keys(fieldErrors).length > 0);

  let message: string;
  if (code && i18n.exists(`errors.${code}`)) {
    const details = data?.details && typeof data.details === "object" ? data.details : {};
    message = withRetry(i18n.t(`errors.${code}`, details as Record<string, unknown>));
  } else if (status >= 500) {
    // Server-side text can carry exception details: never show it.
    message = withRetry(i18n.t("errors.SERVER_ERROR", "Something went wrong on the server. Please try again."));
  } else if (kind === "validation") {
    message = i18n.t("errors.validationSummary", "Some fields need your attention. Please correct them and try again.");
  } else if (typeof data?.message === "string" && data.message) {
    // AppException messages are written for users (no stack traces).
    message = withRetry(data.message);
  } else if (status === 401) {
    message = i18n.t("errors.SESSION_ENDED", "Your session has expired or you're not logged in. Please log in again.");
  } else if (status === 403) {
    message = i18n.t("errors.FORBIDDEN", "You don't have permission to perform this action.");
  } else if (status === 404) {
    message = i18n.t("errors.NOT_FOUND", "The requested item was not found.");
  } else if (status === 429) {
    message = withRetry(i18n.t("errors.RATE_LIMITED", "Too many requests. Please wait and try again."));
  } else {
    message = fallback;
  }

  return { kind, status, code, message, fieldErrors };
}

/**
 * A user-facing message for an API error, in the current language when the
 * backend's error code is known (`errors.<CODE>` in the locales).
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  return parseApiError(err, fallback).message;
}

/**
 * Picks the field errors a form can show. `fields` lists the form's own field
 * names; `aliases` maps a backend field name to a form one
 * (e.g. { phoneNumber: "phone", name: "title" }). Anything left over is
 * returned in `unmatched` so it can still be shown as a toast.
 */
export function mapFieldErrors(
  fieldErrors: Record<string, string>,
  fields: readonly string[],
  aliases: Record<string, string> = {},
): { matched: Record<string, string>; unmatched: string[] } {
  const matched: Record<string, string> = {};
  const unmatched: string[] = [];
  const known = new Set(fields);
  for (const [backendKey, message] of Object.entries(fieldErrors)) {
    const target = aliases[backendKey] ?? backendKey;
    if (known.has(target)) matched[target] = message;
    else unmatched.push(message);
  }
  return { matched, unmatched };
}

/**
 * An error whose message is already user-facing. Pages throw it from save /
 * confirm handlers so the open form or dialog that called them can show it
 * (as a toast, keeping the form open) instead of the page showing it later.
 * It may carry field errors so the form can mark the right inputs.
 */
export class DisplayError extends Error {
  readonly fieldErrors: Record<string, string>;
  /** The original failure, when wrapped (kept for code checks like ACCOUNT_HAS_HISTORY). */
  readonly cause?: unknown;

  constructor(message: string, options?: { fieldErrors?: Record<string, string>; cause?: unknown }) {
    super(message);
    this.name = "DisplayError";
    this.fieldErrors = options?.fieldErrors ?? {};
    this.cause = options?.cause;
  }
}

/** Wraps any caught error into a DisplayError with a readable message, keeping its field errors. */
export function toDisplayError(err: unknown, fallback: string): DisplayError {
  if (err instanceof DisplayError) return err;
  const parsed = parseApiError(err, fallback);
  const wrapped = new DisplayError(parsed.message, { fieldErrors: parsed.fieldErrors, cause: err });
  if (wasReported(err)) markReported(wrapped);
  if (isSilentError(err)) markSilent(wrapped);
  return wrapped;
}
