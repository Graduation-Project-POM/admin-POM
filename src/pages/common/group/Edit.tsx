import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack, Alert } from '@mui/material';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { useFormValidation, type ValidationRules } from '../../../hooks/useFormValidation';
import { notify } from '../../../components/common/notifications';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { FormField } from '../../../components/ui/Forms/FormField';
import { Button } from '../../../components/ui/button/Button';
import { MemberPicker } from '../../../components/ui/MemberPicker/MemberPicker';
import type { GroupData } from '../../../types';
import { studentService } from '../../../services/studentService';
import type { StudentOption } from '../../../services/studentService';
import { groupService } from '../../../services/groupService';
import { trainerService } from '../../../services/trainerService';
import type { TrainerOption } from '../../../services/trainerService';
import { useAuth } from '../../../services/AuthContext';
import { TrainerPicker } from './TrainerPicker';

interface EditGroupProps {
  open: boolean;
  onClose: () => void;
  group: GroupData | null;
  onSave: (group: GroupData & { studentIds: number[]; trainerId?: number }) => void | Promise<unknown>;
}

interface GroupFormValues {
  title: string;
  description: string;
  trainerId: number | '';
}
const FORM_FIELDS = ['title', 'description', 'trainerId'] as const;

const EditGroups = ({ open, onClose, group, onSave }: EditGroupProps) => {
  const { t } = useTranslation();
  const { role } = useAuth();
  const isAdmin = role === 'Admin';
  const [title, setTitle] = useState('');
  const [trainerId, setTrainerId] = useState<number | ''>('');
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [description, setDescription] = useState('');
  const [studentIds, setStudentIds] = useState<number[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const { run, pending: submitting } = useAsyncAction();
  // The current members must be known before saving: the save sends the full
  // member list, so saving without it would remove everyone from the group.
  const [membersState, setMembersState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const values = useMemo<GroupFormValues>(() => ({ title, description, trainerId }), [title, description, trainerId]);
  const rules = useMemo<ValidationRules<GroupFormValues>>(
    () => ({
      title: (x) => (!x.trim() ? t('group.validation.titleRequired') : undefined),
      description: (x) => (!x.trim() ? t('group.validation.descriptionRequired') : undefined),
      trainerId: (x) =>
        isAdmin && x === '' ? t('group.create.trainerRequired', 'Please choose a trainer for this group.') : undefined,
    }),
    [t, isAdmin],
  );
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  useEffect(() => {
    if (!open || !group) return;
    let ignore = false;
    setTitle(group.title);
    setDescription(group.description);
    setTrainerId(group.trainerId ? group.trainerId : '');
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
    setMembersState('loading');
    groupService
      .getStudents(Number(group.id))
      .then((m) => {
        if (ignore) return;
        setStudentIds(m.map((x) => x.studentId));
        setMembersState('ready');
      })
      .catch((err) => {
        if (ignore) return;
        setStudentIds([]);
        setMembersState('failed');
        notify.apiError(err, t('group.members.loadFailed', 'Failed to load members'));
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refill only when the form (re)opens
  }, [open, group, isAdmin]);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group || submitting || membersState !== 'ready' || !validation.validateAll()) return;
    const result = await run(
      () =>
        Promise.resolve(
          onSave({
            ...group,
            title,
            description,
            studentIds,
            trainerId: trainerId === '' ? undefined : trainerId,
          }),
        ),
      {
        errorFallback: t('group.errors.updateFailed', 'Failed to update group'),
        fields: FORM_FIELDS,
        fieldAliases: { name: 'title' },
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (result.ok) onClose(); // Only after the backend confirmed; on failure everything stays as entered.
  };

  return (
    <ModalWrapper open={open} onClose={handleClose} title={t('group.edit.title')} maxWidth="sm" busy={submitting}>
      <form onSubmit={handleSubmit} noValidate>
        {membersState === 'failed' && (
          // Saving is blocked: without the current members it would remove them all.
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t('group.edit.membersUnavailable')}
          </Alert>
        )}
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormField
            label={t('group.edit.groupTitle')}
            name="title"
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

          {isAdmin && (
            <TrainerPicker
              // Active trainers, plus the current one even if deactivated: the assignment
              // stays visible and can be kept while other details are edited.
              trainers={trainers.filter((tr) => tr.isActive || tr.id === group?.trainerId)}
              trainerId={trainerId}
              onChange={setTrainerId}
              onBlur={() => validation.touch('trainerId')}
              error={errors.trainerId}
            />
          )}

          <MemberPicker
            options={students}
            selectedIds={studentIds}
            onChange={setStudentIds}
          />
        </Stack>
        <Button
          sx={{ mt: 3 }}
          variantType="default"
          type="submit"
          loading={submitting || membersState === 'loading'}
          disabled={membersState === 'failed'}
        >
          {t('buttons.save')}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default EditGroups;
