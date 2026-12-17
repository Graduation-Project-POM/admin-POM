import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack, Alert, Box, Chip } from '@mui/material';
import { Lock, CopyPlus } from 'lucide-react';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { FormField } from '../../../components/ui/Forms/FormField';
import { ImageUploadField } from '../../../components/ui/Forms/ImageUploadField';
import { Button } from '../../../components/ui/button/Button';
import { getApiErrorMessage } from '../../../utils/apiError';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { useFormValidation } from '../../../hooks/useFormValidation';
import { PROBLEM_FIELD_ALIASES, PROBLEM_FORM_FIELDS, problemRules, type ProblemValidationValues } from './problemFormRules';
import { ProblemExamplesEditor } from './ProblemExamplesEditor';
import { DIFFICULTY_LABEL } from '../../../types/problem';
import type { ProblemExample } from '../../../types/problem';
import { problemsService } from '../../../services/problemsService';
import { createProblemVersion } from '../../../services/problemService';
import { neutral, statusTone } from '../../../theme';
import { withIdempotency } from '../../../utils/idempotency';

export interface ProblemEditValues {
  id: number | string;
  title: string;
  category: string;
  description: string;
  constraints: string;
  examples: ProblemExample[];
  difficulty: string;
  isPublished: boolean;
  imageUrl: string;
  points: number;   
}

type StatusChoice = '' | 'draft' | 'published';

export interface EditProblemSource {
  id?: number | string;
  title?: string;
  category?: string;
  topic?: string;
  description?: string;
  statement?: string | null;
  constraints?: string | null;
  examples?: ProblemExample[] | null;
  difficulty?: string;
  isPublished?: boolean;
  photoUrl?: string | null;
  imageUrl?: string;
  points?: number;
}

interface EditProblemProps {
  open: boolean;
  onClose: () => void;
  problem: EditProblemSource | null;
  /** Rejects (DisplayError) on failure; the form then stays open with its values. */
  onSave: (data: ProblemEditValues) => void | Promise<void>;
  requireStatus?: boolean;
  /** Called after a new version of a protected problem was created (the form then edits it). */
  onVersionCreated?: (newProblemId: number) => void;
}

type FieldConfig = {
  name: keyof ProblemEditValues;
  label: string;
  type: "text" | "select" | "textarea";
  required?: boolean;
  placeholder?: string;
  rows?: number;
  options?: { label: string; value: string }[];
};

const emptyForm: Omit<ProblemEditValues, 'isPublished'> = {
  id: 0,
  title: '',
  category: '',
  description: '',
  constraints: '',
  examples: [],
  difficulty: 'Easy',
  imageUrl: '',
  points: 100,
};

const EditProblem = ({
  open,
  onClose,
  problem,
  onSave,
  requireStatus = true,
  onVersionCreated,
}: EditProblemProps) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<Omit<ProblemEditValues, 'isPublished'>>(emptyForm);
  const [status, setStatus] = useState<StatusChoice>('');
  const { run, pending: submitting } = useAsyncAction();
  const versionAction = useAsyncAction();
  const versionBusy = versionAction.pending;
  // The full record could not be loaded: saving stays off and the form says why.
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumped on every open so the image field remounts and drops its own upload error.
  const [openCount, setOpenCount] = useState(0);
  // Pages only pass part of the problem, so the full record is loaded from the
  // server on open. Saving waits for it so blank fields can't overwrite real data.
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // A protected problem (used by a contest) is read-only; changes go into a new version.
  const [isProtected, setIsProtected] = useState(false);
  const [canModify, setCanModify] = useState(false);
  const [versionNumber, setVersionNumber] = useState(1);
  // Set once a new version was created: the form then loads and edits that problem.
  const [versionId, setVersionId] = useState<number | null>(null);

  // Checked as the user leaves each field, then live; the first invalid field
  // is focused (scrolled into view) on submit.
  const values = useMemo(() => ({ ...formData, status }), [formData, status]);
  const rules = useMemo(
    () => problemRules<Omit<ProblemEditValues, 'isPublished'> & ProblemValidationValues>(t, requireStatus),
    [t, requireStatus],
  );
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  // Refill from the problem every time the form opens, so changes that were
  // cancelled last time don't show up again when the same problem is reopened.
  useEffect(() => {
    if (open && problem) {
      setLoadError(null);
      setVersionId(null);
      setIsProtected(false);
      setVersionNumber(1);
      setOpenCount((n) => n + 1);
      setFormData({
        id: problem.id ?? 0,
        title: problem.title ?? '',
        category: problem.category ?? problem.topic ?? '',
        description: problem.description ?? problem.statement ?? '',
        constraints: problem.constraints ?? '',
        examples: Array.isArray(problem.examples) ? problem.examples : [],
        difficulty: problem.difficulty ?? 'Easy',
        imageUrl: problem.photoUrl ?? problem.imageUrl ?? '',
        points: problem.points ?? 100,
      });
      if (problem.isPublished === true) setStatus('published');
      else if (problem.isPublished === false) setStatus('draft');
      else setStatus('');
      validation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refill only when the form opens
  }, [open, problem]);

  const problemId = versionId ?? (problem?.id != null ? Number(problem.id) : NaN);
  useEffect(() => {
    if (!open || !Number.isFinite(problemId) || problemId <= 0) return;
    let ignore = false;
    setLoading(true);
    setLoadFailed(false);
    setLoadError(null);
    problemsService
      .getById(problemId)
      .then((detail) => {
        if (ignore) return;
        setFormData({
          id: detail.id,
          title: detail.title,
          category: detail.topic,
          description: detail.statement ?? '',
          constraints: detail.constraints ?? '',
          examples: Array.isArray(detail.examples) ? detail.examples : [],
          difficulty: DIFFICULTY_LABEL[detail.difficulty] ?? 'Easy',
          imageUrl: detail.photoUrl ?? '',
          points: detail.points,
        });
        setStatus(detail.isPublished ? 'published' : 'draft');
        setIsProtected(detail.isProtected);
        setCanModify(detail.canModify);
        setVersionNumber(detail.versionNumber);
      })
      .catch((err: unknown) => {
        if (ignore) return;
        setLoadFailed(true);
        setLoadError(getApiErrorMessage(err, t('problem.form.loadError', 'Failed to load the problem. Close the form and try again.')));
      })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [open, problemId, t]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleStatusChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setStatus(e.target.value as StatusChoice);
    validation.touch('status');
  };

  const handleClose = () => {
    if (submitting || versionBusy) return;
    onClose();
  };

  const handleCreateVersion = async () => {
    if (!Number.isFinite(problemId)) return;
    // Retry-safe: an unanswered attempt returns the version created the first time (no second version).
    const result = await versionAction.run(() => withIdempotency(`problem-version:${problemId}`, (key) => createProblemVersion(problemId, key)), {
      errorFallback: t('integrationProblem.protected.createVersionFailed'),
      success: (version) => t('integrationProblem.protected.versionCreated', { n: version.versionNumber }),
    });
    if (!result.ok) return;
    setVersionId(result.data.id);
    setOpenCount((n) => n + 1);
    onVersionCreated?.(result.data.id);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProtected || submitting || loading || loadFailed) return;
    if (!validation.validateAll()) return;
    const result = await run(
      async () => {
        await onSave({ ...formData, isPublished: status === 'published' });
      },
      {
        errorFallback: t('problem.form.saveError'),
        fields: PROBLEM_FORM_FIELDS,
        fieldAliases: PROBLEM_FIELD_ALIASES,
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (result.ok) onClose(); // Failed: the form stays open with everything entered.
  };

  const fields: FieldConfig[] = [
    { name: "title", label: t("problem.form.problemTitle"), type: "text", required: true },
    { name: "category", label: t("problem.form.category"), type: "text", required: true },
    { name: "description", label: t("problem.form.description"), type: "textarea", rows: 4, placeholder: t("problem.form.descriptionPlaceholder") },
    { name: "constraints", label: t("problem.form.constraints"), type: "textarea", rows: 3, placeholder: t("problem.form.constraintsPlaceholder") },
    {
      name: "difficulty",
      label: t("problem.form.difficulty"),
      type: "select",
      required: true,
      options: [
        { label: t("problem.difficulty.Easy"), value: "Easy" },
        { label: t("problem.difficulty.Medium"), value: "Medium" },
        { label: t("problem.difficulty.Hard"), value: "Hard" },
      ],
    },
  ];

  // Also while the full problem is loading: the loaded data would overwrite what was typed.
  const readOnly = isProtected || loading;

  return (
    <ModalWrapper
      open={open}
      onClose={handleClose}
      title={t("problem.form.editTitle")}
      maxWidth="sm"
      busy={submitting || versionBusy}
    >
      <form onSubmit={handleSubmit} noValidate>
        {/* The record behind the form could not be loaded: a state of the form, not an operation result. */}
        {loadError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {loadError}
          </Alert>
        )}
        {(isProtected || versionNumber > 1) && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
            {isProtected && (
              <Chip
                icon={<Lock size={12} />}
                label={t('integrationProblem.protected.badge')}
                size="small"
                sx={{ fontWeight: 600, bgcolor: statusTone.warning.bg, color: statusTone.warning.fg }}
              />
            )}
            {versionNumber > 1 && (
              <Chip
                label={t('integrationProblem.protected.version', { n: versionNumber })}
                size="small"
                sx={{ fontWeight: 600, bgcolor: neutral[100], color: neutral[700] }}
              />
            )}
          </Box>
        )}
        {isProtected && (
          <Alert
            severity="info"
            sx={{ mb: 2 }}
            action={
              canModify ? (
                <Button
                  type="button"
                  variantType="outline"
                  size="small"
                  startIcon={<CopyPlus size={14} />}
                  onClick={() => void handleCreateVersion()}
                  loading={versionBusy}
                  disabled={loading}
                >
                  {t('integrationProblem.protected.createVersion')}
                </Button>
              ) : undefined
            }
          >
            {t('integrationProblem.protected.editNotice')}
          </Alert>
        )}
        {/* A disabled fieldset also locks the native inputs and buttons inside. */}
        <Box
          component="fieldset"
          disabled={readOnly}
          sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}
        >
        <Stack spacing={3} sx={{ mt: 1 }}>
          {fields.map((field) => (
            <FormField
              key={field.name}
              type={field.type === "select" ? "select" : "text"}
              label={field.label}
              name={field.name}
              value={formData[field.name as keyof typeof formData] as string}
              onChange={handleChange}
              onBlur={validation.handleBlur}
              required={field.required}
              nativeRequired={false}
              error={!!errors[field.name as keyof typeof errors]}
              helperText={errors[field.name as keyof typeof errors]}
              placeholder={field.placeholder}
              options={field.options}
              multiline={field.type === "textarea"}
              rows={field.rows}
              disabled={readOnly}
            />
          ))}
          <ProblemExamplesEditor
            value={formData.examples}
            onChange={(examples) => setFormData((prev) => ({ ...prev, examples }))}
          />
          {requireStatus && (
            <FormField
              type="select"
              label={t("problem.form.statusLabel")}
              name="status"
              value={status}
              onChange={handleStatusChange}
              required
              nativeRequired={false}
              displayEmpty
              disabled={readOnly}
              error={!!errors.status}
              helperText={errors.status}
              options={[
                { label: t("problem.form.statusPlaceholder"), value: '' },
                { label: t("problem.form.statusDraft"), value: 'draft' },
                { label: t("problem.form.statusPublish"), value: 'published' },
              ]}
            />
          )}
          <FormField
            type="number"
            label={t("problem.form.points", "Points")}
            name="points"
            value={formData.points}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, points: Number(e.target.value) }))
            }
            onBlur={validation.handleBlur}
            required
            nativeRequired={false}
            disabled={readOnly}
            placeholder="100"
            error={!!errors.points}
            helperText={errors.points ?? t("problem.form.pointsHelp", "Between 1 and 1000")}
          />
          <ImageUploadField
            key={openCount}
            label={t("problem.form.image", "Problem image (optional)")}
            value={formData.imageUrl}
            onChange={(url) => setFormData((prev) => ({ ...prev, imageUrl: url }))}
            disabled={readOnly}
          />
        </Stack>
        </Box>
        {!readOnly && (
          <Button sx={{ mt: 3 }} variantType="default" type="submit" loading={submitting || loading} disabled={loadFailed}>
            {t("problem.form.saveChanges")}
          </Button>
        )}
      </form>
    </ModalWrapper>
  );
};

export default EditProblem;
