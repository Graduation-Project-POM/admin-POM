import { useCallback, useEffect, useState } from "react";
import { groupService } from "../services/groupService";
import { getApiErrorMessage } from "../utils/apiError";
import i18n from "../i18n";
import type { Group, CreateGroupInput, UpdateGroupInput } from "../types/group";

// includeArchived: also list archived groups (GET /Group?includeArchived=true).
export function useGroups(includeArchived = false) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setGroups(await groupService.getAll(includeArchived));
    } catch (err) {
      setError(getApiErrorMessage(err, i18n.t("group.errors.loadFailed", "Failed to load groups")));
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const create = useCallback(
    async (input: CreateGroupInput) => {
      await groupService.create(input);
      await reload();
    },
    [reload],
  );

  const update = useCallback(
    async (id: number, input: UpdateGroupInput) => {
      await groupService.update(id, input);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(async (id: number) => {
    await groupService.remove(id);
    setGroups((prev) => prev.filter((g) => g.id !== id));
  }, []);

  return { groups, loading, error, reload, create, update, remove };
}
