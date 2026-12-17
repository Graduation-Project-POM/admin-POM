import { useSyncExternalStore } from "react";
import i18n from "../../../i18n";
import {
  isSilentError,
  markReported,
  parseApiError,
  wasReported,
  type ParsedApiError,
} from "../../../utils/apiError";

/**
 * App-wide toast notifications. A tiny store outside React so any code (pages,
 * hooks, services) can raise one; `<NotificationHost />` renders them.
 *
 * Rules kept here so every screen behaves the same:
 *  - the same message is never stacked twice while it is still visible,
 *  - an error already reported for a given failure is not reported again,
 *  - failures that end the session (redirect to sign-in) show nothing.
 */

export type NotificationSeverity = "success" | "error" | "warning" | "info";

export interface Notification {
  id: number;
  severity: NotificationSeverity;
  message: string;
  title?: string;
  /** Milliseconds before it hides by itself; null keeps it until dismissed. */
  duration: number | null;
  /** Bumped when an identical notification is raised again, to restart its timer. */
  bump: number;
}

export interface NotifyOptions {
  title?: string;
  duration?: number | null;
}

const DEFAULT_DURATION: Record<NotificationSeverity, number> = {
  success: 4000,
  info: 5000,
  warning: 6000,
  error: 7000,
};
const MAX_VISIBLE = 4;

let items: Notification[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

function push(severity: NotificationSeverity, message: string, options: NotifyOptions = {}): number {
  const text = message.trim();
  if (!text) return 0;

  const existing = items.find((n) => n.severity === severity && n.message === text && n.title === options.title);
  if (existing) {
    items = items.map((n) => (n === existing ? { ...n, bump: n.bump + 1 } : n));
    emit();
    return existing.id;
  }

  // Long messages need longer to read.
  const base = DEFAULT_DURATION[severity];
  const duration =
    options.duration !== undefined ? options.duration : Math.min(base + Math.max(0, text.length - 80) * 40, 15000);

  const item: Notification = { id: nextId++, severity, message: text, title: options.title, duration, bump: 0 };
  items = [...items, item].slice(-MAX_VISIBLE);
  emit();
  return item.id;
}

export function dismissNotification(id: number) {
  const before = items.length;
  items = items.filter((n) => n.id !== id);
  if (items.length !== before) emit();
}

/** For tests. */
export function clearNotifications() {
  items = [];
  emit();
}

export function getNotifications(): readonly Notification[] {
  return items;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Reports a failure as an error toast — once. Returns the parsed error so the
 * caller can also use its field errors, or `null` when nothing was shown
 * (already reported, or a session-ending failure the app is handling).
 */
function reportError(err: unknown, fallback?: string, options?: NotifyOptions): ParsedApiError | null {
  const parsed = parseApiError(err, fallback ?? i18n.t("common.actionFailed", "Action failed"));
  if (isSilentError(err) || wasReported(err)) return null;
  markReported(err);
  push("error", parsed.message, options);
  return parsed;
}

export const notify = {
  success: (message: string, options?: NotifyOptions) => push("success", message, options),
  info: (message: string, options?: NotifyOptions) => push("info", message, options),
  warning: (message: string, options?: NotifyOptions) => push("warning", message, options),
  /** A plain error message (e.g. a client-side check). */
  error: (message: string, options?: NotifyOptions) => push("error", message, options),
  /** An error thrown by a request or handler: translated, deduplicated, never a stack trace. */
  apiError: reportError,
  dismiss: dismissNotification,
};

export function useNotifications(): readonly Notification[] {
  return useSyncExternalStore(subscribe, getNotifications, getNotifications);
}

/** The same `notify` object, for components that prefer a hook. */
export const useNotify = () => notify;
