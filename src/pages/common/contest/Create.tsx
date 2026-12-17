import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Stack, MenuItem, Box } from "@mui/material";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { FormField } from "../../../components/ui/Forms/FormField";
import { Button } from "../../../components/ui/button/Button";
import { groupService } from "../../../services/groupService";
import { notify } from "../../../components/common/notifications";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import type { ContestData } from "../../../types";
import type { Group } from "../../../types/group";

interface CreateContestProps {
  open: boolean;
  onClose: () => void;
  /** Rejects (DisplayError) on failure; the form then stays open with its values. */
  onSave: (contest: ContestData & { groupId: number }) => void | Promise<unknown>;

  fixedGroupId?: number;
}

const EMPTY_FORM = {
  title: "",
  difficulty: "Medium",
  startDate: "",
  endDate: "",
};

type FormValues = typeof EMPTY_FORM & { groupId: number | "" };
const FORM_FIELDS = ["title", "difficulty", "startDate", "endDate", "groupId"] as const;
// Backend CreateContestDto names -> form fields.
const FIELD_ALIASES = { startAt: "startDate", endAt: "endDate" };

const CreateContest = ({ open, onClose, onSave, fixedGroupId }: CreateContestProps) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState(EMPTY_FORM);
  const { run, pending: submitting } = useAsyncAction();
  const [groupId, setGroupId] = useState<number | "">("");
  const [groups, setGroups] = useState<Group[]>([]);

  const values = useMemo<FormValues>(() => ({ ...formData, groupId }), [formData, groupId]);
  const rules = useMemo<ValidationRules<FormValues>>(
    () => ({
      title: (x) => (!x.trim() ? t("contest.validation.titleRequired") : undefined),
      groupId: (x) =>
        fixedGroupId == null && !x ? t("contest.fields.groupRequired", "Please choose a group.") : undefined,
      startDate: (x) => (!x ? t("contest.validation.startRequired") : undefined),
      endDate: (x, all) =>
        !x
          ? t("contest.validation.endRequired")
          : all.startDate && new Date(x).getTime() <= new Date(all.startDate).getTime()
            ? t("common.endBeforeStart", "End date must be after the start date.")
            : undefined,
    }),
    [t, fixedGroupId],
  );
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  // The modal stays mounted between opens, so start every open with a blank form
  // instead of showing the values of the contest that was just created.
  useEffect(() => {
    if (!open) return;
    setFormData(EMPTY_FORM);
    setGroupId("");
    validation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the form opens
  }, [open]);

  // Shown as soon as both dates are filled in, not after pressing save.
  const dateError =
    formData.startDate &&
    formData.endDate &&
    new Date(formData.endDate).getTime() <= new Date(formData.startDate).getTime()
      ? t("common.endBeforeStart", "End date must be after the start date.")
      : null;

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
    if (submitting || !validation.validateAll()) return;
    const finalGroupId = fixedGroupId ?? (groupId === "" ? 0 : groupId);
    const result = await run(
      async () => {
        await onSave({
          id: String(Math.floor(Math.random() * 10000)),
          title: formData.title,
          status: "Upcoming",
          difficulty: formData.difficulty,
          startDate: formData.startDate,
          endDate: formData.endDate,
          participants: 0,
          problemsCount: 0,
          groupId: finalGroupId,
        });
      },
      {
        errorFallback: t("contest.errors.createFailed", "Failed to create contest"),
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
      title={t("contest.create.title")}
      maxWidth="sm"
      busy={submitting}
    >
      <form onSubmit={handleSubmit} noValidate>
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormField
            label={t("contest.fields.contestTitle")}
            name="title"
            placeholder={t("contest.fields.contestTitlePlaceholder")}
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
              onChange={(e) => {
                setGroupId(Number(e.target.value));
                validation.touch("groupId");
              }}
              onBlur={validation.handleBlur}
              required
              nativeRequired={false}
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
          {t("contest.create.submitButton")}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default CreateContest;
