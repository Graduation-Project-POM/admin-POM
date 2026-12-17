import { useCallback, useEffect, useState } from "react";
import { contestService } from "../services/contestService";
import { getApiErrorMessage } from "../utils/apiError";
import i18n from "../i18n";
import type {
  Contest,
  CreateContestInput,
  UpdateContestInput,
} from "../types/contest";

export function useContests() {
  const [contests, setContests] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setContests(await contestService.getAll());
    } catch (err) {
      setError(getApiErrorMessage(err, i18n.t("contest.errors.loadFailed", "Failed to load contests")));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // create/update refresh the list afterwards; `reload` never throws, so a
  // rejection from them always means the change itself failed.
  const create = useCallback(
    async (input: CreateContestInput, idempotencyKey?: string) => {
      await contestService.create(input, idempotencyKey);
      await reload();
    },
    [reload],
  );

  const update = useCallback(
    async (id: number, input: UpdateContestInput) => {
      await contestService.update(id, input);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(async (id: number) => {
    await contestService.remove(id);
    setContests((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return { contests, loading, error, reload, create, update, remove };
}
