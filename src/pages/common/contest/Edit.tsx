import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Stack, MenuItem, Box, Alert } from "@mui/material";
import { notify } from "../../../components/common/notifications";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { FormField } from "../../../components/ui/Forms/FormField";
import { Button } from "../../../components/ui/button/Button";
import { groupService } from "../../../services/groupService";
import type { ContestData } from "../../../types";
import type { Group } from "../../../types/group";
import type { UpdateContestInput } from "../../../types/contest";
import { DIFFICULTY_FROM_LABEL } from "../../../types/problem";
import { isoToLocalInput, localInputToIso } from "../../../utils/datetime";

type FormValues = { title: string; difficulty: string; startDate: string; endDate: string; groupId: number | "" };
const FORM_FIELDS = ["title", "difficulty", "startDate", "endDate", "groupId"] as const;
// Backend UpdateContestDto names -> form fields.
const FIELD_ALIASES = { startAt: "startDate", endAt: "endDate" };

interface EditContestProps {
  open: boolean;
  onClose: () => void;
  contest: ContestData | null;
  /**
   * `changes` holds only the fields that really changed (UTC ISO times), so
   * an unchanged field is never re-sent. Empty when nothing changed.
   */
  onSave: (contest: ContestData, changes: UpdateContestInput) => void | Promise<unknown>;
  // Rejects (DisplayError) on failure; the form then stays open with its values.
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
  const { run, pending: submitting } = useAsyncAction();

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

  const values = useMemo<FormValues>(() => ({ ...formData, groupId }), [formData, groupId]);
  const rules = useMemo<ValidationRules<FormValues>>(
    () => ({
      title: (x) => (!x.trim() ? t("contest.validation.titleRequired") : undefined),
      startDate: (x) => (!x ? t("contest.validation.startRequired") : undefined),
      endDate: (x) => (!x ? t("contest.validation.endRequired") : undefined),
    }),
    [t],
  );
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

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
    validation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refill only when the form opens
  }, [open, contest]);

  useEffect(() => {
    if (!open || fixedGroupId != null) return;
    let ignore = false;
    groupService
      .getAll()
      .then((data) => { if (!ignore) setGroups(data); })
      .catch((err) => {
        if (ignore) return;
        setGroups([]);
        notify.apiError(err, t("contest.errors.loadGroupsFailed"));
      });
    return () => { ignore = true; };
  }, [open, fixedGroupId, t]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contest || submitting || dateError || !validation.validateAll()) return;
    // Unchanged times keep the stored value exactly (seconds included).
    const startIso =
      formData.startDate === initialStart ? contest.startDate : localInputToIso(formData.startDate);
    const endIso = endChanged ? localInputToIso(formData.endDate) : contest.endDate;
    if (!startIso || !endIso) return;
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

    // Nothing changed: nothing to send, just close.
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    const result = await run(
      async () => {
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
      },
      {
        errorFallback: t("contest.errors.updateFailed", "Failed to update contest"),
        fields: FORM_FIELDS,
        fieldAliases: FIELD_ALIASES,
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (result.ok) onClose(); // Failed: the form stays open with everything entered.
  };

  return (
    <ModalWrapper
      open={open}
      onClose={handleClose}
      title={t("contest.edit.title")}
      maxWidth="sm"
      busy={submitting}
    >
      <form onSubmit={handleSubmit} noValidate>
        {isRunning && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t("contest.edit.runningNotice")}
          </Alert>
        )}
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormField
            label={t("contest.fields.contestTitle")}
            name="title"
            value={formData.title}
            onChange={handleChange}
            onBlur={validation.handleBlur}
            required
            nativeRequired={false}
            error={!!errors.title}
            helperText={errors.title}
          />

          {fixedGroupId == null && (
            <FormField
              select
              label={t("contest.fields.group", "Group")}
              name="groupId"
              value={groupId === "" ? "" : String(groupId)}
              onChange={(e) => setGroupId(Number(e.target.value))}
              required
              nativeRequired={false}
              disabled={isRunning}
              error={!!errors.groupId}
              helperText={errors.groupId}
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
            nativeRequired={false}
            disabled={isRunning}
            error={!!errors.difficulty}
            helperText={errors.difficulty}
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
              onBlur={validation.handleBlur}
              required
              nativeRequired={false}
              disabled={isRunning}
              error={!!errors.startDate}
              helperText={errors.startDate}
            />
            <FormField
              label={t("contest.fields.endDateTime")}
              name="endDate"
              type="datetime-local"
              value={formData.endDate}
              onChange={handleChange}
              onBlur={validation.handleBlur}
              required
              nativeRequired={false}
              error={!!(errors.endDate ?? dateError)}
              helperText={errors.endDate ?? dateError ?? undefined}
            />
          </Box>
        </Stack>

        <Button sx={{ mt: 3 }} variantType="default" type="submit" loading={submitting} disabled={!!dateError}>
          {t("contest.edit.submitButton")}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default EditContest;
