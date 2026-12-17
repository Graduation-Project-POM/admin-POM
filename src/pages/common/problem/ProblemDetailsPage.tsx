import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Divider,
  Avatar,
  Chip,
  TextField,
  Alert,
} from '@mui/material';
import { ArrowLeft, CheckCircle2, FileCode, Lock } from 'lucide-react';
import { Button } from '../../../components/ui/button/Button';
import { getApiErrorMessage } from '../../../utils/apiError';
import { notify } from '../../../components/common/notifications';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { useFormValidation, type ValidationRules } from '../../../hooks/useFormValidation';
import {
  getProblemById,
  getSubmissions,
  difficultyIdToLabel,
  type BackendProblem,
  type Submission,
} from '../../../services/problemService';
import { problemsService, type ProblemSubmission } from '../../../services/problemsService';
import { MediaImage } from '../../../components/common/MediaImage';
import { contestService } from '../../../services/contestService';
import { ContestStatus } from '../../../types/contest';
import { ProblemDiscussion } from '../../../components/discussion/ProblemDiscussion';
import { ProblemConstraintsExamples } from '../../../components/problem/ProblemConstraintsExamples';
import { brand, neutral, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';

const contestToSubmission = (s: ProblemSubmission): Submission => ({
  id: s.id,
  problemId: s.problemId,
  studentName: s.studentName,
  studentEmail: null,
  solutionText: s.solutionText,
  photoUrl: s.solutionPhotoUrl,
  grade: s.score,
  feedback: s.feedback,
  submittedAt: s.submittedAt,
  problemPoints: s.problemPoints,
});

const initials = (name: string) =>
  name.trim().split(/\s+/).map((n) => n[0]).join('').slice(0, 2).toUpperCase() || '?';

const FEEDBACK_MAX_LENGTH = 4000;

const SubmissionCard = ({
  submission,
  canGrade = false,
  gradingLocked = false,
  onGrade,
  onImageExpired,
}: {
  submission: Submission;
  canGrade?: boolean;
  /** Shows the grade but keeps it read-only (contest cancelled or not ended yet). */
  gradingLocked?: boolean;
  onGrade?: (submissionId: number, score: number, feedback: string) => Promise<void>;
  onImageExpired?: () => void;
}) => {
  const { t } = useTranslation();
  const maxPts = submission.problemPoints ?? 100;
  const [grade, setGrade] = useState<string>(submission.grade != null ? String(submission.grade) : '');
  const [feedback, setFeedback] = useState<string>(submission.feedback ?? '');
  const { run, pending: saving } = useAsyncAction();
  // Checked once the grade field is left, then live; an operation failure is a toast.
  const values = useMemo(() => ({ grade, feedback }), [grade, feedback]);
  const rules = useMemo<ValidationRules<{ grade: string; feedback: string }>>(
    () => ({
      grade: (x) => {
        const value = Number(x);
        return x === '' || Number.isNaN(value) || value < 0 || value > maxPts
          ? t('problem.details.gradeRange', { max: maxPts })
          : undefined;
      },
    }),
    [t, maxPts],
  );
  const validation = useFormValidation(values, rules);
  const gradeError = validation.errors.grade ?? validation.errors.feedback;
  const gradeFieldId = `grade-${submission.id}`;

  const handleSave = async () => {
    if (saving || !validation.validateAll()) return;
    await run(
      async () => {
        await onGrade?.(submission.id, Number(grade), feedback);
      },
      {
        errorFallback: t('problem.details.saveGradeError', 'Failed to save grade.'),
        fields: ['grade', 'feedback'],
        fieldAliases: { score: 'grade' },
        onFieldErrors: validation.setServerErrors,
      },
    );
  };

  return (
    <Paper elevation={0} sx={{ p: 3, borderRadius: '16px', border: `1px solid ${neutral[200]}` }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '300px 1fr' }, gap: 4 }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
            <Avatar sx={{ bgcolor: '#fef2f2', color: brand[500], fontWeight: 700 }}>
              {initials(submission.studentName)}
            </Avatar>
            <Box>
              <Typography sx={{ fontWeight: 700, color: neutral[800] }}>{submission.studentName}</Typography>
              {submission.studentEmail && (
                <Typography variant="body2" sx={{ color: neutral[500] }}>{submission.studentEmail}</Typography>
              )}
            </Box>
          </Box>
          <Divider sx={{ my: 2, borderStyle: 'dashed' }} />
          {canGrade ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="body2" sx={{ color: neutral[500], fontWeight: 600 }}>{t('problem.details.status', 'Status')}</Typography>
                <Chip
                  label={submission.grade != null ? t('problem.details.graded', 'Graded') : t('problem.details.pending', 'Pending')}
                  size="small"
                  sx={{
                    fontWeight: 700,
                    fontSize: '11px',
                    bgcolor: submission.grade != null ? statusTone.success.bg : statusTone.warning.bg,
                    color: submission.grade != null ? statusTone.success.fg : statusTone.warning.fg,
                  }}
                />
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="body2" sx={{ color: neutral[500], fontWeight: 600 }}>{t('problem.details.grade', 'Grade')}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <TextField
                    type="number"
                    size="small"
                    value={grade}
                    name="grade"
                    disabled={gradingLocked}
                    onChange={(e) => setGrade(e.target.value)}
                    onBlur={validation.handleBlur}
                    error={!!gradeError}
                    slotProps={{
                      htmlInput: {
                        id: gradeFieldId,
                        min: 0,
                        max: maxPts,
                        'aria-label': t('problem.details.grade', 'Grade'),
                        'aria-invalid': !!gradeError || undefined,
                        'aria-describedby': gradeError ? `${gradeFieldId}-error` : undefined,
                        style: { width: 60, textAlign: 'center', fontWeight: 700 },
                      },
                    }}
                  />
                  <Typography sx={{ fontWeight: 700, color: neutral[800] }}>/ {maxPts}</Typography>
                </Box>
              </Box>
              <TextField
                size="small"
                multiline
                minRows={2}
                placeholder={t('problem.details.feedbackPlaceholder', 'Feedback (optional)')}
                value={feedback}
                disabled={gradingLocked}
                onChange={(e) => setFeedback(e.target.value)}
                slotProps={{ htmlInput: { maxLength: FEEDBACK_MAX_LENGTH } }}
                helperText={
                  feedback.length > FEEDBACK_MAX_LENGTH - 200
                    ? t('integrationProblem.grading.feedbackLeft', { count: FEEDBACK_MAX_LENGTH - feedback.length })
                    : undefined
                }
              />
              {gradeError && (
                <Typography id={`${gradeFieldId}-error`} role="alert" variant="caption" sx={{ color: statusTone.danger.solid }}>
                  {gradeError}
                </Typography>
              )}
              <Button
                variantType="default"
                fullWidth
                startIcon={<CheckCircle2 size={16} />}
                sx={{ bgcolor: statusTone.success.fg, '&:hover': { bgcolor: statusTone.success.fg } }}
                onClick={() => void handleSave()}
                loading={saving}
                disabled={gradingLocked}
              >
                {t('problem.details.saveGrade', 'Save grade')}
              </Button>
              <Typography variant="caption" sx={{ color: neutral[400] }}>
                {t('problem.details.submittedAt', { date: new Date(submission.submittedAt).toLocaleString() })}
              </Typography>
            </Box>
          ) : (
            <Typography variant="caption" sx={{ color: neutral[400] }}>
              {t('problem.details.submittedAt', { date: new Date(submission.submittedAt).toLocaleString() })}
            </Typography>
          )}
        </Box>

        <Box sx={{ bgcolor: '#8b1d2325', p: 2, borderRadius: '12px', overflow: 'hidden' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, color: brand[500] }}>
            <Typography variant="caption" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>
              {t('problem.details.solution')}
            </Typography>
            <FileCode size={16} />
          </Box>
          {(submission.solutionText || !submission.photoUrl) && (
            <Typography
              component="pre"
              sx={{ color: brand[500], fontSize: '13px', lineHeight: 1.6, m: 0, overflowX: 'auto', whiteSpace: 'pre-wrap' }}
            >
              {submission.solutionText || t('problem.details.noSolution')}
            </Typography>
          )}
          {submission.photoUrl && (
            <Box sx={{ mt: submission.solutionText ? 2 : 0, textAlign: 'center' }}>
              <MediaImage
                src={submission.photoUrl}
                alt={t('problem.details.solution')}
                onExpired={onImageExpired}
                openFullSize
                sx={{ maxWidth: '100%', maxHeight: '480px', borderRadius: '8px', display: 'inline-block' }}
              />
            </Box>
          )}
        </Box>
      </Box>
    </Paper>
  );
};

interface ProblemDetailsPageProps {

  problemId?: number;
  onBack?: () => void;
  source?: 'bank' | 'contest';
  // Contest view: only this contest's submissions are listed and graded.
  contestId?: number | null;
}

export const ProblemDetailsPage = ({ problemId: problemIdProp, onBack, source = 'bank', contestId = null }: ProblemDetailsPageProps = {}) => {
  const { t } = useTranslation();
  const { problemId: routeProblemId } = useParams();
  const navigate = useNavigate();
  const problemId = problemIdProp != null ? String(problemIdProp) : routeProblemId;
  const [problem, setProblem] = useState<BackendProblem | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submissionsError, setSubmissionsError] = useState<string | null>(null);
  // Bumped by "Retry" after a failed load.
  const [reloadKey, setReloadKey] = useState(0);
  // Contest view: the contest's state decides whether grading is open.
  const [contestState, setContestState] = useState<{ id: number; status: number } | null>(null);
  const contestStatus =
    source === 'contest' && contestState != null && contestState.id === contestId ? contestState.status : null;

  const loadSubmissions = useCallback(async (id: number) => {
    if (source === 'contest') {
      const subs = await problemsService.getSubmissions(id, contestId);
      return subs.map(contestToSubmission);
    }
    return getSubmissions(id);
  }, [source, contestId]);

  useEffect(() => {
    if (source !== 'contest' || contestId == null) return;
    let ignore = false;
    contestService
      .getById(contestId)
      .then((c) => { if (!ignore) setContestState({ id: contestId, status: Number(c.status) }); })
      // Unknown state: grading stays available and the server's answer is shown.
      .catch(() => { if (!ignore) setContestState(null); });
    return () => { ignore = true; };
  }, [source, contestId]);

  // Image links expire after a few minutes; these fetch fresh ones without a full reload.
  const refreshProblem = () => {
    getProblemById(Number(problemId)).then(setProblem).catch(() => { /* placeholder stays */ });
  };
  const refreshingSubmissions = useRef(false);
  const refreshSubmissions = () => {
    // Several images can expire at once; one request refreshes them all.
    if (refreshingSubmissions.current) return;
    refreshingSubmissions.current = true;
    loadSubmissions(Number(problemId))
      .then(setSubmissions)
      .catch(() => { /* placeholders stay */ })
      .finally(() => { refreshingSubmissions.current = false; });
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      setSubmissionsError(null);
      try {
        const id = Number(problemId);
        const prob = await getProblemById(id);
        setProblem(prob);
        const isBankView = problemIdProp == null;
        if (!isBankView || (prob.canModify ?? false)) {
          try {
            setSubmissions(await loadSubmissions(id));
          } catch (err: unknown) {
            setSubmissions([]);
            setSubmissionsError(getApiErrorMessage(err, t('integrationProblem.grading.loadError')));
          }
        } else {
          setSubmissions([]);
        }
      } catch (err: unknown) {
        setError(getApiErrorMessage(err, t('problem.details.notFound')));
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [problemId, problemIdProp, loadSubmissions, t, reloadKey]);

  if (loading) {
    return (
      <LoadingState />
    );
  }
  if (error || !problem) {
    return (
      <Box sx={{ p: 4 }}>
        <ErrorState
          message={error || t('problem.details.notFound')}
          action={
            <Button variantType="ghost" type="button" onClick={() => setReloadKey((k) => k + 1)}>
              {t('common.retry')}
            </Button>
          }
        />
      </Box>
    );
  }

  const difficulty = difficultyIdToLabel(problem.difficulty);
  const canViewSubmissions = problemIdProp != null || (problem.canModify ?? false);
  // Grading opens when the contest has ended and never for a cancelled contest
  // (the backend enforces both; the status comes from the backend too).
  const contestCancelled = contestStatus === ContestStatus.Cancelled;
  const contestNotEnded = contestStatus === ContestStatus.Upcoming || contestStatus === ContestStatus.Running;
  const canGrade = source === 'contest';
  const gradingLocked = contestCancelled || contestNotEnded;

  const handleGrade = async (submissionId: number, score: number, feedback: string) => {
    await problemsService.gradeSubmission(submissionId, { score, feedback });
    notify.success(t('problem.notify.graded'));
    setSubmissions((prev) =>
      prev.map((s) => (s.id === submissionId ? { ...s, grade: score, feedback } : s)),
    );
  };

  return (
    <Box sx={{ pb: 8 }}>
      <Button
        variantType="outline"
        startIcon={<ArrowLeft size={18} />}
        onClick={() => (onBack ? onBack() : navigate(-1))}
        sx={{ mb: 3 }}
      >
        {t('problem.details.back')}
      </Button>

      <Paper elevation={0} sx={{ p: 4, borderRadius: '16px', border: `1px solid ${neutral[200]}`, mb: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3, flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: neutral[800], mb: 1 }}>
              {problem.title}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip label={problem.topic} size="small" sx={{ bgcolor: neutral[100], color: neutral[600], fontWeight: 600 }} />
              {problem.isProtected && (
                <Chip
                  icon={<Lock size={12} />}
                  label={t('integrationProblem.protected.badge')}
                  size="small"
                  sx={{ fontWeight: 600, bgcolor: statusTone.warning.bg, color: statusTone.warning.fg }}
                />
              )}
              {(problem.versionNumber ?? 1) > 1 && (
                <Chip
                  label={t('integrationProblem.protected.version', { n: problem.versionNumber })}
                  size="small"
                  sx={{ fontWeight: 600, bgcolor: neutral[100], color: neutral[700] }}
                />
              )}
              <Chip
                label={problem.isPublished ? t('problem.details.published') : t('problem.details.draft')}
                size="small"
                sx={{
                  fontWeight: 600,
                  bgcolor: problem.isPublished ? statusTone.success.bg : neutral[100],
                  color: problem.isPublished ? statusTone.success.fg : neutral[700],
                }}
              />
            </Box>
          </Box>
          <Chip
            label={difficulty}
            sx={{
              bgcolor: difficulty === 'Easy' ? statusTone.success.bg : difficulty === 'Medium' ? statusTone.warning.bg : statusTone.danger.bg,
              color: difficulty === 'Easy' ? statusTone.success.fg : difficulty === 'Medium' ? statusTone.warning.fg : statusTone.danger.fg,
              fontWeight: 700,
            }}
          />
        </Box>

        <Typography sx={{ color: neutral[600], lineHeight: 1.8, fontSize: '16px', mb: 2, whiteSpace: 'pre-wrap' }}>
          {problem.statement || t('problem.details.noStatement')}
        </Typography>

        <ProblemConstraintsExamples constraints={problem.constraints} examples={problem.examples} />

        {problem.photoUrl && (
          <Box sx={{ mt: 3, mb: 2, borderRadius: '12px', overflow: 'hidden', border: `1px solid ${neutral[200]}` }}>
            <MediaImage
              src={problem.photoUrl}
              alt={problem.title}
              onExpired={refreshProblem}
              sx={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </Box>
        )}
      </Paper>

      {canViewSubmissions && (
        <>
          <Typography variant="h5" sx={{ fontWeight: 800, color: neutral[800], mb: 3, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <FileCode size={24} color={brand[500]} />
            {t('problem.details.submissionsTitle', { count: submissions.length })}
          </Typography>

          {canGrade && gradingLocked && (
            <Alert severity="info" sx={{ mb: 3, borderRadius: '12px' }}>
              {contestCancelled ? t('integrationProblem.grading.cancelledNotice') : t('errors.CONTEST_NOT_ENDED')}
            </Alert>
          )}
          {submissionsError && (
            <Alert severity="error" sx={{ mb: 3, borderRadius: '12px' }}>
              {submissionsError}
            </Alert>
          )}

          {submissionsError ? null : submissions.length === 0 ? (
            <Paper
              elevation={0}
              sx={{ p: 6, borderRadius: '16px', border: `1px dashed ${neutral[200]}`, textAlign: 'center', color: neutral[500] }}
            >
              <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 0.5 }}>{t('problem.details.noSubmissions')}</Typography>
              <Typography variant="body2">{t('problem.details.noSubmissionsHint')}</Typography>
            </Paper>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {submissions.map((sub) => (
                <SubmissionCard
                  key={sub.id}
                  submission={sub}
                  canGrade={canGrade}
                  gradingLocked={gradingLocked}
                  onGrade={handleGrade}
                  onImageExpired={refreshSubmissions}
                />
              ))}
            </Box>
          )}
        </>
      )}

      <ProblemDiscussion problemId={problem.id} />
    </Box>
  );
};

export default ProblemDetailsPage;
