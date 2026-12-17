import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Typography, Alert, Chip, TextField, Paper, Divider, FormControlLabel, Checkbox } from '@mui/material';
import { FileText, Camera, Upload, X, Send } from 'lucide-react';
import { ModalWrapper } from '../../../components/common/modal/ModalWrapper';
import { Button } from '../../../components/ui/button/Button';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { notify } from '../../../components/common/notifications';
import {
  submitSolution,
  difficultyIdToLabel,
  type BackendProblem,
} from '../../../services/problemService';
import { problemsService } from '../../../services/problemsService';
import { resolveMediaUrl, checkImageFile, IMAGE_ACCEPT } from '../../../utils/media';
import { brand, neutral, statusTone } from '../../../theme';
import { withIdempotency } from '../../../utils/idempotency';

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
  const { run: runSubmit, pending: submitting } = useAsyncAction();
  const { run: runUpload, pending: uploading } = useAsyncAction();
  // Client-side check shown under the solution field (no request made).
  const [error, setError] = useState<string | null>(null);
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // During a contest that uses this problem, Problem Bank work is paused.
  const restricted = problem?.bankRestricted === true;

  // Start empty each time the dialog opens (or switches to another problem). Keyed on
  // the id, not the object: the page reloads the problem in the background, and a new
  // object for the same problem must not wipe an answer that is being written or retried.
  const problemId = problem?.id;
  useEffect(() => {
    if (open) {
      setSolutionText('');
      setSolutionImage(null);
      setError(null);
      setSaveAsDraft(false);
    }
  }, [open, problemId]);

  if (!problem) return null;

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploading) return;
    const fileProblem = checkImageFile(file);
    if (fileProblem) {
      notify.error(fileProblem === 'size' ? t('student.groupDetails.imageTooLarge', 'The image must be 5 MB or smaller.') : t('student.groupDetails.imageTypeInvalid', 'Unsupported image type. Use PNG, JPG, GIF or WEBP.'));
      return;
    }
    // Upload to storage first; the submission only carries the returned URL.
    // On failure the current image (if any) and the text stay as they were.
    const result = await runUpload(() => problemsService.uploadImage(file), {
      errorFallback: t('student.groupDetails.imageUploadFailed', 'Failed to upload image'),
    });
    if (result.ok) {
      setSolutionImage(result.data);
      setError(null);
    }
  };

  const handleSubmit = async () => {
    if (submitting || uploading) return;
    if (!solutionText.trim() && !solutionImage) {
      setError(t('student.problems.submit.provideAtLeastOne'));
      return;
    }
    setError(null);
    const result = await runSubmit(
      // Retry-safe: an unanswered attempt is retried with the same key (one submission, not two).
      () =>
        withIdempotency(`bank-submit:${problem.id}`, (key) =>
          submitSolution(problem.id, {
            solutionText: solutionText.trim() || undefined,
            photoFileKey: solutionImage || undefined,
            saveAsDraft: saveAsDraft || undefined,
          }, key)),
      {
        errorFallback: t('student.problems.submit.error'),
        success: saveAsDraft
          ? t('student.problems.submit.draftSaved')
          : t('student.problems.submit.success'),
      },
    );
    // On failure the modal stays open with the text, image and draft choice kept.
    if (!result.ok) return;
    onSubmitted(problem.id);
    onClose();
  };

  const handleClose = () => {
    if (submitting || uploading) return;
    onClose();
  };

  const difficulty = difficultyIdToLabel(problem.difficulty);

  return (
    <ModalWrapper open={open} onClose={handleClose} title={t('student.problems.submit.title')} maxWidth="md" busy={submitting || uploading}>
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

      {restricted && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('errors.RESTRICTED_DURING_CONTEST')}
        </Alert>
      )}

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
          onChange={(e) => { setSolutionText(e.target.value); if (error) setError(null); }}
          error={!!error}
          helperText={error ?? undefined}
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
              <Button variantType="outline" size="small" startIcon={<Upload size={14} />} onClick={() => fileInputRef.current?.click()} disabled={uploading || submitting} sx={{ flex: 1 }}>
                {t('student.problems.submit.replaceImage')}
              </Button>
              <Button variantType="danger" size="small" startIcon={<X size={14} />} onClick={() => setSolutionImage(null)} disabled={uploading || submitting} sx={{ flex: 1 }}>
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
            onClick={() => { if (!uploading && !submitting) fileInputRef.current?.click(); }}
            aria-busy={uploading || undefined}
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
          <Button variantType="outline" onClick={handleClose} type="button" disabled={submitting || uploading}>
            {t('student.problems.submit.cancel')}
          </Button>
          <Button
            variantType="default"
            startIcon={<Send size={16} />}
            onClick={() => void handleSubmit()}
            loading={submitting}
            disabled={uploading || restricted || (!solutionText.trim() && !solutionImage)}
          >
            {t('student.problems.submit.submitButton')}
          </Button>
        </Box>
      </Box>
    </ModalWrapper>
  );
};

export default SubmitSolutionModal;
