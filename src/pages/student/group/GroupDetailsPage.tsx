import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@mui/material';
import { groupService } from '../../../services/groupService';
import { contestService } from '../../../services/contestService';
import { problemsService } from '../../../services/problemsService';
import { getApiErrorMessage } from '../../../utils/apiError';
import { notify } from '../../../components/common/notifications';
import { useAsyncAction } from '../../../hooks/useAsyncAction';
import { resolveMediaUrl, checkImageFile, IMAGE_ACCEPT } from '../../../utils/media';
import { resolveContestStatus } from '../../../utils/contestStatus';
import { DIFFICULTY_LABEL } from '../../../types/problem';
import type { ProblemExample } from '../../../services/problemService';
import { ProblemConstraintsExamples } from '../../../components/problem/ProblemConstraintsExamples';
import {
  Box,
  Typography,
  Paper,
  Tabs,
  Tab,
  Avatar,
  Chip,
  Divider,
  LinearProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  IconButton,
  TextField,
} from '@mui/material';
import { ArrowLeft, Users, Award, BookOpen, Clock, CheckCircle2, Circle, Star, Send, X, FileText, Upload, Image as ImageIcon, Camera, Trophy } from 'lucide-react';
import { ContestCard } from '../../../components/ui/card/studentConstentCard';
import Leaderboard from '../../common/contest/Leaderboard';
import {
  StyledContainer,
  HeaderSection,
  TabContentWrapper,
  StudentCardStyled,
  SearchInput,
} from './groupDetailsStyle';
import type { ContestData, GroupData } from '../../../types';
import { Button } from '../../../components/ui/button/studentButton';
import { SharedTable } from '../../../components/ui/table/studentTable';
import { UserProfile } from '../../common/profile/UserProfilePage';
import { useNavigate } from 'react-router-dom';
import { brand, neutral, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';
import { withIdempotency } from '../../../utils/idempotency';

// Under a problem's title: the submission date, or "Not Submitted" in red when
// there's no submission (or no usable date), instead of "Invalid Date".
const SubmissionDateLine: React.FC<{ status: string; submittedAt: string }> = ({ status, submittedAt }) => {
  const { t } = useTranslation();
  const date = submittedAt ? new Date(submittedAt) : null;
  const submitted = status === 'submitted' && date != null && !isNaN(date.getTime());
  return submitted ? (
    <Typography variant="body2" sx={{ color: neutral[400], fontSize: '11px' }}>
      {t('student.groupDetails.submittedOn', { date: date!.toLocaleDateString() })}
    </Typography>
  ) : (
    <Typography variant="body2" sx={{ color: statusTone.danger.solid, fontSize: '11px', fontWeight: 600 }}>
      {t('student.groupDetails.statusNotSubmitted')}
    </Typography>
  );
};


function TabPanel(props: { children?: React.ReactNode; index: number; value: number }) {
  const { children, value, index, ...other } = props;
  return (
    <div role="tabpanel" hidden={value !== index} {...other}>
      {value === index && <Box sx={{ py: 3 }}>{children}</Box>}
    </div>
  );
}

interface GroupDetailsPageProps {
  group: GroupData;
  onBack: () => void;
  // Opens straight on this contest's problems (e.g. from /student/contests).
  initialContest?: ContestData;
  // Opened from /student/contests: Back returns there instead of to the group page.
  contestOnly?: boolean;
}

interface StudentContestProblem {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  status: string;
  submittedAt: string;
  textSolution: string;
  imageSolution: string;
  questionText: string;
  questionImage: string;
  constraints: string | null;
  examples: ProblemExample[] | null;
  grade: number;
  /** Graded solutions are final: the student can no longer edit them. */
  graded: boolean;
  maxGrade: number;
  feedback: string;
}

export const GroupDetailsPage: React.FC<GroupDetailsPageProps> = ({ group, onBack, initialContest, contestOnly = false }) => {
  const { t } = useTranslation();
  const [tabValue, setTabValue] = useState(0);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [contestSearchQuery, setContestSearchQuery] = useState('');
  const navigate = useNavigate();

  const [viewingProblems, setViewingProblems] = useState(initialContest != null);
  const [selectedContest, setSelectedContest] = useState<ContestData | null>(initialContest ?? null);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);

  const [contestProblems, setContestProblems] = useState<StudentContestProblem[]>([]);
  const [, setProblemsLoading] = useState(false);
  const [problemsError, setProblemsError] = useState<string | null>(null);

  const loadContestProblems = useCallback(async (contestId: string) => {
    setProblemsLoading(true);
    setProblemsError(null);
    setContestProblems([]);
    try {
      const data = await contestService.getMyProblems(Number(contestId));
      setContestProblems(
        data.map((p) => ({
          id: String(p.problemId),
          title: String(p.title ?? ''),
          category: String(p.topic ?? ''),
          difficulty: DIFFICULTY_LABEL[Number(p.difficulty)] ?? 'Medium',
          status: p.submitted ? 'submitted' : 'not_submitted',
          submittedAt: p.submittedAt ?? '',
          textSolution: p.solutionText ?? '',
          imageSolution: resolveMediaUrl(p.solutionPhotoUrl) ?? '',
          questionText: p.statement ?? '',
          questionImage: resolveMediaUrl(p.photoUrl) ?? '',
          constraints: p.constraints ?? null,
          examples: Array.isArray(p.examples) ? p.examples : null,
          grade: p.score ?? 0,
          graded: p.score != null,
          // The problem's own maximum in this contest.
          maxGrade: Number(p.points ?? 0) || 0,
          feedback: p.feedback ?? '',
        })),
      );
    } catch (err) {
      setProblemsError(getApiErrorMessage(err, t('student.groupDetails.loadProblemsFailed', 'Failed to load problems')));
    } finally {
      setProblemsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (initialContest) void Promise.resolve(initialContest.id).then(loadContestProblems);
  }, [initialContest, loadContestProblems]);

  const [contests, setContests] = useState<ContestData[]>([]);
  const [contestsLoading, setContestsLoading] = useState(true);
  const [contestsError, setContestsError] = useState<string | null>(null);

  const [members, setMembers] = useState<{ id: string; name: string; email: string; joinDate: string; solvedProblems: number }[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);
  // Bumped by "Retry" to load the group's members and contests again.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!group?.id) return;
    let cancelled = false;
    setMembersLoading(true);
    setMembersError(null);
    groupService
      .getStudents(Number(group.id))
      .then((data) => {
        if (cancelled) return;
        setMembers(
          data.map((x) => ({
            id: String(x.studentId),
            name: x.fullName,
            email: '',
            joinDate: x.joinDate,
            solvedProblems: x.problemSolved,
          })),
        );
      })
      .catch((err) => {
        if (!cancelled)
          setMembersError(getApiErrorMessage(err, t('student.groupDetails.loadStudentsFailed', 'Failed to load students')));
      })
      .finally(() => {
        if (!cancelled) setMembersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group?.id, t, reloadKey]);

  useEffect(() => {
    if (!group?.id) return;
    let cancelled = false;
    setContestsLoading(true);
    setContestsError(null);
    groupService
      .getContests(Number(group.id))
      .then((data) => {
        if (cancelled) return;
        const base = data.map<ContestData>((x) => {
          return {
            id: String(x.contestId),
            title: x.title,
            // The backend's status (Cancelled overrides the dates).
            status: resolveContestStatus(x.status, x.startAt, x.endAt),
            difficulty: 'Medium',
            participants: x.participantCount ?? 0,
            problemsCount: 0,
            startDate: x.startAt,
            endDate: x.endAt,
          };
        });
        setContests(base);
        // GET /Contest/{id} is staff-only, so a student derives the difficulty
        // from the problems they can see.
        base.forEach((c) => {
          contestService
            .getMyProblems(Number(c.id))
            .catch(() => [] as Record<string, any>[])
            .then((problems) => {
              if (cancelled) return;
              const difficulty = problems.length
                ? DIFFICULTY_LABEL[
                Math.round(
                  problems.reduce((sum, p) => sum + (Number(p.difficulty) || 2), 0) / problems.length,
                )
                ] ?? 'Medium'
                : 'Medium';
              setContests((prev) =>
                prev.map((p) =>
                  p.id === c.id
                    ? {
                      ...p,
                      problemsCount: problems.length,
                      difficulty,
                    }
                    : p,
                ),
              );
            });
        });
      })
      .catch((err) => {
        if (!cancelled)
          setContestsError(getApiErrorMessage(err, t('student.groupDetails.loadContestsFailed', 'Failed to load contests')));
      })
      .finally(() => {
        if (!cancelled) setContestsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group?.id, t, reloadKey]);

  const [courseProgress, setCourseProgress] = useState<number | null>(null);

  useEffect(() => {
    if (!group?.id) return;
    let cancelled = false;
    groupService
      .getProgress(Number(group.id))
      .then((value) => {
        if (!cancelled) setCourseProgress(value);
      })
      .catch(() => {
        if (!cancelled) setCourseProgress(0);
      });
    return () => {
      cancelled = true;
    };
  }, [group?.id]);

  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [selectedProblem, setSelectedProblem] = useState<StudentContestProblem | null>(null);
  const [solutionText, setSolutionText] = useState('');
  const [solutionImage, setSolutionImage] = useState<string | null>(null);
  const { run: runUpload, pending: uploadingImage } = useAsyncAction();
  const { run: runSubmit, pending: submittingSolution } = useAsyncAction();
  // Client-side check, shown under the solution field. Request failures are
  // shown as a toast above the dialog, which stays open with the answer kept.
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [questionProblem, setQuestionProblem] = useState<StudentContestProblem | null>(null);

  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [feedbackProblem, setFeedbackProblem] = useState<StudentContestProblem | null>(null);

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => setTabValue(newValue);

  const filteredStudents = members.filter(
    (student) =>
      student.name.toLowerCase().includes(studentSearchQuery.toLowerCase()) ||
      student.email.toLowerCase().includes(studentSearchQuery.toLowerCase())
  );

  const filteredContests = contests.filter((contest) =>
    contest.title.toLowerCase().includes(contestSearchQuery.toLowerCase())
  );

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploadingImage) return;
    const fileProblem = checkImageFile(file);
    if (fileProblem) {
      notify.error(fileProblem === 'size' ? t('student.groupDetails.imageTooLarge', 'The image must be 5 MB or smaller.') : t('student.groupDetails.imageTypeInvalid', 'Unsupported image type. Use PNG, JPG, GIF or WEBP.'));
      return;
    }
    const result = await runUpload(() => problemsService.uploadImage(file), {
      errorFallback: t('student.groupDetails.imageUploadFailed', 'Failed to upload image'),
    });
    if (result.ok) {
      setSolutionImage(result.data);
      setSubmitError(null);
    }
  };

  const handleSubmitSolution = async () => {
    if (!selectedProblem || !selectedContest) return;
    if (uploadingImage || submittingSolution) return;
    if (!solutionText.trim() && !solutionImage) {
      setSubmitError(t('student.groupDetails.solutionRequired', 'Provide a text solution or an image'));
      return;
    }
    setSubmitError(null);
    const contestId = selectedContest.id;
    const isUpdate = selectedProblem.status === 'submitted';
    const result = await runSubmit(
      // Retry-safe: an unanswered attempt is answered with its original result (it is not
      // re-submitted later, e.g. after the contest ended or the solution was graded).
      () =>
        withIdempotency(`contest-submit:${contestId}:${selectedProblem.id}`, (key) =>
          problemsService.submitSolution(Number(selectedProblem.id), {
            contestId: Number(contestId),
            solutionText: solutionText.trim() || undefined,
            photoFileKey: solutionImage || undefined,
          }, key)),
      {
        errorFallback: t('student.groupDetails.submitFailed', 'Failed to submit solution'),
        success: isUpdate
          ? t('student.groupDetails.notify.solutionUpdated')
          : t('student.groupDetails.notify.solutionSubmitted'),
      },
    );
    // On failure the dialog stays open with the text and image kept for a retry.
    if (!result.ok) return;
    setSubmitModalOpen(false);
    setSolutionText('');
    setSolutionImage(null);
    setSelectedProblem(null);
    // Refresh the list; it reports its own load failure, so the saved
    // submission is never shown as failed.
    void loadContestProblems(contestId);
  };

  const closeSubmitModal = () => {
    if (submittingSolution || uploadingImage) return;
    setSubmitModalOpen(false);
  };

  const openSubmitModal = (problem: StudentContestProblem) => {
    if (problem.graded) return;
    setSelectedProblem(problem);
    setSolutionText(problem.textSolution || '');
    setSolutionImage(problem.imageSolution || null);
    setSubmitError(null);
    setSubmitModalOpen(true);
  };

  // Grade as a percentage of the problem's maximum (its points in the contest).
  const gradePercent = (grade: number, max: number) => (max > 0 ? Math.round((grade / max) * 100) : grade);

  const getGradeColor = (grade: number) => {
    if (grade >= 90) return statusTone.success.solid;
    if (grade >= 70) return statusTone.warning.solid;
    return statusTone.danger.solid;
  };

  if (viewingProblems && selectedContest?.status === 'Ongoing') {
    return (
      <StyledContainer>
        <Button variantType="outline" startIcon={<ArrowLeft size={18} />} onClick={contestOnly ? onBack : () => setViewingProblems(false)} sx={{ mb: 3 }}>
          {contestOnly ? t('student.contests.backToContests') : t('student.groupDetails.backToGroup')}
        </Button>
        <Paper elevation={0} sx={{ p: 3, borderRadius: '16px', border: `1px solid ${neutral[200]}`, mb: 4, bgcolor: neutral[50] }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, color: neutral[800] }}>
                🏆 {selectedContest.title}
              </Typography>
              <Typography variant="body2" sx={{ color: neutral[500], mt: 0.5 }}>
                {t('student.groupDetails.ongoingInstructions')}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Button
                variantType="default"
                startIcon={<Trophy size={16} />}
                onClick={() => setIsLeaderboardOpen(true)}
              >
                {t('contest.view.viewLeaderboard')}
              </Button>
              <Chip
                label={t('student.groupDetails.statusOngoing')}
                sx={{
                  bgcolor: statusTone.success.bg,
                  color: statusTone.success.solid,
                  fontWeight: 700,
                  border: `1px solid ${statusTone.success.border}`,
                }}
              />
            </Box>
          </Box>
        </Paper>

        {problemsError && (
          <ErrorState
            message={problemsError}
            onClose={() => setProblemsError(null)}
            action={
              selectedContest ? (
                <Button variantType="ghost" onClick={() => void loadContestProblems(selectedContest.id)}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        )}

        <SharedTable
          data={contestProblems}
          columns={[
            {
              id: 'title',
              label: t('student.groupDetails.columns.problem'),
              render: (row) => (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  {row.status === 'submitted' ? (
                    <CheckCircle2 size={18} color={statusTone.success.solid} />
                  ) : (
                    <Circle size={18} color={neutral[300]} />
                  )}
                  <Box>
                    <Typography sx={{ fontWeight: 700, color: neutral[800], fontSize: '14px' }}>
                      {row.title}
                    </Typography>
                    <SubmissionDateLine status={row.status} submittedAt={row.submittedAt} />
                  </Box>
                </Box>
              )
            },
            { id: 'category', label: t('student.groupDetails.columns.category') },
            {
              id: 'difficulty',
              label: t('student.groupDetails.columns.difficulty'),
              render: (row) => (
                <Chip
                  label={row.difficulty}
                  size="small"
                  sx={{
                    fontWeight: 600,
                    fontSize: '11px',
                    bgcolor: row.difficulty === 'Easy' ? statusTone.success.bg : row.difficulty === 'Medium' ? statusTone.warning.bg : '#fef2f2',
                    color: row.difficulty === 'Easy' ? statusTone.success.solid : row.difficulty === 'Medium' ? statusTone.warning.solid : statusTone.danger.solid,
                  }}
                />
              )
            },
            {
              id: 'status',
              label: t('student.groupDetails.columns.status'),
              render: (row) => (
                <Chip
                  label={row.status === 'submitted' ? t('student.groupDetails.statusSubmitted') : t('student.groupDetails.statusNotSubmitted')}
                  size="small"
                  sx={{
                    fontWeight: 600,
                    fontSize: '11px',
                    bgcolor: row.status === 'submitted' ? statusTone.success.bg : '#fef2f2',
                    color: row.status === 'submitted' ? statusTone.success.solid : statusTone.danger.solid,
                  }}
                />
              )
            },
            {
              id: 'action',
              label: t('student.groupDetails.columns.action'),
              render: (row) => (
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button
                    variantType="outline"
                    size="small"
                    startIcon={<FileText size={14} />}
                    onClick={() => {
                      setQuestionProblem(row);
                      setQuestionModalOpen(true);
                    }}
                    sx={{ py: 0.5, px: 2, fontSize: '12px' }}
                  >
                    {t('student.groupDetails.viewQuestion')}
                  </Button>
                  {/* A graded solution is final, so there is nothing to edit (enforced by the backend too). */}
                  {!row.graded && (
                    <Button
                      variantType={row.status === 'submitted' ? 'outline' : 'default'}
                      size="small"
                      startIcon={row.status === 'submitted' ? <Send size={14} /> : <Send size={14} />}
                      onClick={() => openSubmitModal(row)}
                      sx={{ py: 0.5, px: 1.5, fontSize: '12px' }}
                    >
                      {row.status === 'submitted' ? t('student.groupDetails.edit') : t('student.groupDetails.submit')}
                    </Button>
                  )}
                </Box>
              )
            }
          ]}
          searchPlaceholder={t('student.groupDetails.searchProblems')}
        />

        {/* View Question Modal */}
        <Dialog
          open={questionModalOpen}
          onClose={() => setQuestionModalOpen(false)}
          maxWidth="md"
          fullWidth
          slotProps={{
            paper: {
              sx: { borderRadius: '20px', p: 1 },
            },
          }}
        >
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '20px', color: neutral[800] }}>
                {questionProblem?.title}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                <Chip label={questionProblem?.category} size="small" sx={{ bgcolor: neutral[100], fontWeight: 600 }} />
                <Chip
                  label={questionProblem?.difficulty}
                  size="small"
                  sx={{
                    fontWeight: 600,
                    bgcolor: questionProblem?.difficulty === 'Easy' ? statusTone.success.bg : questionProblem?.difficulty === 'Medium' ? statusTone.warning.bg : '#fef2f2',
                    color: questionProblem?.difficulty === 'Easy' ? statusTone.success.solid : questionProblem?.difficulty === 'Medium' ? statusTone.warning.solid : statusTone.danger.solid,
                  }}
                />
              </Box>
            </Box>
            <IconButton onClick={() => setQuestionModalOpen(false)} sx={{ color: neutral[400] }}>
              <X size={20} />
            </IconButton>
          </DialogTitle>
          <DialogContent>
            <Box sx={{ mb: 3 }}>
              <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('student.groupDetails.question')}
              </Typography>
              <Paper elevation={0} sx={{ p: 3, bgcolor: neutral[50], borderRadius: '12px', border: `1px solid ${neutral[200]}` }}>
                <Typography variant="body1" sx={{ color: neutral[700], lineHeight: 1.8, fontSize: '15px' }}>
                  {questionProblem?.questionText}
                </Typography>
              </Paper>
            </Box>

            {questionProblem?.questionImage && (
              <Box sx={{ mb: 3 }}>
                <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {t('student.groupDetails.diagram')}
                </Typography>
                <Paper elevation={0} sx={{ p: 2, bgcolor: neutral[0], borderRadius: '12px', border: `1px solid ${neutral[200]}`, textAlign: 'center' }}>
                  <img
                    src={questionProblem.questionImage}
                    alt={t('student.groupDetails.questionImageAlt')}
                    style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px' }}
                  />
                </Paper>
              </Box>
            )}

            <Box sx={{ mb: 3, '& > hr:first-of-type': { mt: 0 } }}>
              <ProblemConstraintsExamples constraints={questionProblem?.constraints} examples={questionProblem?.examples} />
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, mt: 3 }}>
              <Button variantType="outline" onClick={() => setQuestionModalOpen(false)}>
                {t('buttons.close')}
              </Button>
              <Button
                variantType="default"
                startIcon={<Send size={16} />}
                onClick={() => {
                  setQuestionModalOpen(false);
                  if (questionProblem) openSubmitModal(questionProblem);
                }}
              >
                {t('student.groupDetails.submitSolution')}
              </Button>
            </Box>
          </DialogContent>
        </Dialog>

        <Dialog
          open={submitModalOpen}
          onClose={closeSubmitModal}
          maxWidth="md"
          fullWidth
          slotProps={{
            paper: {
              sx: { borderRadius: '20px', p: 1 },
            },
          }}
        >
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '18px', color: neutral[800] }}>
                {t('student.groupDetails.submitSolution')}
              </Typography>
              <Typography variant="body2" sx={{ color: neutral[500] }}>
                {selectedProblem?.title}
              </Typography>
            </Box>
            <IconButton onClick={closeSubmitModal} disabled={submittingSolution || uploadingImage} aria-label={t('buttons.close')} sx={{ color: neutral[400] }}>
              <X size={20} />
            </IconButton>
          </DialogTitle>
          <DialogContent>
            <Box sx={{ mb: 3, p: 2, bgcolor: neutral[50], borderRadius: '12px', border: `1px solid ${neutral[200]}` }}>
              <Typography sx={{ fontWeight: 600, color: neutral[500], fontSize: '12px', mb: 1, textTransform: 'uppercase' }}>
                {t('student.groupDetails.question')}
              </Typography>
              <Typography variant="body2" sx={{ color: neutral[700], lineHeight: 1.6 }}>
                {selectedProblem?.questionText?.substring(0, 200)}...
              </Typography>
              {selectedProblem?.questionImage && (
                <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <ImageIcon size={14} color={brand[500]} />
                  <Typography variant="body2" sx={{ color: brand[500], fontWeight: 600, fontSize: '12px' }}>
                    {t('student.groupDetails.questionHasImage')}
                  </Typography>
                </Box>
              )}
            </Box>

            <Divider sx={{ mb: 3 }} />

            <Box sx={{ mb: 3 }}>
              <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', display: 'flex', alignItems: 'center', gap: 1 }}>
                <FileText size={16} color={brand[500]} />
                {t('student.groupDetails.textSolution')}
              </Typography>
              <Typography variant="body2" sx={{ color: neutral[400], mb: 1.5, fontSize: '13px' }}>
                {t('student.groupDetails.textSolutionHint')}
              </Typography>
              <TextField
                multiline
                rows={6}
                fullWidth
                placeholder={t('student.groupDetails.textSolutionPlaceholder')}
                value={solutionText}
                onChange={(e) => { setSolutionText(e.target.value); if (submitError) setSubmitError(null); }}
                error={!!submitError}
                helperText={submitError ?? undefined}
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
                {t('student.groupDetails.imageSolution')}
              </Typography>
              <Typography variant="body2" sx={{ color: neutral[400], mb: 1.5, fontSize: '13px' }}>
                {t('student.groupDetails.imageSolutionHint')}
              </Typography>

              <input
                type="file"
                ref={fileInputRef}
                accept={IMAGE_ACCEPT}
                onChange={handleImageUpload}
                style={{ display: 'none' }}
              />

              {solutionImage ? (
                <Box sx={{ position: 'relative' }}>
                  <Paper elevation={0} sx={{ p: 2, bgcolor: neutral[50], borderRadius: '12px', border: `1px solid ${neutral[200]}`, textAlign: 'center' }}>
                    <img
                      src={resolveMediaUrl(solutionImage) ?? solutionImage}
                      alt={t('student.groupDetails.solutionImageAlt')}
                      style={{ maxWidth: '100%', maxHeight: '250px', borderRadius: '8px' }}
                    />
                  </Paper>
                  <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
                    <Button
                      variantType="outline"
                      size="small"
                      startIcon={<Upload size={14} />}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      sx={{ flex: 1 }}
                    >
                      {uploadingImage ? t('student.groupDetails.uploadingImage', 'Uploading image...') : t('student.groupDetails.replaceImage')}
                    </Button>
                    <Button
                      variantType="danger"
                      size="small"
                      startIcon={<X size={14} />}
                      onClick={() => setSolutionImage(null)}
                      sx={{ flex: 1 }}
                    >
                      {t('student.groupDetails.remove')}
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
                    '&:hover': {
                      borderColor: brand[500],
                      bgcolor: '#fef2f2',
                    },
                  }}
                  onClick={() => { if (!uploadingImage) fileInputRef.current?.click(); }}
                >
                  <Upload size={32} color={neutral[400]} style={{ marginBottom: 8 }} />
                  <Typography sx={{ fontWeight: 600, color: neutral[500], mb: 0.5 }}>
                    {uploadingImage ? t('student.groupDetails.uploadingImage', 'Uploading image...') : t('student.groupDetails.clickToUpload')}
                  </Typography>
                  <Typography variant="body2" sx={{ color: neutral[400], fontSize: '12px' }}>
                    {t('student.groupDetails.uploadHint')}
                  </Typography>
                </Paper>
              )}
            </Box>

            <Divider sx={{ mb: 3 }} />

            {/* Submit Actions */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
              <Typography variant="body2" sx={{ color: neutral[400], fontSize: '13px' }}>
                {!solutionText && !solutionImage ? t('student.groupDetails.provideAtLeastOne') : t('student.groupDetails.readyToSubmit')}
              </Typography>
              <Box sx={{ display: 'flex', gap: 2 }}>
                <Button variantType="outline" onClick={closeSubmitModal} disabled={submittingSolution || uploadingImage}>
                  {t('buttons.cancel')}
                </Button>
                <Button
                  variantType="default"
                  startIcon={<Send size={16} />}
                  onClick={() => void handleSubmitSolution()}
                  loading={submittingSolution}
                  disabled={uploadingImage || (!solutionText.trim() && !solutionImage)}
                  sx={{ py: 0.5, px: 2, fontSize: '12px', backgroundColor: neutral[0], color: brand[500], '&:hover': { backgroundColor: neutral[0], color: brand[500] } }}
                >
                  {selectedProblem?.status === 'submitted' ? t('student.groupDetails.updateSolution') : t('student.groupDetails.submitSolution')}
                </Button>
              </Box>
            </Box>
          </DialogContent>
        </Dialog>

        <Leaderboard
          open={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          contestId={Number(selectedContest.id)}
          contestTitle={selectedContest.title}
        />
      </StyledContainer>
    );
  }

  // Ended and cancelled contests: read-only results (never a submit button).
  const selectedCancelled = selectedContest?.status === 'Cancelled';
  if (viewingProblems && (selectedContest?.status === 'Ended' || selectedCancelled)) {
    // Only graded problems count: an ungraded solution is not a grade of 0.
    const gradedProblems = contestProblems.filter((p) => p.graded);
    const totalGrade = gradedProblems.reduce((sum, p) => sum + (p.grade || 0), 0);
    const maxTotalGrade = gradedProblems.reduce((sum, p) => sum + (p.maxGrade || 0), 0);
    const averageGrade = maxTotalGrade > 0 ? Math.round((totalGrade / maxTotalGrade) * 100) : null;

    return (
      <StyledContainer>
        <Button variantType="outline" startIcon={<ArrowLeft size={18} />} onClick={contestOnly ? onBack : () => setViewingProblems(false)} sx={{ mb: 3 }}>
          {contestOnly ? t('student.contests.backToContests') : t('student.groupDetails.backToGroup')}
        </Button>
        <Paper elevation={0} sx={{ p: 3, borderRadius: '16px', border: `1px solid ${neutral[200]}`, mb: 4, bgcolor: neutral[50] }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, color: neutral[800] }}>
                📊 {t('student.groupDetails.resultsTitle', { title: selectedContest.title })}
              </Typography>
              <Typography variant="body2" sx={{ color: neutral[500], mt: 0.5 }}>
                {selectedCancelled ? t('contest.cancelled.studentNotice') : t('student.groupDetails.endedDescription')}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Button
                variantType="default"
                startIcon={<Trophy size={16} />}
                onClick={() => setIsLeaderboardOpen(true)}
              >
                {t('contest.view.viewLeaderboard')}
              </Button>
              <Box sx={{ textAlign: 'center', p: 2, bgcolor: neutral[0], borderRadius: '12px', border: `1px solid ${neutral[200]}` }}>
                <Typography sx={{ fontWeight: 800, color: averageGrade == null ? neutral[400] : getGradeColor(averageGrade), fontSize: '28px', lineHeight: 1 }}>
                  {averageGrade == null ? '—' : `${averageGrade}%`}
                </Typography>
                <Typography variant="body2" sx={{ color: neutral[400], fontWeight: 600, fontSize: '11px', textTransform: 'uppercase' }}>
                  {t('student.groupDetails.averageGrade')}
                </Typography>
              </Box>
            </Box>
          </Box>
        </Paper>

        {problemsError && (
          <ErrorState
            message={problemsError}
            onClose={() => setProblemsError(null)}
            action={
              selectedContest ? (
                <Button variantType="ghost" onClick={() => void loadContestProblems(selectedContest.id)}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        )}

        <SharedTable
          data={contestProblems}
          columns={[
            {
              id: 'title',
              label: t('student.groupDetails.columns.problem'),
              render: (row) => (
                <Box>
                  <Typography sx={{ fontWeight: 700, color: neutral[800], fontSize: '14px' }}>
                    {row.title}
                  </Typography>
                  <SubmissionDateLine status={row.status} submittedAt={row.submittedAt} />
                </Box>
              )
            },
            { id: 'category', label: t('student.groupDetails.columns.category') },
            {
              id: 'difficulty',
              label: t('student.groupDetails.columns.difficulty'),
              render: (row) => (
                <Chip
                  label={row.difficulty}
                  size="small"
                  sx={{
                    fontWeight: 600,
                    fontSize: '11px',
                    bgcolor: row.difficulty === 'Easy' ? statusTone.success.bg : row.difficulty === 'Medium' ? statusTone.warning.bg : '#fef2f2',
                    color: row.difficulty === 'Easy' ? statusTone.success.solid : row.difficulty === 'Medium' ? statusTone.warning.solid : statusTone.danger.solid,
                  }}
                />
              )
            },
            {
              id: 'grade',
              label: t('student.groupDetails.columns.grade'),
              render: (row) => !row.graded ? (
                <Typography variant="body2" sx={{ color: neutral[500], fontWeight: 600 }}>
                  {t('student.groupDetails.notGraded')}
                </Typography>
              ) : (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography sx={{ fontWeight: 800, color: getGradeColor(gradePercent(row.grade, row.maxGrade)), fontSize: '16px' }}>
                    {row.grade}
                  </Typography>
                  <Typography variant="body2" sx={{ color: neutral[400], fontSize: '12px' }}>
                    / {row.maxGrade}
                  </Typography>
                  {gradePercent(row.grade, row.maxGrade) >= 90 && <Star size={14} color={statusTone.success.solid} fill={statusTone.success.solid} />}
                </Box>
              )
            },
            {
              id: 'actions',
              label: t('student.groupDetails.columns.details'),
              render: (row) => (
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button
                    variantType="outline"
                    size="small"
                    startIcon={<FileText size={14} />}
                    onClick={() => {
                      setQuestionProblem(row);
                      setQuestionModalOpen(true);
                    }}
                    sx={{ py: 0.5, px: 1.5, fontSize: '11px' }}
                  >
                    {t('student.groupDetails.question')}
                  </Button>
                  <Button
                    variantType="default"
                    size="small"
                    startIcon={<Award size={14} />}
                    onClick={() => {
                      setFeedbackProblem(row);
                      setFeedbackModalOpen(true);
                    }}
                    sx={{ py: 0.5, px: 1.5, fontSize: '11px' }}
                  >
                    {t('student.groupDetails.feedback')}
                  </Button>
                </Box>
              )
            }
          ]}
          searchPlaceholder={t('student.groupDetails.searchProblems')}
        />

        {/* View Question Modal (for ended contest) */}
        <Dialog
          open={questionModalOpen}
          onClose={() => setQuestionModalOpen(false)}
          maxWidth="md"
          fullWidth
          slotProps={{
            paper: {
              sx: { borderRadius: '20px', p: 1 },
            },
          }}
        >
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '20px', color: neutral[800] }}>
                {questionProblem?.title}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                <Chip label={questionProblem?.category} size="small" sx={{ bgcolor: neutral[100], fontWeight: 600 }} />
                <Chip
                  label={questionProblem?.difficulty}
                  size="small"
                  sx={{
                    fontWeight: 600,
                    bgcolor: questionProblem?.difficulty === 'Easy' ? statusTone.success.bg : questionProblem?.difficulty === 'Medium' ? statusTone.warning.bg : '#fef2f2',
                    color: questionProblem?.difficulty === 'Easy' ? statusTone.success.solid : questionProblem?.difficulty === 'Medium' ? statusTone.warning.solid : statusTone.danger.solid,
                  }}
                />
              </Box>
            </Box>
            <IconButton onClick={() => setQuestionModalOpen(false)} sx={{ color: neutral[400] }}>
              <X size={20} />
            </IconButton>
          </DialogTitle>
          <DialogContent>
            <Box sx={{ mb: 3 }}>
              <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('student.groupDetails.question')}
              </Typography>
              <Paper elevation={0} sx={{ p: 3, bgcolor: neutral[50], borderRadius: '12px', border: `1px solid ${neutral[200]}` }}>
                <Typography variant="body1" sx={{ color: neutral[700], lineHeight: 1.8, fontSize: '15px' }}>
                  {questionProblem?.questionText}
                </Typography>
              </Paper>
            </Box>

            {questionProblem?.questionImage && (
              <Box sx={{ mb: 3 }}>
                <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {t('student.groupDetails.diagram')}
                </Typography>
                <Paper elevation={0} sx={{ p: 2, bgcolor: neutral[0], borderRadius: '12px', border: `1px solid ${neutral[200]}`, textAlign: 'center' }}>
                  <img
                    src={questionProblem.questionImage}
                    alt={t('student.groupDetails.questionImageAlt')}
                    style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px' }}
                  />
                </Paper>
              </Box>
            )}

            <Box sx={{ mb: 3, '& > hr:first-of-type': { mt: 0 } }}>
              <ProblemConstraintsExamples constraints={questionProblem?.constraints} examples={questionProblem?.examples} />
            </Box>

            <Box sx={{ mb: 3 }}>
              <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('student.groupDetails.yourSolution')}
              </Typography>
              <Paper elevation={0} sx={{ p: 3, bgcolor: statusTone.warning.bg, borderRadius: '12px', border: `1px solid ${statusTone.warning.border}` }}>
                <Typography variant="body1" sx={{ color: neutral[700], lineHeight: 1.8 }}>
                  {questionProblem?.textSolution}
                </Typography>
              </Paper>
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variantType="default" onClick={() => setQuestionModalOpen(false)}>
                {t('buttons.close')}
              </Button>
            </Box>
          </DialogContent>
        </Dialog>

        <Dialog
          open={feedbackModalOpen}
          onClose={() => setFeedbackModalOpen(false)}
          maxWidth="sm"
          fullWidth
          slotProps={{
            paper: {
              sx: { borderRadius: '20px', p: 1 },
            },
          }}
        >
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography sx={{ fontWeight: 800, fontSize: '18px', color: neutral[800] }}>
              {t('student.groupDetails.trainerFeedback')}
            </Typography>
            <IconButton onClick={() => setFeedbackModalOpen(false)} sx={{ color: neutral[400] }}>
              <X size={20} />
            </IconButton>
          </DialogTitle>
          <DialogContent>
            <Box sx={{ mb: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: neutral[800], mb: 1 }}>
                {feedbackProblem?.title}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
                <Chip label={feedbackProblem?.category} size="small" sx={{ bgcolor: neutral[100], fontWeight: 600 }} />
                <Chip
                  label={feedbackProblem?.difficulty}
                  size="small"
                  sx={{
                    fontWeight: 600,
                    bgcolor: feedbackProblem?.difficulty === 'Easy' ? statusTone.success.bg : feedbackProblem?.difficulty === 'Medium' ? statusTone.warning.bg : '#fef2f2',
                    color: feedbackProblem?.difficulty === 'Easy' ? statusTone.success.solid : feedbackProblem?.difficulty === 'Medium' ? statusTone.warning.solid : statusTone.danger.solid,
                  }}
                />
              </Box>
            </Box>

            <Box sx={{ p: 3, bgcolor: neutral[50], borderRadius: '12px', border: `1px solid ${neutral[200]}`, mb: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                <Typography sx={{ fontWeight: 700, color: neutral[500], fontSize: '12px', textTransform: 'uppercase' }}>
                  {t('student.groupDetails.yourGrade')}
                </Typography>
              </Box>
              {feedbackProblem?.graded ? (
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
                  <Typography sx={{ fontWeight: 800, color: getGradeColor(gradePercent(feedbackProblem.grade || 0, feedbackProblem.maxGrade || 0)), fontSize: '36px', lineHeight: 1 }}>
                    {feedbackProblem.grade}
                  </Typography>
                  <Typography sx={{ color: neutral[400], fontSize: '18px', fontWeight: 600 }}>
                    / {feedbackProblem.maxGrade}
                  </Typography>
                </Box>
              ) : (
                <Typography sx={{ fontWeight: 700, color: neutral[500], fontSize: '18px' }}>
                  {t('student.groupDetails.notGraded')}
                </Typography>
              )}
            </Box>

            <Box sx={{ mb: 3 }}>
              <Typography sx={{ fontWeight: 700, color: neutral[800], mb: 1, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('student.groupDetails.trainerComments')}
              </Typography>
              <Paper elevation={0} sx={{ p: 2.5, bgcolor: neutral[0], border: `1px solid ${neutral[200]}`, borderRadius: '12px' }}>
                <Typography variant="body1" sx={{ color: neutral[700], lineHeight: 1.8 }}>
                  {feedbackProblem?.feedback}
                </Typography>
              </Paper>
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variantType="default" onClick={() => setFeedbackModalOpen(false)}>
                {t('buttons.close')}
              </Button>
            </Box>
          </DialogContent>
        </Dialog>

        <Leaderboard
          open={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          contestId={Number(selectedContest.id)}
          contestTitle={selectedContest.title}
        />
      </StyledContainer>
    );
  }

  return (
    <StyledContainer>
      <Button variantType="outline" startIcon={<ArrowLeft size={18} />} onClick={onBack} sx={{ mb: 3 }}>
        {t('student.groupDetails.backToMyGroups')}
      </Button>

      <HeaderSection>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: neutral[800], mb: 1 }}>
              {group.title}
            </Typography>
            <Typography variant="body1" sx={{ color: neutral[500], mb: 2, maxWidth: '800px' }}>
              {group.description}
            </Typography>
            <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Users size={18} color={brand[500]} />
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('student.groupDetails.studentsCount', { count: group.studentsCount })}</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Award size={18} color={brand[500]} />
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('student.groupDetails.trainerLabel', { name: group.trainerName })}</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Clock size={18} color={brand[500]} />
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('student.groupDetails.since', { date: new Date(group.createdDate).toLocaleDateString() })}</Typography>
              </Box>
            </Box>
          </Box>
          {courseProgress !== null && (
            <Box sx={{ minWidth: 200 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                <Typography variant="body2" sx={{ color: neutral[500], fontWeight: 600, fontSize: '12px' }}>
                  {t('student.groupDetails.courseProgress')}
                </Typography>
                <Typography variant="body2" sx={{ color: brand[500], fontWeight: 800, fontSize: '12px' }}>
                  {courseProgress}%
                </Typography>
              </Box>
              <LinearProgress
                variant="determinate"
                value={courseProgress}
                sx={{
                  height: 8,
                  borderRadius: '999px',
                  bgcolor: statusTone.danger.bg,
                  '& .MuiLinearProgress-bar': {
                    bgcolor: brand[500],
                    borderRadius: '999px',
                  },
                }}
              />
            </Box>
          )}
        </Box>
      </HeaderSection>

      <Paper elevation={0} sx={{ borderRadius: '16px', overflow: 'hidden', border: `1px solid ${neutral[200]}`, bgcolor: neutral[0] }}>
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            px: 2,
            borderBottom: `1px solid ${neutral[200]}`,
            '& .MuiTab-root': {
              textTransform: 'none',
              fontWeight: 700,
              color: neutral[500],
              minHeight: 64,
              '&.Mui-selected': { color: brand[500] },
            },
            '& .MuiTabs-indicator': { backgroundColor: brand[500], height: 3, borderRadius: '999px' },
          }}
        >
          <Tab label={t('student.groupDetails.tabContests')} icon={<BookOpen size={16} />} iconPosition="start" />
          <Tab label={t('student.groupDetails.tabStudents')} icon={<Users size={16} />} iconPosition="start" />
          <Tab label={t('student.groupDetails.tabTrainer')} icon={<Award size={16} />} iconPosition="start" />
        </Tabs>

        <TabContentWrapper>
          <TabPanel value={tabValue} index={0}>
            <Box sx={{ mb: 3 }}>
              <SearchInput
                type="text"
                placeholder={t('student.groupDetails.searchContests')}
                value={contestSearchQuery}
                onChange={(e) => setContestSearchQuery(e.target.value)}
                style={{ marginBottom: 0, maxWidth: '400px' }}
              />
            </Box>

            {contestsLoading ? (
              <LoadingState />
            ) : contestsError ? (
              <Alert
                severity="error"
                sx={{ mt: 2 }}
                action={
                  <Button variantType="ghost" onClick={() => setReloadKey((k) => k + 1)}>
                    {t('common.retry')}
                  </Button>
                }
              >
                {contestsError}
              </Alert>
            ) : filteredContests.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <BookOpen size={48} color={neutral[300]} style={{ marginBottom: 16 }} />
                <Typography sx={{ color: neutral[400], fontWeight: 600 }}>{t('student.groupDetails.noContestsFound')}</Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 3 }}>
                {filteredContests.map((c) => (
                  <ContestCard
                    key={c.id}
                    contest={c}
                    onViewProblems={() => { setSelectedContest(c); setViewingProblems(true); void loadContestProblems(c.id); }}
                  />
                ))}
              </Box>
            )}
          </TabPanel>

          <TabPanel value={tabValue} index={1}>
            <SearchInput
              type="text"
              placeholder={t('student.groupDetails.searchStudents')}
              value={studentSearchQuery}
              onChange={(e) => setStudentSearchQuery(e.target.value)}
            />
            {membersLoading ? (
              <LoadingState />
            ) : membersError ? (
              <Alert
                severity="error"
                sx={{ mt: 2 }}
                action={
                  <Button variantType="ghost" onClick={() => setReloadKey((k) => k + 1)}>
                    {t('common.retry')}
                  </Button>
                }
              >
                {membersError}
              </Alert>
            ) : filteredStudents.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Users size={48} color={neutral[300]} style={{ marginBottom: 16 }} />
                <Typography sx={{ color: neutral[400], fontWeight: 600 }}>{t('student.groupDetails.noStudents', 'No students in this group')}</Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 3 }}>
                {filteredStudents.map((student) => (
                  <StudentCardStyled key={student.id}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                      <Avatar sx={{ bgcolor: '#fef2f2', color: brand[500], width: 48, height: 48, fontWeight: 700, fontSize: '16px' }}>
                        {student.name.split(' ').map(n => n[0]).join('')}
                      </Avatar>
                      <Box>
                        <Typography sx={{ fontWeight: 700, color: neutral[800], fontSize: '14px' }}>{student.name}</Typography>
                        <Typography variant="body2" sx={{ color: neutral[500], fontSize: '12px' }}>{student.email}</Typography>
                      </Box>
                    </Box>
                    <Divider sx={{ mb: 2, borderStyle: 'dashed' }} />
                    <Box sx={{ flexGrow: 1 }}>
                      <Typography variant="body2" sx={{ color: neutral[500], display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                        {t('student.groupDetails.joined')} <span style={{ fontWeight: 600, color: neutral[800] }}>{new Date(student.joinDate).toLocaleDateString()}</span>
                      </Typography>
                      <Typography variant="body2" sx={{ color: neutral[500], display: 'flex', justifyContent: 'space-between', fontSize: '12px', mb: 2 }}>
                        {t('student.groupDetails.solved')} <span style={{ fontWeight: 700, color: brand[500] }}>{student.solvedProblems}</span>
                      </Typography>
                    </Box>
                    <Button
                      variantType="outline"
                      size="small"
                      fullWidth
                      onClick={() => navigate(`/profile/student/${student.id}`)}
                      sx={{
                        mt: 1,
                        borderColor: brand[500],
                        color: brand[500],
                        '&:hover': {
                          borderColor: brand[700],
                          backgroundColor: '#fef2f2',
                          color: brand[500]
                        }
                      }}
                    >
                      {t('student.groupDetails.viewProfile')}
                    </Button>
                  </StudentCardStyled>
                ))}
              </Box>
            )}
          </TabPanel>
              <TabPanel value={tabValue} index={2}>
            {!group.trainerId ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Award size={48} color={neutral[300]} style={{ marginBottom: 16 }} />
                <Typography sx={{ color: neutral[400], fontWeight: 600 }}>{t('student.groupDetails.noTrainer', 'No trainer assigned to this group')}</Typography>
              </Box>
            ) : (
              <UserProfile type="trainer" id={group.trainerId} />
            )}
          </TabPanel>
        </TabContentWrapper>
      </Paper>
    </StyledContainer>
  );
};

export default GroupDetailsPage;
