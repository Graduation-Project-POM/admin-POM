import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Alert, Box, Typography } from '@mui/material';
import { Trophy } from 'lucide-react';
import { ContestCard } from '../../../components/ui/card/studentConstentCard';
import { GroupDetailsPage } from '../group/GroupDetailsPage';
import { StyledContainer } from '../group/groupStyle';
import { PageHeader } from '../../../components/common/shell';
import { EmptyState, LoadingState } from '../../../components/common/states';
import { groupService } from '../../../services/groupService';
import { contestService } from '../../../services/contestService';
import { getMyStudentProfile } from '../../../services/studentService';
import { getApiErrorMessage } from '../../../utils/apiError';
import { Button } from '../../../components/ui/button/Button';
import { resolveContestStatus, type ContestStatusLabel } from '../../../utils/contestStatus';
import { DIFFICULTY_LABEL } from '../../../types/problem';
import type { ContestData, GroupData } from '../../../types';
import type { Group } from '../../../types/group';
import { brand, neutral } from '../../../theme';

const toGroupData = (g: Group): GroupData => ({
  id: String(g.id),
  title: g.name,
  description: g.description ?? '',
  studentsCount: g.studentCount,
  trainerCount: g.trainerName ? 1 : 0,
  trainerName: g.trainerName ?? '',
  trainerEmail: g.trainerEmail ?? '',
  trainerSpecialization: g.trainerSpecialization ?? '',
  trainerId: g.trainerId,
  createdDate: g.startDate,
  status: 'active',
  progress: 0,
});

// Stand-in for a group the student no longer sees (archived): no id, so the contest
// view requests no group-level data.
const unlistedGroup = (name: string, startDate: string): GroupData => ({
  ...toGroupData({ id: 0, name, description: '', studentCount: 0, trainerId: 0, startDate } as Group),
  id: '',
});

// Sections in the order a student needs them.
const SECTIONS: { status: ContestStatusLabel; key: string }[] = [
  { status: 'Ongoing', key: 'student.contests.sections.ongoing' },
  { status: 'Upcoming', key: 'student.contests.sections.upcoming' },
  { status: 'Ended', key: 'student.contests.sections.ended' },
  { status: 'Cancelled', key: 'student.contests.sections.cancelled' },
];

/**
 * The student's contests, from every group they belong to
 * (GET /Group/student/{studentId}/contests), grouped by status.
 * `?contestId=` opens that contest (or highlights it when it can't be opened).
 */
export const StudentContestsPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const targetId = searchParams.get('contestId');

  const [contests, setContests] = useState<ContestData[]>([]);
  // Contest id → its group, for the groups the student can open (active ones).
  const [groupOf, setGroupOf] = useState<Record<string, GroupData>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumped by "Retry" to run the load again.
  const [reloadKey, setReloadKey] = useState(0);
  const [opened, setOpened] = useState<{ group: GroupData; contest: ContestData } | null>(null);

  // Contests of an archived group (not in /Group/my) open on their own; the backend
  // still decides what the student may see (own history only when no longer eligible).
  const groupFor = (c: ContestData): GroupData =>
    groupOf[c.id] ?? unlistedGroup(t('student.contests.archivedGroup'), c.startDate);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const me = await getMyStudentProfile();
        const [rows, groups] = await Promise.all([
          groupService.getContestsForStudent(me.id),
          groupService.getMyGroups().catch(() => [] as Group[]),
        ]);
        const lists = await Promise.all(
          groups.map((g) => groupService.getContests(g.id).catch(() => [])),
        );
        if (cancelled) return;

        const map: Record<string, GroupData> = {};
        groups.forEach((g, i) => {
          const data = toGroupData(g);
          for (const c of lists[i]) map[String(c.contestId)] = data;
        });

        const list = rows.map<ContestData>((x) => ({
          id: String(x.contestId),
          title: x.title,
          status: resolveContestStatus(x.status, x.startAt, x.endAt),
          difficulty: 'Medium',
          participants: x.participantCount ?? 0,
          problemsCount: 0,
          startDate: x.startAt,
          endDate: x.endAt,
        }));
        setGroupOf(map);
        setContests(list);

        // Open the requested contest straight away when it can be opened.
        const target = targetId ? list.find((c) => c.id === targetId) : undefined;
        if (target && target.status !== 'Upcoming') {
          setOpened({ group: map[target.id] ?? unlistedGroup(t('student.contests.archivedGroup'), target.startDate), contest: target });
        }

        // Problem count and difficulty, as on the group page (GET /Contest/{id}
        // is staff-only).
        list.forEach((c) => {
          contestService
            .getMyProblems(Number(c.id))
            .then((problems) => {
              if (cancelled || problems.length === 0) return;
              const avg = Math.round(
                problems.reduce<number>((sum, p) => sum + (Number(p.difficulty) || 2), 0) / problems.length,
              );
              setContests((prev) =>
                prev.map((p) =>
                  p.id === c.id
                    ? { ...p, problemsCount: problems.length, difficulty: DIFFICULTY_LABEL[avg] ?? 'Medium' }
                    : p,
                ),
              );
            })
            .catch(() => {});
        });
      } catch (err) {
        if (!cancelled)
          setError(getApiErrorMessage(err, t('student.contests.loadFailed')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [t, targetId, reloadKey]);

  // Bring the requested contest into view when it is shown in the list.
  useEffect(() => {
    if (loading || opened || !targetId) return;
    document.getElementById(`student-contest-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [loading, opened, targetId]);

  if (opened) {
    return (
      <GroupDetailsPage
        group={opened.group}
        initialContest={opened.contest}
        onBack={() => setOpened(null)}
        contestOnly
      />
    );
  }

  return (
    <StyledContainer>
      <PageHeader title={t('student.contests.title')} subtitle={t('student.contests.subtitle')} />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          action={
            <Button variantType="ghost" type="button" onClick={() => setReloadKey((k) => k + 1)}>
              {t('common.retry')}
            </Button>
          }
        >
          {error}
        </Alert>
      ) : contests.length === 0 ? (
        <EmptyState
          icon={<Trophy size={24} />}
          title={t('student.contests.empty')}
          description={t('student.contests.emptyHint')}
        />
      ) : (
        SECTIONS.map(({ status, key }) => {
          const items = contests.filter((c) => c.status === status);
          if (items.length === 0) return null;
          return (
            <Box key={status} component="section" sx={{ mb: 4 }}>
              <Typography variant="h6" component="h2" sx={{ fontWeight: 800, color: neutral[800], mb: 2 }}>
                {t(key)}{' '}
                <Box component="span" dir="ltr" sx={{ color: neutral[400], fontWeight: 600, unicodeBidi: 'isolate' }}>
                  ({items.length})
                </Box>
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 3 }}>
                {items.map((c) => {
                  const highlighted = c.id === targetId;
                  return (
                    <Box
                      key={c.id}
                      id={`student-contest-${c.id}`}
                      sx={highlighted ? { outline: `2px solid ${brand[500]}`, outlineOffset: 2, borderRadius: '16px' } : undefined}
                    >
                      <ContestCard
                        contest={c}
                        onViewProblems={() => setOpened({ group: groupFor(c), contest: c })}
                      />
                    </Box>
                  );
                })}
              </Box>
            </Box>
          );
        })
      )}
    </StyledContainer>
  );
};

export default StudentContestsPage;
