import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Typography,
  Paper,
  Tabs,
  Tab,
  Avatar,
  Chip,
  Divider,
} from '@mui/material';
import { groupService } from '../../../services/groupService';
import { ArrowLeft, Users, Award, BookOpen, Clock, Trophy, Eye } from 'lucide-react';
import { ContestCard } from '../../../components/ui/card/contestCard';
import {
  StyledContainer,
  HeaderSection,
  TabContentWrapper,
  StudentCardStyled,
  SearchInput,
} from './groupDetailsStyle';
import type { ContestData } from '../../../types/index';
import { Button } from '../../../components/ui/button/Button';
import { SharedTable } from '../../../components/ui/table/tables';
import CreateContest from '../contest/Create';
import EditContest from '../contest/Edit';
import ViewContest from '../contest/View';
import Leaderboard from '../contest/Leaderboard';
import { ConfirmationModal } from '../../../components/common/modal/ConfirmationModal';
import CreateProblem, { type ProblemFormValues } from '../problem/Create';
import EditProblem, { type ProblemEditValues } from '../problem/Edit';
import { ProblemDetailsPage } from '../problem/ProblemDetailsPage';
import ProblemDetailModal from '../problem/ProblemDetailModal';
import { contestService } from '../../../services/contestService';
import { problemsService } from '../../../services/problemsService';
import type { ProblemSubmission } from '../../../services/problemsService';
import { StudentProgressModal } from '../../trainer/problems-solution/StudentProgressModeal';
import { SolutionDetailModal } from '../../trainer/problems-solution/SolutionDetailsModal';
import { getApiErrorMessage, toDisplayError, DisplayError } from '../../../utils/apiError';
import { DIFFICULTY_LABEL, DIFFICULTY_FROM_LABEL, type ProblemExample } from '../../../types/problem';
import { resolveContestStatus, getContestStatusNumber } from '../../../utils/contestStatus';
import type { UpdateContestInput } from '../../../types/contest';
import { brand, neutral, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';

const toIso = (value: string): string => {
  const d = new Date(value);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

interface GroupData {
    id: string;
    title: string;
    description: string;
    studentsCount: number;
    trainerCount: number;
    trainerName: string;
    createdDate: string;
    // An archived group is read-only.
    isArchived?: boolean;
}

interface Student {
    id: string;
    name: string;
    email: string;
    joinDate: string;
    solvedProblems: number;
}

interface TrainerInfo {
    id: number;
    name: string;
    email: string;
    specialization: string;
}

interface GroupContestProblem {
    id: string;
    title: string;
    category: string;
    difficulty: string;
    studentsSolved: number;
    totalSubmissions: number;
    acceptanceRate: number;
    /** False when a trainer is viewing a problem someone else created (read-only). */
    canModify: boolean;
}

interface ProblemEditPrefill {
    id: string;
    title: string;
    description: string;
    constraints: string;
    examples: ProblemExample[];
    isPublished: boolean;
    imageUrl: string;
    category: string;
    difficulty: string;
    visibility: string;
    tags: string[];
    points: number;
}


const mockGroupDetails: GroupData = {
    id: '1',
    title: 'Advanced Algorithms',
    description: 'Focus on advanced algorithmic concepts and competitive programming',
    studentsCount: 24,
    trainerCount: 1,
    trainerName: 'Jane Smith',
    createdDate: '2026-01-15',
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
    group?: GroupData;
    onBack: () => void;
}

export const GroupDetailsPage: React.FC<GroupDetailsPageProps> = ({ group = mockGroupDetails, onBack }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [tabValue, setTabValue] = useState(0);
    const [studentSearchQuery, setStudentSearchQuery] = useState('');
    const [contestSearchQuery, setContestSearchQuery] = useState('');

    const [contests, setContests] = useState<ContestData[]>([]);
    const [students, setStudents] = useState<Student[]>([]);
    const [trainer, setTrainer] = useState<TrainerInfo | null>(null);
    const [tabsLoading, setTabsLoading] = useState(true);
    const [tabsError, setTabsError] = useState<string | null>(null);
    const [selectedContest, setSelectedContest] = useState<ContestData | null>(null);
    const selectedContestEnded = selectedContest?.status === 'Ended';
    // Problems can be edited but not removed while the contest is running.
    const selectedContestRunning = selectedContest?.status === 'Ongoing';
    // A cancelled contest is read-only: no problem changes and no grading.
    const selectedContestCancelled = selectedContest?.status === 'Cancelled';
    const isArchived = Boolean(group?.isArchived);
    
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [isViewOpen, setIsViewOpen] = useState(false);
    const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
    
    const [viewingProblems, setViewingProblems] = useState(false);
    const [contestProblems, setContestProblems] = useState<GroupContestProblem[]>([]);
    const [contestProblemIds, setContestProblemIds] = useState<number[]>([]);
    const [isCreateProblemOpen, setIsCreateProblemOpen] = useState(false);
    const [isEditProblemOpen, setIsEditProblemOpen] = useState(false);
    const [selectedProblem, setSelectedProblem] = useState<ProblemEditPrefill | null>(null);
    const [detailProblemId, setDetailProblemId] = useState<number | null>(null);
    // Problem whose full details (statement, constraints, examples, image) are shown in a modal.
    const [detailsModalProblemId, setDetailsModalProblemId] = useState<number | null>(null);

    // Mirror /admin/contests problem detail UX: clicking a problem opens the
    // submissions/progress modal, where a trainer can drill into a single
    // submission and grade it.
    const [selectedProblemForProgress, setSelectedProblemForProgress] = useState<GroupContestProblem | null>(null);
    const [isProgressModalOpen, setIsProgressModalOpen] = useState(false);
    const [isSolutionModalOpen, setIsSolutionModalOpen] = useState(false);
    const [currentSubmission, setCurrentSubmission] = useState<ProblemSubmission | null>(null);
    const [submissions, setSubmissions] = useState<ProblemSubmission[]>([]);
    const [submissionsLoading, setSubmissionsLoading] = useState(false);
    const [gradingSaving, setGradingSaving] = useState(false);

    const submissionStats = (subs: ProblemSubmission[]) => {
        const total = subs.length;
        const graded = subs.filter((s) => s.gradedAt != null || s.score != null).length;
        return {
            totalSubmissions: total,
            // "Solved" = submitted a solution, counted once per student.
            studentsSolved: new Set(subs.map((s) => s.studentId)).size,
            acceptanceRate: total > 0 ? Math.round((graded / total) * 100) : 0,
        };
    };

    const loadSubmissions = async (problemId: number): Promise<ProblemSubmission[]> => {
        setSubmissionsLoading(true);
        try {
            const subs = await problemsService.getSubmissions(
                problemId,
                selectedContest ? Number(selectedContest.id) : null,
            );
            setSubmissions(subs);
            return subs;
        } catch (err) {
            setSubmissions([]);
            setTabsError(getApiErrorMessage(err, t('group.details.loadSubmissionsFailed', 'Failed to load submissions')));
            return [];
        } finally {
            setSubmissionsLoading(false);
        }
    };

    const handleGradeSubmission = async (submissionId: number, score: number, feedback: string) => {
        setGradingSaving(true);
        try {
            await problemsService.gradeSubmission(submissionId, {
                score,
                feedback: feedback.trim() || undefined,
            });
            setIsSolutionModalOpen(false);
            if (selectedProblemForProgress) {
                const pid = selectedProblemForProgress.id;
                const subs = await loadSubmissions(Number(pid));
                const stats = submissionStats(subs);
                setContestProblems((prev) =>
                    prev.map((p) => (p.id === pid ? { ...p, ...stats } : p)),
                );
            }
        } catch (err) {
            throw toDisplayError(err, t('group.details.gradeFailed', 'Failed to save mark'));
        } finally {
            setGradingSaving(false);
        }
    };

    const [confirmConfig, setConfirmConfig] = useState<{
        open: boolean;
        title: string;
        message: string;
        onConfirm: () => void;
        confirmLabel?: string;
        cancelLabel?: string;
    }>({
        open: false,
        title: '',
        message: '',
        onConfirm: () => {},
    });

    
    const groupId = group?.id;
    const loadGroupData = useCallback(async () => {
        if (!groupId) return;
        setTabsLoading(true);
        setTabsError(null);
        try {
            const [s, c, g] = await Promise.all([
                groupService.getStudents(Number(groupId)),
                groupService.getContests(Number(groupId)),
                groupService.getById(Number(groupId)),
            ]);
            setTrainer(
                g.trainerName
                    ? {
                        id: g.trainerId,
                        name: g.trainerName,
                        email: g.trainerEmail ?? '',
                        specialization: g.trainerSpecialization ?? '',
                    }
                    : null,
            );
            setStudents(
                s.map((x) => ({
                    id: String(x.studentId),
                    name: x.fullName,
                    email: '',
                    joinDate: x.joinDate,
                    solvedProblems: x.problemSolved,
                })),
            );
            
            const details = await Promise.all(
                c.map((x) => contestService.getById(x.contestId).catch(() => null)),
            );
            setContests(
                c.map((x, i) => {
                    const d = details[i];
                    return {
                        id: String(x.contestId),
                        title: x.title,
                        // The backend's status (Cancelled overrides the dates).
                        status: resolveContestStatus(x.status ?? d?.status, x.startAt ?? d?.startAt, x.endAt ?? d?.endAt),
                        difficulty: (d && DIFFICULTY_LABEL[d.difficulty]) || 'Medium',
                        participants: d?.studentCount ?? x.participantCount ?? 0,
                        problemsCount: d?.problemCount ?? 0,
                        startDate: x.startAt ?? d?.startAt ?? x.addDate,
                        endDate: x.endAt ?? d?.endAt ?? x.addDate,
                    };
                }),
            );
        } catch (err) {
            setTabsError(getApiErrorMessage(err, t('group.details.loadFailed', 'Failed to load group details')));
        } finally {
            setTabsLoading(false);
        }
    }, [groupId, t]);

    useEffect(() => {
        void loadGroupData();
    }, [loadGroupData]);

    
    const loadContestQuestions = async (contestId: string) => {
        try {
            const data = await contestService.getProblems(Number(contestId));
            const ids: number[] = [];
            const mapped: GroupContestProblem[] = data.map((p) => {
                const pid = Number(p.id ?? p.iD ?? p.ID);
                ids.push(pid);
                return {
                    id: String(pid),
                    title: String(p.title ?? ''),
                    category: String(p.topic ?? ''),
                    difficulty: DIFFICULTY_LABEL[Number(p.difficulty)] ?? 'Medium',
                    studentsSolved: 0,
                    totalSubmissions: 0,
                    acceptanceRate: 0,
                    canModify: Boolean(p.canModify ?? p.CanModify),
                };
            });
            setContestProblemIds(ids);
            setContestProblems(mapped);

            // Backfill submission stats per problem (mirror /admin/contests).
            void Promise.all(
                mapped.map(async (prob) => {
                    try {
                        const subs = await problemsService.getSubmissions(Number(prob.id), Number(contestId));
                        return { id: prob.id, ...submissionStats(subs) };
                    } catch {
                        return null;
                    }
                }),
            ).then((results) => {
                const byId = new Map(
                    results.filter((r): r is NonNullable<typeof r> => r != null).map((r) => [r.id, r]),
                );
                if (byId.size === 0) return;
                setContestProblems((prev) =>
                    prev.map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id)! } : p)),
                );
            });
        } catch (err) {
            setContestProblemIds([]);
            setContestProblems([]);
            setTabsError(getApiErrorMessage(err, t('group.details.loadProblemsFailed', 'Failed to load contest problems')));
        }
    };

    const handleCreateProblem = async (form: ProblemFormValues) => {
        if (!selectedContest) return;
        if (selectedContestEnded) throw new DisplayError(t('common.contestEnded', 'This contest has ended. Its problems can no longer be changed.'));
        // Checked before the problem is created, so no stray problem is left behind.
        if (selectedContestRunning || selectedContestCancelled) throw new DisplayError(t('contest.problems.addLocked'));
        try {
            const newId = await problemsService.create({
                title: form.title,
                statement: form.description || '',
                constraints: form.constraints || null,
                examples: form.examples.length > 0 ? form.examples : null,
                solution: form.description || form.title,
                difficulty: DIFFICULTY_FROM_LABEL[form.difficulty] ?? 1,
                topic: form.category || 'General',
                photoFileKey: form.imageUrl || null,
                isPublished: form.isPublished,
                points: form.points,          // Req 3
                isBankVisible: false,         // Req 1: group/contest-scoped
            });
            await contestService.update(Number(selectedContest.id), {
                problemIds: [...contestProblemIds, newId],
            });
            await loadContestQuestions(selectedContest.id);
        } catch (err) {
            throw toDisplayError(err, t('group.details.addProblemFailed', 'Failed to add problem'));
        }
    };

    const handleUpdateProblem = async (form: ProblemEditValues) => {
        if (!selectedContest) return;
        if (selectedContestEnded) throw new DisplayError(t('common.contestEnded', 'This contest has ended. Its problems can no longer be changed.'));
        try {
            await problemsService.update(Number(form.id), {
                title: form.title,
                statement: form.description || '',
                constraints: form.constraints || null,
                examples: form.examples.length > 0 ? form.examples : null,
                difficulty: DIFFICULTY_FROM_LABEL[form.difficulty] ?? 1,
                topic: form.category || 'General',
                photoFileKey: form.imageUrl || null,
                isPublished: form.isPublished,
                points: form.points,          // Req 3/4
            });
            await loadContestQuestions(selectedContest.id);
        } catch (err) {
            throw toDisplayError(err, t('group.details.updateProblemFailed', 'Failed to update problem'));
        }
    };


    const handleOpenEditProblem = async (row: GroupContestProblem) => {
        try {
            const detail = await problemsService.getById(Number(row.id));
            setSelectedProblem({
                id: String(detail.id),
                title: detail.title,
                description: detail.statement ?? '',
                // Without these, saving would wipe constraints/examples and
                // unpublish the problem (the form falls back to empty / draft).
                constraints: detail.constraints ?? '',
                examples: detail.examples ?? [],
                isPublished: detail.isPublished,
                imageUrl: detail.photoUrl ?? '',
                category: detail.topic,
                difficulty: DIFFICULTY_LABEL[detail.difficulty] ?? 'Medium',
                visibility: detail.isPublished ? 'general' : 'group-specific',
                tags: [],
                points: detail.points,
            });
            setIsEditProblemOpen(true);
        } catch (err) {
            setTabsError(getApiErrorMessage(err, t('group.details.loadProblemFailed', 'Failed to load problem')));
        }
    };

    const handleSingleDeleteProblem = (id: string) => {
        setConfirmConfig({
            open: true,
            title: t('group.details.removeProblemTitle'),
            message: t('group.details.removeProblemMessage'),
            onConfirm: async () => {
                if (!selectedContest) return;
        if (selectedContestEnded) throw new DisplayError(t('common.contestEnded', 'This contest has ended. Its problems can no longer be changed.'));
                try {
                    const ids = contestProblemIds.filter((x) => x !== Number(id));
                    await contestService.update(Number(selectedContest.id), { problemIds: ids });
                    await loadContestQuestions(selectedContest.id);
                } catch (err) {
                    throw toDisplayError(err, t('group.details.removeProblemFailed', 'Failed to remove problem'));
                }
            }
        });
    };

    const handleBulkDeleteProblems = (ids: string[]) => {
        setConfirmConfig({
            open: true,
            title: t('group.details.removeProblemsTitle'),
            message: t('group.details.removeProblemsMessage', { count: ids.length }),
            onConfirm: async () => {
                if (!selectedContest) return;
        if (selectedContestEnded) throw new DisplayError(t('common.contestEnded', 'This contest has ended. Its problems can no longer be changed.'));
                try {
                    const numIds = ids.map(Number);
                    const remaining = contestProblemIds.filter((x) => !numIds.includes(x));
                    await contestService.update(Number(selectedContest.id), { problemIds: remaining });
                    await loadContestQuestions(selectedContest.id);
                } catch (err) {
                    throw toDisplayError(err, t('group.details.removeProblemsFailed', 'Failed to remove problems'));
                }
            }
        });
    };

    const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => setTabValue(newValue);

    const filteredStudents = students.filter(
        (student) =>
            student.name.toLowerCase().includes(studentSearchQuery.toLowerCase()) ||
            student.email.toLowerCase().includes(studentSearchQuery.toLowerCase())
    );

    const filteredContests = contests.filter((contest) =>
        contest.title.toLowerCase().includes(contestSearchQuery.toLowerCase())
    );

    const handleCreateContest = async (newContest: ContestData) => {
        if (!group) return;
        setTabsError(null);
        try {
            const startAt = toIso(newContest.startDate);
            const endAt = toIso(newContest.endDate);
            // The backend links the contest to this group atomically on create.
            await contestService.create({
                title: newContest.title,
                description: '',
                status: getContestStatusNumber(startAt, endAt),
                difficulty: DIFFICULTY_FROM_LABEL[newContest.difficulty] ?? 2,
                startAt,
                endAt,
                problemIds: [],
                groupId: Number(group.id),
            });
            await loadGroupData();
        } catch (err) {
            throw toDisplayError(err, t('group.details.createContestFailed', 'Failed to create contest'));
        }
    };

    // Only the fields that changed are sent (see EditContest), so a running
    // contest never receives a locked field.
    const handleUpdateContest = async (updated: ContestData, changes: UpdateContestInput) => {
        setTabsError(null);
        try {
            await contestService.update(Number(updated.id), changes);
            await loadGroupData();
        } catch (err) {
            throw toDisplayError(err, t('group.details.updateContestFailed', 'Failed to update contest'));
        }
    };
    // A contest can't be taken out of its group; it is archived instead
    // (DELETE /Contest/{id} keeps it with all its results).
    const handleDeleteContest = (id: string) => {
        setConfirmConfig({
            open: true,
            title: t('group.details.deleteContestTitle'),
            message: t('group.details.deleteContestMessage'),
            onConfirm: async () => {
                try {
                    await contestService.remove(Number(id));
                    setContests(prev => prev.filter(c => c.id !== id));
                } catch (err) {
                    throw toDisplayError(err, t('contest.errors.deleteFailed', 'Failed to archive contest'));
                }
            }
        });
    };

    // Cancelling is permanent, so it is always confirmed first.
    const handleCancelContest = (contest: ContestData) => {
        setConfirmConfig({
            open: true,
            title: t('contest.cancel.title'),
            message: t('contest.cancel.message', { title: contest.title }),
            confirmLabel: t('contest.cancel.confirm'),
            cancelLabel: t('contest.cancel.keep'),
            onConfirm: async () => {
                try {
                    await contestService.cancel(Number(contest.id));
                } catch (err) {
                    throw toDisplayError(err, t('contest.cancel.failed'));
                }
                await loadGroupData();
            }
        });
    };

    if (viewingProblems && selectedContest && detailProblemId != null) {
        return (
            <StyledContainer maxWidth="xl">
                <ProblemDetailsPage
                    problemId={detailProblemId}
                    onBack={() => setDetailProblemId(null)}
                    source="contest"
                    contestId={Number(selectedContest.id)}
                />
            </StyledContainer>
        );
    }

    if (viewingProblems && selectedContest) {
        return (
            <StyledContainer maxWidth="xl">
                <Button variantType="outline" startIcon={<ArrowLeft size={18} />} onClick={() => setViewingProblems(false)} sx={{ mb: 3 }}>
                    {t('group.details.backToGroup')}
                </Button>
                <Paper elevation={0} sx={{ p: 3, borderRadius: '16px', border: `1px solid ${neutral[200]}`, mb: 4, bgcolor: neutral[50] }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: neutral[800], flex: 1, minWidth: 0 }}>
                            {t('group.details.problemsTitle', { title: selectedContest.title })}
                        </Typography>
                        <Button
                            variantType="default"
                            startIcon={<Trophy size={16} />}
                            onClick={() => setIsLeaderboardOpen(true)}
                        >
                            {t('contest.view.viewLeaderboard')}
                        </Button>
                    </Box>
                </Paper>
                <SharedTable
                    data={contestProblems}
                    columns={[
                        {
                            id: 'title',
                            label: t('contest.problems.columns.name', t('group.details.problemName')),
                            render: (row) => (
                                <Typography
                                    onClick={() => {
                                        setSelectedProblemForProgress(row);
                                        setSubmissions([]);
                                        setIsProgressModalOpen(true);
                                        void loadSubmissions(Number(row.id));
                                    }}
                                    sx={{ fontWeight: 700, color: brand[500], fontSize: '14px', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                                >
                                    {row.title}
                                </Typography>
                            )
                        },
                        {
                            id: 'difficulty',
                            label: t('contest.problems.columns.difficulty', t('group.details.difficulty')),
                            render: (row) => (
                                <Box
                                    sx={{
                                        display: 'inline-block',
                                        px: 1.5,
                                        py: 0.3,
                                        borderRadius: 4,
                                        bgcolor: row.difficulty === 'Easy' ? '#16a34a15' : row.difficulty === 'Hard' ? '#dc262615' : '#eab30815',
                                        color: row.difficulty === 'Easy' ? '#16a34a' : row.difficulty === 'Hard' ? statusTone.danger.solid : '#eab308',
                                        fontSize: '0.75rem',
                                        fontWeight: 600,
                                    }}
                                >
                                    {t(`contest.difficulty.${row.difficulty.toLowerCase()}`, row.difficulty)}
                                </Box>
                            )
                        },
                        {
                            id: 'studentsSolved',
                            label: t('contest.problems.columns.studentsSolved', 'Students Solved'),
                        },
                        {
                            id: 'totalSubmissions',
                            label: t('contest.problems.columns.totalSubmissions', 'Total Submissions'),
                        },
                        {
                            id: 'acceptanceRate',
                            label: t('contest.problems.columns.acceptanceRate', t('group.details.successRate')),
                            render: (row) => <Typography sx={{ fontWeight: 700, color: brand[500] }}>{row.acceptanceRate}%</Typography>
                        },
                        {
                            // Its own column (not the row menu) so it stays available after the contest ends.
                            id: 'details',
                            label: t('contest.problems.columns.details'),
                            render: (row) => (
                                <Button
                                    variantType="outline"
                                    size="small"
                                    startIcon={<Eye size={14} />}
                                    onClick={() => setDetailsModalProblemId(Number(row.id))}
                                    aria-label={t('contest.problems.viewDetailsFor', { name: row.title })}
                                >
                                    {t('contest.problems.viewDetails')}
                                </Button>
                            )
                        }
                    ]}
                    // Problems can't be added once the contest has started or was cancelled.
                    onAdd={selectedContestEnded || selectedContestRunning || selectedContestCancelled || isArchived ? undefined : () => setIsCreateProblemOpen(true)}
                    onEdit={selectedContestEnded || selectedContestCancelled || isArchived ? undefined : (row) => { void handleOpenEditProblem(row); }}
                    canEditRow={(row) => row.canModify}
                    onSingleDelete={selectedContestEnded || selectedContestRunning || selectedContestCancelled || isArchived ? undefined : handleSingleDeleteProblem}
                    onDelete={selectedContestEnded || selectedContestRunning || selectedContestCancelled || isArchived ? undefined : handleBulkDeleteProblems}
                    addButtonLabel={t('group.details.addProblem')}
                    searchPlaceholder={t('group.details.searchProblems')}
                />

                <CreateProblem
                    open={isCreateProblemOpen}
                    onClose={() => setIsCreateProblemOpen(false)}
                    onSave={handleCreateProblem}
                    requireStatus={false}
                />

                <EditProblem
                    open={isEditProblemOpen}
                    onClose={() => {
                        setIsEditProblemOpen(false);
                        setSelectedProblem(null);
                    }}
                    problem={selectedProblem}
                    onSave={handleUpdateProblem}
                    requireStatus={false}
                />

                <ConfirmationModal
                    open={confirmConfig.open}
                    onClose={() => setConfirmConfig(prev => ({ ...prev, open: false }))}
                    onConfirm={confirmConfig.onConfirm}
                    title={confirmConfig.title}
                    message={confirmConfig.message}
                    confirmLabel={confirmConfig.confirmLabel}
                    cancelLabel={confirmConfig.cancelLabel}
                />

                <StudentProgressModal
                    open={isProgressModalOpen}
                    onClose={() => setIsProgressModalOpen(false)}
                    problemTitle={selectedProblemForProgress?.title || ''}
                    submissions={submissions}
                    loading={submissionsLoading}
                    onViewSolution={(submission) => {
                        setCurrentSubmission(submission);
                        setIsSolutionModalOpen(true);
                    }}
                />

                <SolutionDetailModal
                    open={isSolutionModalOpen}
                    onClose={() => setIsSolutionModalOpen(false)}
                    submission={currentSubmission}
                    problemTitle={selectedProblemForProgress?.title || ''}
                    saving={gradingSaving}
                    onSaveMark={handleGradeSubmission}
                    // Nobody (Admin included) grades before the contest ends; also enforced by the backend.
                    // A cancelled contest is never graded.
                    gradingLocked={!selectedContestEnded}
                    gradingLockedTitle={selectedContestCancelled ? t('contest.cancelled.gradingTitle') : undefined}
                    gradingLockedMessage={selectedContestCancelled ? t('contest.cancelled.gradingMessage') : undefined}
                />

                <ProblemDetailModal
                    open={detailsModalProblemId !== null}
                    onClose={() => setDetailsModalProblemId(null)}
                    problemId={detailsModalProblemId}
                />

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
        <StyledContainer maxWidth="xl">
            <Button variantType="outline" startIcon={<ArrowLeft size={18} />} onClick={onBack} sx={{ mb: 3 }}>
                {t('group.details.backToGroups')}
            </Button>

            <HeaderSection>
                <Typography variant="h4" sx={{ fontWeight: 800, color: neutral[800], mb: 1 }}>
                    {group.title}
                </Typography>
                {isArchived && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
                        <Chip
                            label={t('group.archive.badge')}
                            size="small"
                            sx={{ bgcolor: neutral[100], color: neutral[600], border: `1px solid ${neutral[200]}`, fontWeight: 700 }}
                        />
                        <Typography variant="body2" sx={{ color: neutral[500] }}>
                            {t('group.archive.readOnlyNotice')}
                        </Typography>
                    </Box>
                )}
                <Typography variant="body1" sx={{ color: neutral[500], mb: 2, maxWidth: '800px' }}>
                    {group.description}
                </Typography>
                <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Users size={18} color={brand[500]} />
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('group.details.studentsCount', { count: students.length })}</Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Award size={18} color={brand[500]} />
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('group.details.created', { date: new Date(group.createdDate).toLocaleDateString() })}</Typography>
                    </Box>
                </Box>
            </HeaderSection>

            {tabsError && (
                <ErrorState message={tabsError} onClose={() => setTabsError(null)} />
            )}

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
                        '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, color: neutral[500], minHeight: 64, '&.Mui-selected': { color: brand[500] } },
                        '& .MuiTabs-indicator': { backgroundColor: brand[500], height: 3, borderRadius: '999px' },
                    }}
                >
                    <Tab label={t('group.details.tabContests')} icon={<BookOpen size={16} />} iconPosition="start" />
                    <Tab label={t('group.details.tabStudents')} icon={<Users size={16} />} iconPosition="start" />
                    <Tab label={t('group.details.tabTrainer')} icon={<Award size={16} />} iconPosition="start" />
                </Tabs>

                <TabContentWrapper>
                    {/* Contests Tab */}
                    <TabPanel value={tabValue} index={0}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3, gap: 2, flexWrap: 'wrap' }}>
                            <SearchInput
                                type="text"
                                placeholder={t('group.details.searchGroupContests')}
                                value={contestSearchQuery}
                                onChange={(e) => setContestSearchQuery(e.target.value)}
                                style={{ marginBottom: 0, flex: '1 1 240px', maxWidth: '400px' }}
                            />
                            {!isArchived && (
                                <Button variantType="default" startIcon={<Clock size={18} />} onClick={() => setIsCreateOpen(true)}>
                                    {t('group.details.createContest')}
                                </Button>
                            )}
                        </Box>
                        
                        {tabsLoading ? (
                            <LoadingState />
                        ) : filteredContests.length === 0 ? (
                            <Typography sx={{ textAlign: 'center', color: neutral[400], py: 6, fontWeight: 600 }}>{t('group.details.noContests')}</Typography>
                        ) : (
                            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 3 }}>
                                {filteredContests.map((c) => (
                                    <ContestCard
                                        key={c.id}
                                        contest={c}
                                        onView={() => { setSelectedContest(c); setIsViewOpen(true); }}
                                        onEdit={() => { setSelectedContest(c); setIsEditOpen(true); }}
                                        onProblems={() => { setSelectedContest(c); setViewingProblems(true); setContestProblems([]); setContestProblemIds([]); void loadContestQuestions(c.id); }}
                                        onDelete={() => handleDeleteContest(c.id)}
                                        onCancel={() => handleCancelContest(c)}
                                        readOnly={isArchived}
                                    />
                                ))}
                            </Box>
                        )}
                    </TabPanel>

                    {/* Students Tab */}
                    <TabPanel value={tabValue} index={1}>
                        <SearchInput
                            type="text"
                            placeholder={t('group.details.searchStudents')}
                            value={studentSearchQuery}
                            onChange={(e) => setStudentSearchQuery(e.target.value)}
                        />
                        {tabsLoading ? (
                        <LoadingState />
                        ) : filteredStudents.length === 0 ? (
                        <Typography sx={{ textAlign: 'center', color: neutral[400], py: 6, fontWeight: 600 }}>
                            {t('group.details.noStudents', 'No students in this group')}
                        </Typography>
                        ) : (
                        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 3 }}>
                            {filteredStudents.map((student) => (
                                <StudentCardStyled key={student.id}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                                        <Avatar sx={{ bgcolor: '#fef2f2', color: brand[500], width: 52, height: 52, fontWeight: 700 }}>
                                            {student.name.split(' ').map(n => n[0]).join('')}
                                        </Avatar>
                                        <Box>
                                            <Typography sx={{ fontWeight: 700, color: neutral[800] }}>{student.name}</Typography>
                                            <Typography variant="body2" sx={{ color: neutral[500] }}>{student.email}</Typography>
                                        </Box>
                                    </Box>
                                    <Divider sx={{ mb: 2, borderStyle: 'dashed' }} />
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="body2" sx={{ color: neutral[500], mb: 0.5, display: 'flex', justifyContent: 'space-between' }}>
                                            {t('group.details.joined')} <span>{new Date(student.joinDate).toLocaleDateString()}</span>
                                        </Typography>
                                        <Typography variant="body2" sx={{ color: neutral[500], display: 'flex', justifyContent: 'space-between' }}>
                                            {t('group.details.solvedProblems')} <span style={{ fontWeight: 700, color: neutral[800] }}>{student.solvedProblems}</span>
                                        </Typography>
                                    </Box>
                                    <Button
                                        variantType="outline"
                                        fullWidth
                                        onClick={() => navigate(`/profile/student/${student.id}`)}
                                    >
                                        {t('group.details.viewStudentProfile')}
                                    </Button>
                                </StudentCardStyled>
                            ))}
                        </Box>
                        )}
                    </TabPanel>

                    {/* Trainer Tab */}
                    <TabPanel value={tabValue} index={2}>
                        {tabsLoading ? (
                            <LoadingState />
                        ) : !trainer ? (
                            <Typography sx={{ textAlign: 'center', color: neutral[400], py: 6, fontWeight: 600 }}>
                                {t('group.details.noTrainer', 'No trainer assigned to this group')}
                            </Typography>
                        ) : (
                        <Paper elevation={0} sx={{ p: 4, maxWidth: 600, borderRadius: '16px', border: `1px solid ${neutral[200]}`, bgcolor: neutral[50] }}>
                            <Box sx={{ display: 'flex', gap: 3, mb: 4, alignItems: 'center' }}>
                                <Avatar sx={{ width: 80, height: 88, bgcolor: brand[500], fontSize: 30, fontWeight: 700, borderRadius: '16px' }}>
                                    {trainer.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                                </Avatar>
                                <Box>
                                    <Typography variant="h5" sx={{ fontWeight: 800, color: neutral[800] }}>{trainer.name}</Typography>
                                    {trainer.email && (
                                        <Typography variant="body2" sx={{ color: neutral[500], mb: 2, fontWeight: 500 }}>{trainer.email}</Typography>
                                    )}
                                    <Button
                                        variantType="default"
                                        onClick={() => navigate(`/profile/trainer/${trainer.id}`)}
                                    >
                                        {t('group.details.viewProfile', 'View Profile')}
                                    </Button>
                                </Box>
                            </Box>
                            {trainer.specialization && (
                                <Box>
                                    <Typography sx={{ fontWeight: 700, mb: 2, color: neutral[800], fontSize: '14px', textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('group.details.expertise')}</Typography>
                                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                                        <Chip label={trainer.specialization} sx={{ bgcolor: neutral[0], color: neutral[800], fontWeight: 700, border: `1px solid ${neutral[200]}` }} />
                                    </Box>
                                </Box>
                            )}
                        </Paper>
                        )}
                    </TabPanel>
                </TabContentWrapper>
            </Paper>

            {/* Reuse Contest Modals */}
            <CreateContest open={isCreateOpen} onClose={() => setIsCreateOpen(false)} onSave={handleCreateContest} fixedGroupId={group ? Number(group.id) : undefined} />
            <EditContest open={isEditOpen} onClose={() => setIsEditOpen(false)} contest={selectedContest} onSave={handleUpdateContest} fixedGroupId={Number(group.id)} />
            <ViewContest open={isViewOpen} onClose={() => setIsViewOpen(false)} contest={selectedContest} />
            
            <ConfirmationModal 
                open={confirmConfig.open} 
                onClose={() => setConfirmConfig(prev => ({ ...prev, open: false }))} 
                onConfirm={confirmConfig.onConfirm} 
                title={confirmConfig.title} 
                message={confirmConfig.message} 
                confirmLabel={confirmConfig.confirmLabel}
                cancelLabel={confirmConfig.cancelLabel}
            />
        </StyledContainer>
    );
};

export default GroupDetailsPage;