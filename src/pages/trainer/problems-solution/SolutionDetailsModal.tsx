import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Typography,
  Chip,
  TextField,
} from '@mui/material';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { useFormValidation, type ValidationRules } from '../../../hooks/useFormValidation';
import { CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { Button } from '../../../components/ui/button/Button';
import { resolveMediaUrl } from '../../../utils/media';
import type { ProblemSubmission } from '../../../services/problemsService';
import { neutral, radius, statusTone } from '../../../theme';

const FEEDBACK_MAX_LENGTH = 4000;

interface SolutionDetailModalProps {
  open: boolean;
  onClose: () => void;
  submission: ProblemSubmission | null;
  problemTitle: string;
  /**
   * Rejects (DisplayError) on failure: the modal stays open with the score and
   * feedback kept, and the error is shown as a toast. On success the parent
   * closes the modal (and shows the success toast).
   */
  onSaveMark: (submissionId: number, score: number, feedback: string) => void | Promise<unknown>;
  saving?: boolean;
  /** True while the contest is still running: the solution can be read but not graded yet. */
  gradingLocked?: boolean;
  /** Replaces the default "not yet" notice, e.g. for a cancelled contest. */
  gradingLockedTitle?: string;
  gradingLockedMessage?: string;
}

export const SolutionDetailModal = ({
  open,
  onClose,
  submission,
  problemTitle,
  onSaveMark,
  saving = false,
  gradingLocked = false,
  gradingLockedTitle,
  gradingLockedMessage,
}: SolutionDetailModalProps) => {
  const { t } = useTranslation();
  // Kept as text so "no score yet" ('') is distinct from a real score of 0.
  const [score, setScore] = useState<string>('');
  const [feedback, setFeedback] = useState<string>('');
  const { run, pending } = useAsyncAction();
  const busy = saving || pending;

  const maxPoints = submission?.problemPoints ?? 0;
  const values = useMemo(() => ({ score, feedback }), [score, feedback]);
  const rules = useMemo<ValidationRules<{ score: string; feedback: string }>>(
    () => ({
      // A score is required to grade — in particular, feedback can't be saved without one.
      score: (x, all) => {
        if (x.trim() === '')
          return all.feedback.trim()
            ? t('trainer.solutionDetail.scoreRequiredWithFeedback', 'Enter a score before saving feedback.')
            : t('trainer.solutionDetail.scoreRequired', 'Enter a score to grade this submission.');
        const value = Number(x);
        return !Number.isInteger(value) || value < 0 || value > maxPoints
          ? t('trainer.solutionDetail.scoreRange', { max: maxPoints })
          : undefined;
      },
    }),
    [t, maxPoints],
  );
  const validation = useFormValidation(values, rules);
  const scoreError = validation.errors.score ?? validation.errors.feedback;

  useEffect(() => {
    setScore(submission?.score != null ? String(submission.score) : '');
    setFeedback(submission?.feedback ?? '');
    validation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refill when another submission is opened
  }, [submission, open]);

  const handleSave = async () => {
    if (!submission || gradingLocked || busy) return;
    if (!validation.validateAll()) return;
    await run(
      async () => {
        await onSaveMark(submission.id, Number(score), feedback);
      },
      {
        errorFallback: t('trainer.solutionDetail.gradeFailed', 'Failed to save mark'),
        fields: ['score', 'feedback'],
        onFieldErrors: validation.setServerErrors,
      },
    );
  };

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  if (!submission) return null;

  const graded = submission.gradedAt != null || submission.score != null;
  const photoUrl = resolveMediaUrl(submission.solutionPhotoUrl ?? '');

  return (
    <ModalWrapper
      open={open}
      onClose={handleClose}
      title={`${submission.studentName} - ${problemTitle}`}
      maxWidth="sm"
      busy={busy}
    >
      <Box sx={{ mt: 1 }}>
        {gradingLocked && (
          // Soft "not yet" notice. Flex + gap (no left/right offsets) so it
          // mirrors correctly in RTL; wraps cleanly on narrow screens.
          <Box
            role="status"
            aria-live="polite"
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: { xs: 1.5, sm: 2 },
              p: { xs: 1.75, sm: 2 },
              mb: 3,
              bgcolor: statusTone.warning.bg,
              border: `1px solid ${statusTone.warning.border}`,
              borderRadius: `${radius.lg}px`,
            }}
          >
            <Box
              aria-hidden
              sx={{
                flexShrink: 0,
                display: 'grid',
                placeItems: 'center',
                width: { xs: 34, sm: 38 },
                height: { xs: 34, sm: 38 },
                borderRadius: '50%',
                bgcolor: neutral[0],
                border: `1px solid ${statusTone.warning.border}`,
                color: statusTone.warning.solid,
              }}
            >
              <Clock size={18} strokeWidth={2.25} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="p"
                sx={{ fontWeight: 700, fontSize: { xs: '14px', sm: '15px' }, color: statusTone.warning.fg, lineHeight: 1.4, mb: 0.5 }}
              >
                {gradingLockedTitle ?? t('trainer.solutionDetail.gradingLockedTitle', 'Grading Not Available Yet')}
              </Typography>
              <Typography sx={{ fontSize: { xs: '13px', sm: '14px' }, color: neutral[700], lineHeight: 1.6 }}>
                {gradingLockedMessage ??
                  t(
                    'trainer.solutionDetail.gradingLockedMessage',
                    'You can review this submission now, but grading will be available once the contest ends.',
                  )}
              </Typography>
            </Box>
          </Box>
        )}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography sx={{ fontSize: '14px', fontWeight: 700, color: neutral[800] }}>{t('trainer.solutionDetail.status')}</Typography>
            <Chip
              label={
                graded
                  ? t('trainer.studentProgress.graded', 'Graded')
                  : t('trainer.studentProgress.pending', 'Pending')
              }
              size="small"
              sx={{
                fontWeight: 700,
                fontSize: '11px',
                bgcolor: graded ? statusTone.success.bg : statusTone.warning.bg,
                color: graded ? statusTone.success.fg : statusTone.warning.fg,
              }}
            />
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Typography sx={{ fontSize: '14px', fontWeight: 700, color: neutral[800] }}>{t('trainer.solutionDetail.score')}</Typography>
            <input
              type="number"
              min={0}
              max={submission.problemPoints}
              value={score}
              placeholder="—"
              required
              disabled={gradingLocked}
              id="field-score"
              name="score"
              aria-label={t('trainer.solutionDetail.score')}
              aria-invalid={!!scoreError || undefined}
              aria-describedby={scoreError ? 'field-score-error' : undefined}
              onBlur={validation.handleBlur}
              onChange={(e) => {
                const raw = e.target.value;
                // Keep '' (no score); otherwise cap at the problem's points as before.
                setScore(raw === '' ? '' : String(Math.min(Number(raw), submission.problemPoints)));
              }}
              style={{
                width: '60px',
                padding: '6px 8px',
                borderRadius: '8px',
                border: `1.5px solid ${scoreError ? statusTone.danger.solid : neutral[200]}`,
                fontSize: '14px',
                fontWeight: 700,
                outline: 'none',
              }}
            />
            <Typography sx={{ fontSize: '13px', color: neutral[400], fontWeight: 600 }}>/ {submission.problemPoints}</Typography>
          </Box>
        </Box>
        {scoreError && (
          // Right under the score, as soon as it is known (not only after saving).
          <Typography
            id="field-score-error"
            role="alert"
            sx={{ fontSize: '13px', color: statusTone.danger.solid, mt: -2, mb: 2, textAlign: 'end' }}
          >
            {scoreError}
          </Typography>
        )}

        <Typography sx={{ fontSize: '14px', fontWeight: 700, color: neutral[800], mb: 1.5 }}>{t('trainer.solutionDetail.solution')}</Typography>

        {submission.solutionText ? (
          // dir="auto" + plaintext bidi: each line follows its own language, so an
          // English/maths solution isn't scrambled (e.g. ".Let x = 2") in the RTL UI.
          <Box dir="auto" sx={{
            p: 2.5,
            bgcolor: neutral[50],
            borderRadius: '12px',
            border: `1px solid ${neutral[200]}`,
            mb: 2,
            fontFamily: 'monospace',
            fontSize: '13px',
            whiteSpace: 'pre-wrap',
            unicodeBidi: 'plaintext',
            textAlign: 'start',
            lineHeight: 1.6,
            color: neutral[700],
          }}>
            {submission.solutionText}
          </Box>
        ) : !photoUrl ? (
          <Box sx={{ py: 4, textAlign: 'center', bgcolor: neutral[50], borderRadius: '12px', border: `1px dashed ${neutral[200]}`, mb: 2 }}>
            <AlertCircle size={32} color={neutral[400]} style={{ marginBottom: 8 }} />
            <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 0.5 }}>{t('trainer.solutionDetail.noSubmissionFound')}</Typography>
            <Typography variant="body2" sx={{ color: neutral[500] }}>{t('trainer.solutionDetail.noSubmissionHint')}</Typography>
          </Box>
        ) : null}

        {photoUrl && (
          <Box sx={{ p: 2, bgcolor: neutral[0], borderRadius: '12px', border: `1px solid ${neutral[200]}`, mb: 2, textAlign: 'center' }}>
            <img
              src={photoUrl}
              alt={t('trainer.solutionDetail.solution')}
              style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px' }}
            />
          </Box>
        )}

        <Typography sx={{ fontSize: '14px', fontWeight: 700, color: neutral[800], mb: 1 }}>
          {t('trainer.solutionDetail.feedback', 'Feedback')}
        </Typography>
        <TextField
          multiline
          rows={3}
          fullWidth
          value={feedback}
          disabled={gradingLocked}
          onChange={(e) => setFeedback(e.target.value)}
          // Same limit as the backend (GradeSubmissionDto.Feedback) and the bank grading page.
          slotProps={{ htmlInput: { maxLength: FEEDBACK_MAX_LENGTH } }}
          helperText={
            feedback.length > FEEDBACK_MAX_LENGTH - 200
              ? t('integrationProblem.grading.feedbackLeft', { count: FEEDBACK_MAX_LENGTH - feedback.length })
              : undefined
          }
          placeholder={t('trainer.solutionDetail.feedbackPlaceholder', 'Optional feedback for the student')}
          sx={{ mb: 3, '& .MuiOutlinedInput-root': { borderRadius: '12px' } }}
        />

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
          <Button
            variantType="default"
            startIcon={<CheckCircle2 size={18} />}
            onClick={() => void handleSave()}
            loading={busy}
            disabled={gradingLocked}
            sx={{ px: 3, bgcolor: statusTone.success.fg, '&:hover': { bgcolor: statusTone.success.fg } }}
          >
            {t('trainer.solutionDetail.markAsDone')}
          </Button>
          <Button variantType="outline" onClick={handleClose} disabled={busy}>
            {t('buttons.close')}
          </Button>
        </Box>
      </Box>
    </ModalWrapper>
  );
};
