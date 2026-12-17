import { useEffect, useState } from "react";
import { parseApiError } from "./apiError";

/**
 * Remembers a record (a problem, a group) that was created but whose second
 * step failed and that could not be removed either (the clean-up failed).
 * Use `useStranded` in a component; a plain `{ current: null }` works too.
 */
export type Stranded = { current: number | null };

interface Steps {
  /** Creates the record and returns its id. */
  create: () => Promise<number>;
  /** Overwrites an existing (stranded) record with the current form values. */
  update: (id: number) => Promise<void>;
  /** The second step, e.g. attach a problem to its contest or add a group's members. */
  attach: (id: number) => Promise<void>;
  /** Deletes the record. */
  remove: (id: number) => Promise<void>;
}

/** Gone (404) or not this user's (403): nothing left to reuse or clean up. */
const isGone = (err: unknown) => [403, 404].includes(parseApiError(err, "").status ?? 0);

/**
 * Two-request saves (create, then attach): e.g. adding a problem to a contest,
 * or creating a group with members. When the second step fails, the new record
 * is removed again so a retry from the still-open form does not leave a
 * duplicate behind. When that removal fails too, the record's id is kept in
 * `stranded` and the next attempt reuses it (updated with the form's current
 * values) instead of creating another one. Throws the error of the step that failed.
 */
export async function createThenAttach(stranded: Stranded, steps: Steps): Promise<number> {
  let id = stranded.current;
  if (id != null) {
    try {
      await steps.update(id);
    } catch (err) {
      // Removed in the meantime (or not ours): start over with a new record.
      if (!isGone(err)) throw err;
      stranded.current = id = null;
    }
  }
  if (id == null) id = await steps.create();

  try {
    await steps.attach(id);
  } catch (attachErr) {
    try {
      await steps.remove(id);
      stranded.current = null;
    } catch {
      stranded.current = id;
    }
    throw attachErr;
  }
  stranded.current = null;
  return id;
}

// One removal per record at a time (a close and an unmount can both ask for it).
const removing = new Set<string>();

/** Best-effort removal of a stranded record, e.g. when its form is closed. */
export function discardStranded(stranded: Stranded, remove: (id: number) => Promise<void>, key = ""): void {
  const id = stranded.current;
  const lock = `${key}:${id}`;
  if (id == null || removing.has(lock)) return;
  removing.add(lock);
  remove(id)
    .then(
      () => {
        if (stranded.current === id) stranded.current = null;
      },
      (err) => {
        if (isGone(err) && stranded.current === id) stranded.current = null;
        // otherwise still kept: the next attempt reuses it instead of creating a duplicate
      },
    )
    .finally(() => removing.delete(lock));
}

const STORAGE_PREFIX = "strandedRecord:";
const readId = (key: string): number | null => {
  try {
    const v = sessionStorage.getItem(STORAGE_PREFIX + key);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
};
const writeId = (key: string, id: number | null) => {
  try {
    if (id == null) sessionStorage.removeItem(STORAGE_PREFIX + key);
    else sessionStorage.setItem(STORAGE_PREFIX + key, String(id));
  } catch {
    /* storage unavailable: kept in memory only */
  }
};

/**
 * A `Stranded` holder for one form that survives a page refresh (kept in this tab's
 * session storage, per signed-in user). When the page loads with a stranded record
 * left from before, or when the user leaves the page, it is removed (best effort);
 * if that fails it is still reused by the next save, so no duplicate is created.
 */
export function useStranded(name: string, remove: (id: number) => Promise<void>): Stranded {
  // Created once per component; a plain object whose `current` is mirrored to storage.
  const [stranded] = useState<Stranded>(() => {
    let user = "";
    try {
      user = localStorage.getItem("userName") ?? "";
    } catch {
      /* no storage */
    }
    const key = `${name}:${user}`;
    let value = readId(key);
    return {
      get current() {
        return value;
      },
      set current(id: number | null) {
        value = id;
        writeId(key, id);
      },
    };
  });
  useEffect(() => {
    discardStranded(stranded, remove, name); // left over from before a refresh
    return () => discardStranded(stranded, remove, name); // the user leaves the page
  }, [stranded, name, remove]);
  return stranded;
}
