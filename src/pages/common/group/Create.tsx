import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack, Box, Typography } from '@mui/material';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { useFormValidation, type ValidationRules } from '../../../hooks/useFormValidation';
import { notify } from '../../../components/common/notifications';
import { ShieldCheck } from 'lucide-react';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { FormField } from '../../../components/ui/Forms/FormField';
import { Button } from '../../../components/ui/button/Button';
import { MemberPicker } from '../../../components/ui/MemberPicker/MemberPicker';
import { studentService } from '../../../services/studentService';
import type { StudentOption } from '../../../services/studentService';
import { trainerService } from '../../../services/trainerService';
import type { TrainerOption } from '../../../services/trainerService';
import { useAuth } from '../../../services/AuthContext';
import { brand, statusTone } from '../../../theme';
import { TrainerPicker } from './TrainerPicker';

interface CreateGroupProps {
  open: boolean;
  onClose: () => void;
  onSave: (group: {
    title: string;
    description: string;
    trainerId: number;
    studentIds: number[];
  }) => void | Promise<unknown>;
}

const BRAND = brand[500];

interface GroupFormValues {
  title: string;
  description: string;
  trainerId: number | '';
}
const FORM_FIELDS = ['title', 'description', 'trainerId'] as const;

const CreateGroups = ({ open, onClose, onSave }: CreateGroupProps) => {
  const { t } = useTranslation();
  const { role } = useAuth();
  const isAdmin = role === 'Admin';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [trainerId, setTrainerId] = useState<number | ''>('');
  const [studentIds, setStudentIds] = useState<number[]>([]);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const { run, pending: submitting } = useAsyncAction();

  const values = useMemo<GroupFormValues>(() => ({ title, description, trainerId }), [title, description, trainerId]);
  const rules = useMemo<ValidationRules<GroupFormValues>>(
    () => ({
      title: (x) => (!x.trim() ? t('group.validation.titleRequired') : undefined),
      description: (x) => (!x.trim() ? t('group.validation.descriptionRequired') : undefined),
      // Admins choose the trainer; a trainer is assigned automatically.
      trainerId: (x) =>
        isAdmin && x === '' ? t('group.create.trainerRequired', 'Please choose a trainer for this group.') : undefined,
    }),
    [t, isAdmin],
  );
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setTrainerId('');
    setStudentIds([]);
    validation.reset();
    if (isAdmin) {
      trainerService.getAll().then(setTrainers).catch((err) => {
        setTrainers([]);
        notify.apiError(err, t('group.notify.loadTrainersFailed'));
      });
    }
    studentService.getAccepted().then(setStudents).catch((err) => {
      setStudents([]);
      notify.apiError(err, t('group.notify.loadStudentsFailed'));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the form (re)opens
  }, [open, isAdmin]);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !validation.validateAll()) return;
    const result = await run(
      () =>
        Promise.resolve(
          onSave({
            title,
            description,
            trainerId: trainerId === '' ? 0 : trainerId,
            studentIds,
          }),
        ),
      {
        errorFallback: t('group.errors.createFailed', 'Failed to create group'),
        fields: FORM_FIELDS,
        fieldAliases: { name: 'title' },
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (result.ok) onClose(); // Only after the backend confirmed; on failure everything stays as entered.
  };

  return (
    <ModalWrapper open={open} onClose={handleClose} title={t('group.create.title')} maxWidth="sm" busy={submitting}>
      <form onSubmit={handleSubmit} noValidate>
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormField
            label={t('group.create.groupTitle')}
            name="title"
            placeholder={t('group.create.groupTitlePlaceholder')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={validation.handleBlur}
            error={!!errors.title}
            helperText={errors.title}
            required
            nativeRequired={false}
          />
          <FormField
            label={t('form.labels.description')}
            name="description"
            placeholder={t('group.create.descriptionPlaceholder')}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={validation.handleBlur}
            error={!!errors.description}
            helperText={errors.description}
            multiline
            rows={3}
            required
            nativeRequired={false}
          />

          {isAdmin ? (
            <TrainerPicker
              // Only active trainers can be given a new group.
              trainers={trainers.filter((tr) => tr.isActive)}
              trainerId={trainerId}
              onChange={setTrainerId}
              onBlur={() => validation.touch('trainerId')}
              error={errors.trainerId}
            />
          ) : (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                p: 1.5,
                bgcolor: '#fef2f2',
                border: `1px solid ${statusTone.danger.border}`,
                borderRadius: '12px',
              }}
            >
              <ShieldCheck size={20} color={BRAND} />
              <Typography sx={{ fontSize: '13px', color: '#7f1d1d', fontWeight: 600 }}>
                {t(
                  'group.create.autoCoachNote',
                  "You'll be assigned as this group's coach.",
                )}
              </Typography>
            </Box>
          )}

          <MemberPicker
            options={students}
            selectedIds={studentIds}
            onChange={setStudentIds}
          />
        </Stack>

        <Button sx={{ mt: 3 }} variantType="default" type="submit" loading={submitting}>
          {t('group.list.createGroup')}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default CreateGroups;
