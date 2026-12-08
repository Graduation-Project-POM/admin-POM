import axios from "axios";
import i18n from "../i18n";

// The backend's machine-readable error code (e.g. "PHONE_EXISTS"), if any.
export function getApiErrorCode(err: unknown): string | undefined {
  if (!axios.isAxiosError(err)) return undefined;
  const data = err.response?.data as { code?: unknown } | undefined;
  return typeof data?.code === "string" ? data.code : undefined;
}

/** Seconds from a Retry-After header, if the server sent one. */
export function getRetryAfterSeconds(err: unknown): number | undefined {
  if (!axios.isAxiosError(err)) return undefined;
  const raw = err.response?.headers?.["retry-after"];
  const seconds = Number(raw);
  return raw != null && Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

/**
 * A user-facing message for an API error, in the current language when the
 * backend's error code is known (`errors.<CODE>` in the locales). Otherwise the
 * server's own message, as before.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof DisplayError) return err.message;
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return i18n.t(
        "errors.serverUnreachable",
        "Cannot reach the server. Make sure the backend is running and reachable (and, in local development, that the dev certificate is trusted).",
      );
    }

    const status = err.response.status;
    const data = err.response.data as
      | {
          code?: unknown;
          message?: string;
          title?: string;
          errors?: Record<string, string[]>;
          details?: Record<string, unknown>;
        }
      | undefined;

    const withRetry = (text: string) => {
      const seconds = getRetryAfterSeconds(err);
      return seconds && (status === 429 || status === 503)
        ? `${text} ${i18n.t("errors.retryAfter", { seconds })}`
        : text;
    };

    const code = typeof data?.code === "string" ? data.code : undefined;
    if (code && i18n.exists(`errors.${code}`)) {
      const details = data?.details && typeof data.details === "object" ? data.details : {};
      return withRetry(i18n.t(`errors.${code}`, details));
    }

    if (data?.message) return withRetry(data.message);

    if (data?.errors) {
      const messages = Object.values(data.errors).flat().filter(Boolean);
      if (messages.length) return messages.join(" ");
    }

    if (data?.title) return data.title;

    if (status === 401)
      return i18n.t("errors.SESSION_ENDED", "Your session has expired or you're not logged in. Please log in again.");
    if (status === 403) return i18n.t("errors.FORBIDDEN", "You don't have permission to perform this action.");
    if (status === 404) return i18n.t("errors.NOT_FOUND", "The requested item was not found.");

    return `${fallback} (HTTP ${status})`;
  }

  return fallback;
}

/**
 * An error whose message is already user-facing. Pages throw it from save /
 * confirm handlers so the open form or dialog can show the message inline
 * instead of the page showing it after the dialog closes.
 */
export class DisplayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DisplayError";
  }
}

/** Wraps any caught error into a DisplayError with a readable message. */
export function toDisplayError(err: unknown, fallback: string): DisplayError {
  if (err instanceof DisplayError) return err;
  return new DisplayError(getApiErrorMessage(err, fallback));
}
