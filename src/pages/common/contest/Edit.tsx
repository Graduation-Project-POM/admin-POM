import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Stack, MenuItem, Box, Alert } from "@mui/material";
import { getApiErrorMessage } from "../../../utils/apiError";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { FormField } from "../../../components/ui/Forms/FormField";
import { Button } from "../../../components/ui/button/Button";
import { groupService } from "../../../services/groupService";
import type { ContestData } from "../../../types";
import type { Group } from "../../../types/group";
import type { UpdateContestInput } from "../../../types/contest";
import { DIFFICULTY_FROM_LABEL } from "../../../types/problem";
import { isoToLocalInput, localInputToIso } from "../../../utils/datetime";

interface EditContestProps {
  open: boolean;
  onClose: () => void;
  contest: ContestData | null;
  /**
   * `changes` holds only the fields that really changed (UTC ISO times), so
   * an unchanged field is never re-sent. Empty when nothing changed.
   */
  onSave: (contest: ContestData, changes: UpdateContestInput) => void | Promise<unknown>;
  // When set (e.g. editing from a group's page) the group can't be changed here.
  fixedGroupId?: number;
}

const EditContest = ({ open, onClose, contest, onSave, fixedGroupId }: EditContestProps) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    title: "",
    difficulty: "Medium",
    startDate: "",
    endDate: "",
  });
  const [groupId, setGroupId] = useState<number | "">("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // While a contest is running only its title and a later end time may change
  // (backend: ContestService.UpdateContest); the other fields are locked.
  const isRunning = contest?.status === "Ongoing";
  const initialStart = isoToLocalInput(contest?.startDate);
  const initialEnd = isoToLocalInput(contest?.endDate);
  const endChanged = formData.endDate !== initialEnd;

  // Shown as soon as both dates are filled in, not after pressing save.
  const dateError =
    formData.startDate &&
    formData.endDate &&
    new Date(formData.endDate).getTime() <= new Date(formData.startDate).getTime()
      ? t("common.endBeforeStart", "End date must be after the start date.")
      : isRunning &&
          endChanged &&
          contest &&
          new Date(formData.endDate).getTime() < new Date(contest.endDate).getTime()
        ? t("contest.edit.runningEndEarlier")
        : null;

  // Refill from the contest every time the form opens, so changes that were
  // cancelled last time don't show up again when the same contest is reopened.
  // The API sends UTC; the inputs show local time.
  useEffect(() => {
    if (!open || !contest) return;
    setFormData({
      title: contest.title,
      difficulty: contest.difficulty,
      startDate: isoToLocalInput(contest.startDate),
      endDate: isoToLocalInput(contest.endDate),
    });
    setGroupId(contest.groupId ?? "");
    setError(null);
  }, [open, contest]);

  useEffect(() => {
    if (!open || fixedGroupId != null) return;
    let ignore = false;
    groupService
      .getAll()
      .then((data) => { if (!ignore) setGroups(data); })
      .catch(() => { if (!ignore) setGroups([]); });
    return () => { ignore = true; };
  }, [open, fixedGroupId]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contest || dateError) return;
    // Unchanged times keep the stored value exactly (seconds included).
    const startIso =
      formData.startDate === initialStart ? contest.startDate : localInputToIso(formData.startDate);
    const endIso = endChanged ? localInputToIso(formData.endDate) : contest.endDate;
    if (!startIso || !endIso) return;
    setError(null);
    setSubmitting(true);
    const nextGroupId = fixedGroupId ?? (groupId === "" ? undefined : groupId);

    const changes: UpdateContestInput = {};
    if (formData.title !== contest.title) changes.title = formData.title;
    if (endChanged) changes.endAt = endIso;
    if (!isRunning) {
      if (formData.difficulty !== contest.difficulty)
        changes.difficulty = DIFFICULTY_FROM_LABEL[formData.difficulty] ?? 2;
      if (startIso !== contest.startDate) changes.startAt = startIso;
      // A contest edited from its group's page stays in that group.
      if (fixedGroupId == null && nextGroupId != null && nextGroupId !== contest.groupId)
        changes.groupId = nextGroupId;
    }

    try {
      if (Object.keys(changes).length > 0) {
        await onSave(
          {
            ...contest,
            ...formData,
            startDate: startIso,
            endDate: endIso,
            groupId: nextGroupId,
          },
          changes,
        );
      }
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, t("contest.errors.updateFailed", "Failed to update contest")));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      title={t("contest.edit.title")}
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit}>
        {isRunning && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t("contest.edit.runningNotice")}
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormField
            label={t("contest.fields.contestTitle")}
            name="title"
            value={formData.title}
            onChange={handleChange}
            required
          />

          {fixedGroupId == null && (
            <FormField
              select
              label={t("contest.fields.group", "Group")}
              name="groupId"
              value={groupId === "" ? "" : String(groupId)}
              onChange={(e) => setGroupId(Number(e.target.value))}
              required
              disabled={isRunning}
            >
              {groups.length === 0 ? (
                <MenuItem disabled value="">
                  {t("contest.fields.noGroups", "No groups available")}
                </MenuItem>
              ) : (
                groups.map((g) => (
                  <MenuItem key={g.id} value={String(g.id)}>
                    {g.name}
                  </MenuItem>
                ))
              )}
            </FormField>
          )}

          <FormField
            select
            label={t("contest.fields.difficulty")}
            name="difficulty"
            value={formData.difficulty}
            onChange={handleChange}
            required
            disabled={isRunning}
          >
            <MenuItem value="Easy">{t("contest.difficulty.easy")}</MenuItem>
            <MenuItem value="Medium">{t("contest.difficulty.medium")}</MenuItem>
            <MenuItem value="Hard">{t("contest.difficulty.hard")}</MenuItem>
          </FormField>

          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
            <FormField
              label={t("contest.fields.startDateTime")}
              name="startDate"
              type="datetime-local"
              value={formData.startDate}
              onChange={handleChange}
              required
              disabled={isRunning}
            />
            <FormField
              label={t("contest.fields.endDateTime")}
              name="endDate"
              type="datetime-local"
              value={formData.endDate}
              onChange={handleChange}
              required
              error={!!dateError}
              helperText={dateError ?? undefined}
            />
          </Box>
        </Stack>

        <Button sx={{ mt: 3 }} variantType="default" type="submit" disabled={submitting || !!dateError}>
          {t("contest.edit.submitButton")}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default EditContest;
