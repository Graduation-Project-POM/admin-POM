import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Typography, Alert, Chip, TextField, Paper, Divider, FormControlLabel, Checkbox } from '@mui/material';
import { FileText, Camera, Upload, X, Send } from 'lucide-react';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { Button } from '../../../components/ui/button/Button';
import { getApiErrorCode, getApiErrorMessage } from '../../../utils/apiError';
import {
  submitSolution,
  getBankSubmissionLimit,
  difficultyIdToLabel,
  type BackendProblem,
  type BankSubmissionLimit,
} from '../../../services/problemService';
import { problemsService } from '../../../services/problemsService';
import { resolveMediaUrl, checkImageFile, IMAGE_ACCEPT } from '../../../utils/media';
import { brand, neutral, statusTone } from '../../../theme';

interface SubmitSolutionModalProps {
  open: boolean;
  onClose: () => void;
  problem: BackendProblem | null;
  onSubmitted: (problemId: number) => void;
}

export const SubmitSolutionModal = ({ open, onClose, problem, onSubmitted }: SubmitSolutionModalProps) => {
  const { t } = useTranslation();
  const [solutionText, setSolutionText] = useState('');
  const [solutionImage, setSolutionImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  // Attempts the student has left on this problem (null while unknown).
  const [limitState, setLimit] = useState<BankSubmissionLimit | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // During a contest that uses this problem, Problem Bank work is paused.
  const restricted = problem?.bankRestricted === true;
  const problemId = problem?.id;
  const limit = !restricted && limitState?.problemId === problemId ? limitState : null;

  const loadLimit = (id: number) =>
    getBankSubmissionLimit(id)
      .then((l) => setLimit(l))
      // Informational only: the server still enforces the limit on submit.
      .catch(() => setLimit(null));

  useEffect(() => {
    if (open) {
      setSolutionText('');
      setSolutionImage(null);
      setError(null);
      setSaveAsDraft(false);
    }
  }, [open, problem]);

  useEffect(() => {
    if (!open || problemId == null || restricted) return;
    let ignore = false;
    getBankSubmissionLimit(problemId)
      .then((l) => { if (!ignore) setLimit(l); })
      .catch(() => { if (!ignore) setLimit(null); });
    return () => { ignore = true; };
  }, [open, problemId, restricted]);

  if (!problem) return null;

  const limitReached = limit != null && limit.remaining <= 0;

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const fileProblem = checkImageFile(file);
    if (fileProblem) {
      setError(fileProblem === 'size' ? t('student.groupDetails.imageTooLarge', 'The image must be 5 MB or smaller.') : t('student.groupDetails.imageTypeInvalid', 'Unsupported image type. Use PNG, JPG, GIF or WEBP.'));
      return;
    }
    setError(null);
    setUploading(true);
    try {
      // Upload to storage first; the submission only carries the returned URL.
      const url = await problemsService.uploadImage(file);
      setSolutionImage(url);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t('student.groupDetails.imageUploadFailed', 'Failed to upload image')));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!solutionText.trim() && !solutionImage) {
      setError(t('student.problems.submit.provideAtLeastOne'));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await submitSolution(problem.id, {
        solutionText: solutionText.trim() || undefined,
        photoFileKey: solutionImage || undefined,
        saveAsDraft: saveAsDraft || undefined,
      });
      onSubmitted(problem.id);
      onClose();
    } catch (err: unknown) {
      // Backend codes (BANK_SUBMISSION_LIMIT_REACHED with used/limit,
      // RESTRICTED_DURING_CONTEST, upload errors, ...) are translated here.
      setError(getApiErrorMessage(err, t('student.problems.submit.error')));
      if (getApiErrorCode(err) === 'BANK_SUBMISSION_LIMIT_REACHED') void loadLimit(problem.id);
    } finally {
      setSubmitting(false);
    }
  };

  const difficulty = difficultyIdToLabel(problem.difficulty);

  return (
    <ModalWrapper open={open} onClose={onClose} title={t('student.problems.submit.title')} maxWidth="md">
      <Box sx={{ mb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
          <Typography variant="h6" sx={{ fontWeight: 800, color: neutral[800] }}>
            {problem.title}
          </Typography>
          <Chip
            label={difficulty}
            size="small"
            sx={{
              fontWeight: 700,
              bgcolor: difficulty === 'Easy' ? statusTone.success.bg : difficulty === 'Medium' ? statusTone.warning.bg : statusTone.danger.bg,
              color: difficulty === 'Easy' ? statusTone.success.fg : difficulty === 'Medium' ? statusTone.warning.fg : statusTone.danger.fg,
            }}
          />
          <Chip label={problem.topic} size="small" sx={{ bgcolor: neutral[100], color: neutral[600], fontWeight: 600 }} />
        </Box>
        {problem.statement && (
          <Typography sx={{ color: neutral[600], lineHeight: 1.7, whiteSpace: 'pre-wrap', fontSize: '14px' }}>
            {problem.statement}
          </Typography>
        )}
      </Box>

      <Divider sx={{ mb: 3 }} />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {restricted ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('errors.RESTRICTED_DURING_CONTEST')}
        </Alert>
      ) : limitReached ? (
        !error && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t('integrationProblem.bank.limitReached', { limit: limit.limit })}
          </Alert>
        )
      ) : limit ? (
        <Chip
          label={t('integrationProblem.bank.attemptsLeft', { remaining: limit.remaining, limit: limit.limit })}
          size="small"
          sx={{ mb: 2, bgcolor: neutral[100], color: neutral[700], fontWeight: 600 }}
        />
      ) : null}

      {/* Text solution */}
      <Box sx={{ mb: 3 }}>
        <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', display: 'flex', alignItems: 'center', gap: 1 }}>
          <FileText size={16} color={brand[500]} />
          {t('student.problems.submit.textSolution')}
        </Typography>
        <Typography variant="body2" sx={{ color: neutral[400], mb: 1.5, fontSize: '13px' }}>
          {t('student.problems.submit.textSolutionHint')}
        </Typography>
        <TextField
          multiline
          rows={6}
          fullWidth
          placeholder={t('student.problems.submit.solutionPlaceholder')}
          value={solutionText}
          onChange={(e) => setSolutionText(e.target.value)}
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: '12px',
              '& fieldset': { borderColor: neutral[200] },
              '&.Mui-focused fieldset': { borderColor: brand[500], borderWidth: '1.5px' },
            },
          }}
        />
      </Box>

      <Box sx={{ mb: 3 }}>
        <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', display: 'flex', alignItems: 'center', gap: 1 }}>
          <Camera size={16} color={brand[500]} />
          {t('student.problems.submit.imageSolution')}
        </Typography>
        <Typography variant="body2" sx={{ color: neutral[400], mb: 1.5, fontSize: '13px' }}>
          {t('student.problems.submit.imageSolutionHint')}
        </Typography>

        <input type="file" ref={fileInputRef} accept={IMAGE_ACCEPT} onChange={handleImageUpload} style={{ display: 'none' }} />

        {solutionImage ? (
          <Box>
            <Paper elevation={0} sx={{ p: 2, bgcolor: neutral[50], borderRadius: '12px', border: `1px solid ${neutral[200]}`, textAlign: 'center' }}>
              <img src={resolveMediaUrl(solutionImage) ?? solutionImage} alt={t('student.problems.submit.imageAlt')} style={{ maxWidth: '100%', maxHeight: '250px', borderRadius: '8px' }} />
            </Paper>
            <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
              <Button variantType="outline" size="small" startIcon={<Upload size={14} />} onClick={() => fileInputRef.current?.click()} sx={{ flex: 1 }}>
                {t('student.problems.submit.replaceImage')}
              </Button>
              <Button variantType="danger" size="small" startIcon={<X size={14} />} onClick={() => setSolutionImage(null)} sx={{ flex: 1 }}>
                {t('student.problems.submit.remove')}
              </Button>
            </Box>
          </Box>
        ) : (
          <Paper
            elevation={0}
            sx={{
              p: 4,
              bgcolor: neutral[50],
              borderRadius: '12px',
              border: `2px dashed ${neutral[200]}`,
              textAlign: 'center',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              '&:hover': { borderColor: brand[500], bgcolor: '#fef2f2' },
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={32} color={neutral[400]} style={{ marginBottom: 8 }} />
            <Typography sx={{ fontWeight: 600, color: neutral[500], mb: 0.5 }}>
              {uploading ? t('student.groupDetails.uploadingImage', 'Uploading image...') : t('student.problems.submit.clickToUpload')}
            </Typography>
            <Typography variant="body2" sx={{ color: neutral[400], fontSize: '12px' }}>
              {t('student.problems.submit.uploadHint')}
            </Typography>
          </Paper>
        )}
      </Box>

      <FormControlLabel
        sx={{ mb: 2 }}
        control={
          <Checkbox
            checked={saveAsDraft}
            onChange={(e) => setSaveAsDraft(e.target.checked)}
            sx={{ color: neutral[400], '&.Mui-checked': { color: brand[500] } }}
          />
        }
        label={
          <Typography variant="body2" sx={{ color: neutral[600], fontSize: '13px' }}>
            {t('integrationProblem.bank.saveAsDraft')}
          </Typography>
        }
      />

      <Divider sx={{ mb: 3 }} />

      {/* Actions */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="body2" sx={{ color: neutral[400], fontSize: '13px' }}>
          {!solutionText.trim() && !solutionImage
            ? t('student.problems.submit.provideAtLeastOne')
            : t('student.problems.submit.readyToSubmit')}
        </Typography>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button variantType="outline" onClick={onClose} type="button">
            {t('student.problems.submit.cancel')}
          </Button>
          <Button
            variantType="default"
            startIcon={<Send size={16} />}
            onClick={handleSubmit}
            disabled={submitting || uploading || restricted || limitReached || (!solutionText.trim() && !solutionImage)}
          >
            {submitting || uploading ? t('common.loading') : t('student.problems.submit.submitButton')}
          </Button>
        </Box>
      </Box>
    </ModalWrapper>
  );
};

export default SubmitSolutionModal;
