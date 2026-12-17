import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack } from '@mui/material';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { FormField } from '../../../components/ui/Forms/FormField';
import { ImageUploadField } from '../../../components/ui/Forms/ImageUploadField';
import { Button } from '../../../components/ui/button/Button';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { useFormValidation } from '../../../hooks/useFormValidation';
import { PROBLEM_FIELD_ALIASES, PROBLEM_FORM_FIELDS, problemRules, type ProblemValidationValues } from './problemFormRules';
import { ProblemExamplesEditor } from './ProblemExamplesEditor';
import type { ProblemExample } from '../../../types/problem';

export interface ProblemFormValues {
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

interface CreateProblemProps {
  open: boolean;
  onClose: () => void;
  /** Rejects (DisplayError) on failure; the form then stays open with its values. */
  onSave: (data: ProblemFormValues) => void | Promise<void>;
  requireStatus?: boolean;
}

type FieldConfig = {
  name: keyof ProblemFormValues;
  label: string;
  type: "text" | "select" | "textarea";
  required?: boolean;
  placeholder?: string;
  rows?: number;
  options?: { label: string; value: string }[];
};

const baseInitialFormData: Omit<ProblemFormValues, 'isPublished'> = {
  title: '',
  category: '',
  description: '',
  constraints: '',
  examples: [],
  difficulty: 'Easy',
  imageUrl: '',
  points: 100,
};

const CreateProblem = ({
  open,
  onClose,
  onSave,
  requireStatus = true,
}: CreateProblemProps) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<Omit<ProblemFormValues, 'isPublished'>>(baseInitialFormData);
  const [status, setStatus] = useState<StatusChoice>(requireStatus ? '' : 'published');
  const { run, pending: submitting } = useAsyncAction();
  // Bumped on every close so the image field remounts and drops its own upload error.
  const [resetCount, setResetCount] = useState(0);

  // Checked as the user leaves each field, then live; the first invalid field
  // is focused (scrolled into view) on submit.
  const values = useMemo(() => ({ ...formData, status }), [formData, status]);
  const rules = useMemo(
    () => problemRules<Omit<ProblemFormValues, 'isPublished'> & ProblemValidationValues>(t, requireStatus),
    [t, requireStatus],
  );
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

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

  const resetForm = () => {
    setFormData(baseInitialFormData);
    setStatus(requireStatus ? '' : 'published');
    validation.reset();
    setResetCount((n) => n + 1);
  };

  const handleClose = () => {
    if (submitting) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !validation.validateAll()) return;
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
    if (!result.ok) return; // The form stays open with everything entered.
    resetForm();
    onClose();
  };

  const fields: FieldConfig[] = [
    { name: "title", label: t("problem.form.problemTitle"), type: "text", required: true, placeholder: t("problem.form.problemTitlePlaceholder") },
    { name: "category", label: t("problem.form.category"), type: "text", required: true, placeholder: t("problem.form.categoryPlaceholder") },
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

  return (
    <ModalWrapper
      open={open}
      onClose={handleClose}
      title={t("problem.form.createTitle")}
      maxWidth="sm"
      busy={submitting}
    >
      <form onSubmit={handleSubmit} noValidate>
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
            placeholder="100"
            error={!!errors.points}
            helperText={errors.points ?? t("problem.form.pointsHelp", "Between 1 and 1000")}
          />
          <ImageUploadField
            key={resetCount}
            label={t("problem.form.image", "Problem image (optional)")}
            value={formData.imageUrl}
            onChange={(url) => setFormData((prev) => ({ ...prev, imageUrl: url }))}
          />
        </Stack>
        <Button sx={{ mt: 3 }} variantType="default" type="submit" loading={submitting}>
          {t("problem.form.createSubmit")}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default CreateProblem;
