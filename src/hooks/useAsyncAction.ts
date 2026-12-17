import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { notify } from "../components/common/notifications";
import {
  isSilentError,
  mapFieldErrors,
  markReported,
  parseApiError,
  wasReported,
  type ParsedApiError,
} from "../utils/apiError";

export interface RunOptions<T> {
  /** Toast shown only after the operation succeeded. A function can word it from the result. */
  success?: string | ((result: T) => string | undefined);
  /** Message used when the failure carries nothing more specific. */
  errorFallback?: string;
  /**
   * Field errors from the backend are routed here (and not shown as a toast)
   * when they belong to one of `fields`. Use with `useFormValidation().setServerErrors`.
   */
  onFieldErrors?: (errors: Record<string, string>) => void;
  /** The form's field names, so backend field errors can be matched to inputs. */
  fields?: readonly string[];
  /** Backend field name -> form field name, e.g. { phoneNumber: "phone" }. */
  fieldAliases?: Record<string, string>;
  /** Do not toast the failure (the caller shows it some other way). */
  quiet?: boolean;
}

export type RunResult<T> = { ok: true; data: T } | { ok: false; error: ParsedApiError | null };

/**
 * Runs one user-triggered operation (save, delete, submit, upload ...) with the
 * app's standard behaviour:
 *  - `pending` is true while it runs; a second call while pending is ignored
 *    (no duplicate submissions, even from a double click or Enter + click),
 *  - success: optional success toast, then `{ ok: true }` — the caller closes
 *    its form or dialog only now,
 *  - failure: a translated error toast (once per failure, never a stack trace),
 *    backend field errors handed to the form, and `{ ok: false }` — the form
 *    stays open with everything the user entered.
 */
export function useAsyncAction() {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async <T>(operation: () => Promise<T>, options: RunOptions<T> = {}): Promise<RunResult<T>> => {
      if (inFlight.current) return { ok: false, error: null };
      inFlight.current = true;
      setPending(true);
      try {
        const data = await operation();
        const text = typeof options.success === "function" ? options.success(data) : options.success;
        if (text) notify.success(text);
        return { ok: true, data };
      } catch (err) {
        const fallback = options.errorFallback ?? t("common.actionFailed", "Action failed");
        const parsed = parseApiError(err, fallback);
        if (isSilentError(err) || wasReported(err)) return { ok: false, error: parsed };

        let toastMessage: string | null = parsed.message;
        if (options.onFieldErrors && options.fields) {
          const { matched, unmatched } = mapFieldErrors(parsed.fieldErrors, options.fields, options.fieldAliases);
          if (Object.keys(matched).length > 0) {
            options.onFieldErrors(matched);
            // The inputs now say what is wrong; the toast only points at them,
            // plus anything that could not be placed on a field.
            toastMessage = [t("errors.validationSummary"), ...unmatched].join("\n");
          }
        }
        markReported(err);
        if (!options.quiet && toastMessage) notify.error(toastMessage);
        return { ok: false, error: parsed };
      } finally {
        inFlight.current = false;
        if (mounted.current) setPending(false);
      }
    },
    [t],
  );

  return { run, pending };
}
