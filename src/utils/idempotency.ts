import axios from "axios";
import i18n from "../i18n";
import { DisplayError, getApiErrorCode } from "./apiError";

/**
 * Retry-safe create requests (backend: Idempotency-Key header).
 *
 * Every create a user starts gets a new key. When its outcome is unknown — no answer arrived
 * (connection lost, timeout) or the server failed — the key is kept, and the next attempt of the same
 * operation sends the same key: if the first attempt was saved, the backend answers with its original
 * result instead of saving it again. Keys are kept in this tab's session storage per signed-in user and
 * operation, so they survive a page refresh, navigation and closing the form.
 *
 * If the data was changed after an unknown outcome and the first attempt had been saved, the backend
 * refuses (IDEMPOTENCY_KEY_REUSED): the user is told that the earlier attempt was saved, and the key is
 * dropped so the next attempt is a new operation.
 */

const PREFIX = "pendingOperation:";
/** Shorter than the backend's 24 h retention, so a kept key is never sent after the server forgot it. */
const KEY_TTL_MS = 12 * 60 * 60 * 1000;

interface PendingKey {
  key: string;
  since: number;
}

function storageKey(scope: string): string {
  let user = "";
  try {
    user = localStorage.getItem("userName") ?? "";
  } catch {
    /* no storage */
  }
  return `${PREFIX}${user}:${scope}`;
}

function read(scope: string): PendingKey | null {
  try {
    const raw = sessionStorage.getItem(storageKey(scope));
    return raw ? (JSON.parse(raw) as PendingKey) : null;
  } catch {
    return null;
  }
}

function write(scope: string, value: PendingKey | null): void {
  try {
    if (value) sessionStorage.setItem(storageKey(scope), JSON.stringify(value));
    else sessionStorage.removeItem(storageKey(scope));
  } catch {
    /* storage unavailable: the key lives for this attempt only */
  }
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** No answer arrived, or the server failed: the request may or may not have been saved. */
export function isOutcomeUnknown(err: unknown): boolean {
  if (!axios.isAxiosError(err)) return false;
  if (!err.response) return true;
  return err.response.status >= 500;
}

/** True while an earlier attempt of this operation has an unknown outcome. */
export function hasUnresolvedOperation(scope: string): boolean {
  return read(scope) != null;
}

interface Options {
  /** Called when the backend reports that an earlier attempt was already saved (refresh the list). */
  onAlreadySaved?: () => void;
}

/**
 * Runs one create request with an Idempotency-Key. `scope` names the operation and its target, e.g.
 * "group-create" or `bank-submit:${problemId}`. Errors are rethrown (translated where the outcome
 * needs explaining) so the form keeps its data and shows them as usual.
 */
export async function withIdempotency<T>(scope: string, call: (key: string) => Promise<T>, options: Options = {}): Promise<T> {
  const pending = read(scope);
  if (pending && Date.now() - pending.since > KEY_TTL_MS) {
    // Too old to confirm safely: never send a new key silently for it.
    write(scope, null);
    options.onAlreadySaved?.();
    throw new DisplayError(i18n.t("operation.unconfirmed", { time: new Date(pending.since).toLocaleString(i18n.language) }));
  }
  const current = pending ?? { key: newIdempotencyKey(), since: Date.now() };
  write(scope, current);

  try {
    const result = await call(current.key);
    write(scope, null); // saved (first time, or the original result replayed)
    return result;
  } catch (err) {
    const code = getApiErrorCode(err);
    if (code === "REQUEST_IN_PROGRESS") throw err; // still running: keep the key, the message says to wait
    if (code === "IDEMPOTENCY_KEY_REUSED") {
      write(scope, null);
      options.onAlreadySaved?.();
      throw new DisplayError(i18n.t("errors.IDEMPOTENCY_KEY_REUSED"), { cause: err });
    }
    if (isOutcomeUnknown(err)) {
      throw new DisplayError(i18n.t("operation.unknownOutcome"), { cause: err }); // key kept for the retry
    }
    write(scope, null); // a definite refusal: nothing was saved
    throw err;
  }
}

/** Sends the key header for a create request. */
export const idempotencyHeaders = (key?: string) => (key ? { headers: { "Idempotency-Key": key } } : undefined);

// ── deletions ────────────────────────────────────────────────────────────────

const DELETE_PREFIX = "pendingDelete:";
const deleteKey = (resource: string, id: string | number) => `${DELETE_PREFIX}${storageKey(`${resource}:${id}`).slice(PREFIX.length)}`;

/**
 * Runs one delete. When an earlier attempt to delete the same item ended without an answer (so it may
 * have succeeded), a "not found" answer to the retry means the item is gone: the result is
 * "alreadyDeleted" instead of an error. Any other failure — including 403, 409 and a 404 for an item
 * that was not part of an unanswered delete — is rethrown unchanged.
 */
export async function deleteWithRetry(resource: string, id: string | number, call: () => Promise<unknown>): Promise<"deleted" | "alreadyDeleted"> {
  const marker = deleteKey(resource, id);
  let wasPending = false;
  try {
    const raw = sessionStorage.getItem(marker);
    wasPending = raw != null && Date.now() - Number(raw) <= KEY_TTL_MS;
  } catch {
    /* no storage */
  }
  const clear = () => {
    try {
      sessionStorage.removeItem(marker);
    } catch {
      /* no storage */
    }
  };
  try {
    await call();
    clear();
    return "deleted";
  } catch (err) {
    if (isOutcomeUnknown(err)) {
      try {
        sessionStorage.setItem(marker, String(Date.now()));
      } catch {
        /* no storage */
      }
      throw err;
    }
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    const code = getApiErrorCode(err) ?? "";
    clear();
    if (wasPending && status === 404 && /_NOT_FOUND$/.test(code)) return "alreadyDeleted";
    throw err;
  }
}
