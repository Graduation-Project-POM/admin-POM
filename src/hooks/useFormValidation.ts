import { useCallback, useMemo, useState } from "react";

export type Validator<V, K extends keyof V> = (value: V[K], values: V) => string | undefined | null | false;
export type ValidationRules<V> = { [K in keyof V]?: Validator<V, K> };
export type FieldErrors<V> = Partial<Record<keyof V, string>>;

/**
 * Real-time, client-side form validation plus server field errors, with no
 * extra requests.
 *
 *  - A field is checked once the user leaves it (blur), then on every change,
 *    so nobody is told off while typing for the first time.
 *  - After a submit attempt every field is checked live.
 *  - Rules get all values, so cross-field checks (confirm password) update
 *    when either field changes.
 *  - A server error stays on its field only while that field still holds the
 *    value that was rejected; editing the field clears it immediately.
 */
export function useFormValidation<V extends object>(values: V, rules: ValidationRules<V>) {
  const [touched, setTouched] = useState<Partial<Record<keyof V, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [server, setServer] = useState<{ errors: FieldErrors<V>; snapshot: Partial<V> }>({
    errors: {},
    snapshot: {},
  });

  const check = useCallback(
    (name: keyof V, all: V): string | undefined => {
      const rule = rules[name] as Validator<V, keyof V> | undefined;
      const result = rule ? rule(all[name], all) : undefined;
      return result ? result : undefined;
    },
    [rules],
  );

  const clientErrors = useMemo(() => {
    const out: FieldErrors<V> = {};
    for (const name of Object.keys(rules) as (keyof V)[]) {
      if (!submitted && !touched[name]) continue;
      const message = check(name, values);
      if (message) out[name] = message;
    }
    return out;
  }, [rules, submitted, touched, values, check]);

  const errors = useMemo(() => {
    const out: FieldErrors<V> = { ...clientErrors };
    for (const name of Object.keys(server.errors) as (keyof V)[]) {
      if (out[name]) continue;
      if (Object.is(values[name], server.snapshot[name])) out[name] = server.errors[name];
    }
    return out;
  }, [clientErrors, server, values]);

  /** Mark a field as visited (call from onBlur). */
  const touch = useCallback((name: keyof V) => {
    setTouched((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  }, []);

  /** onBlur handler for inputs whose `name` is the field key. */
  const handleBlur = useCallback(
    (e: { target: { name?: string } }) => {
      if (e.target.name) touch(e.target.name as keyof V);
    },
    [touch],
  );

  /**
   * Run every rule now (on submit). Returns true when the form is valid; when
   * not, moves focus to the first invalid field.
   */
  const validateAll = useCallback((): boolean => {
    setSubmitted(true);
    const invalid = (Object.keys(rules) as (keyof V)[]).filter((name) => check(name, values));
    if (invalid.length > 0) {
      const el = document.getElementById(`field-${String(invalid[0])}`);
      el?.focus();
      return false;
    }
    return true;
  }, [rules, check, values]);

  /** Show errors returned by the backend on their fields. */
  const setServerErrors = useCallback(
    (errs: Record<string, string>) => {
      const snapshot: Partial<V> = {};
      for (const key of Object.keys(errs)) snapshot[key as keyof V] = values[key as keyof V];
      setServer({ errors: errs as FieldErrors<V>, snapshot });
      const first = Object.keys(errs)[0];
      if (first) document.getElementById(`field-${first}`)?.focus();
    },
    [values],
  );

  /** Forget everything (when the form opens again or is reset). */
  const reset = useCallback(() => {
    setTouched({});
    setSubmitted(false);
    setServer({ errors: {}, snapshot: {} });
  }, []);

  return {
    errors,
    touch,
    handleBlur,
    validateAll,
    setServerErrors,
    reset,
    isValid: Object.keys(errors).length === 0,
  };
}
