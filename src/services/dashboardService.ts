import { api } from "./authService";
import { studentService, getMyStudentProfile, type StudentOption } from "./studentService";
import { trainerService } from "./trainerService";
import { groupService } from "./groupService";
import { contestService } from "./contestService";
import { getProblems, getMySubmissions, type Submission } from "./problemService";
import type { Group } from "./../types/group";
import type { Contest } from "./../types/contest";
import { resolveContestStatus } from "../utils/contestStatus";

export interface AdminDashboardData {
  totalUsers: number;
  totalStudents: number;
  totalTrainers: number;
  groups: number;
  contests: number;
  problems: number;
  pendingStudents: (StudentOption & { isAccepted: boolean })[];
}

export interface TrainerDashboardData {
  groups: Group[];
  contests: Contest[];
  totalProblems: number;
  myProblems: number;
  students: number; 
}

// The student's own statistics from GET /Student/me (null when unavailable;
// rank null = not ranked).
export interface StudentStats {
  totalSolved: number | null;
  bankSolved: number | null;
  contestSolved: number | null;
  totalPoints: number | null;
  rank: number | null;
}

export interface StudentDashboardData {
  groups: Group[];
  totalProblems: number;
  // Null when the profile could not be loaded.
  stats: StudentStats | null;
  gradedCount: number;
  // Percent with one decimal; null when no contest submission has been graded (shown as "—").
  averageGrade: number | null;
  // Earned points behind the average: tells a real 0% from a tiny grade that rounds to 0.0.
  gradedPoints: number;
  submissions: Submission[];
}

export interface StudentContestAlert {
  contestId: number;
  title: string;
  endAt: string; 
  totalProblems: number;
  unsolvedCount: number;
}

export const dashboardService = {
  getAdminData: async (): Promise<AdminDashboardData> => {
    const [users, students, trainers, groups, contests, problems] = await Promise.all([
      api.get<unknown[]>("/User").then((r) => r.data).catch(() => []),
      studentService.getAllDetailed().catch(() => []),
      trainerService.getAll().catch(() => []),
      groupService.getAll().catch(() => []),
      contestService.getAll().catch(() => []),
      getProblems().catch(() => []),
    ]);
    return {
      totalUsers: users.length,
      totalStudents: students.length,
      totalTrainers: trainers.length,
      groups: groups.length,
      contests: contests.length,
      problems: problems.length,
      pendingStudents: students.filter((s) => !s.isAccepted),
    };
  },

  getTrainerData: async (): Promise<TrainerDashboardData> => {
    const [groups, contests, problems] = await Promise.all([
      groupService.getAll().catch(() => [] as Group[]),
      contestService.getAll().catch(() => []),
      getProblems().catch(() => []),
    ]);
    return {
      groups,
      contests,
      totalProblems: problems.length,
      myProblems: problems.filter((p) => p.canModify).length,
      students: groups.reduce<number>((sum, g) => sum + (g.studentCount ?? 0), 0),
    };
  },

  getStudentData: async (): Promise<StudentDashboardData> => {
    const [groups, problems, submissions, me] = await Promise.all([
      groupService.getMyGroups().catch(() => []),
      getProblems().catch(() => []),
      getMySubmissions().catch(() => []),
      getMyStudentProfile().catch(() => null),
    ]);
    // The average comes from the backend: graded contest submissions only, earned points
    // against maximum points. (It used to average bank submissions, which are never graded,
    // so it always showed 0%.)
    return {
      groups,
      totalProblems: problems.length,
      // Real counters from the backend (distinct problems; drafts, repeats and
      // cancelled contests don't count), not the number of submission rows.
      stats: me
        ? {
            totalSolved: me.totalSolved ?? me.problemSolved ?? null,
            bankSolved: me.bankSolved ?? null,
            contestSolved: me.contestSolved ?? null,
            totalPoints: me.totalPoints ?? null,
            rank: me.rank ?? null,
          }
        : null,
      gradedCount: me?.gradedCount ?? 0,
      averageGrade: me?.averageGradePercent ?? null,
      gradedPoints: me?.gradedPoints ?? 0,
      submissions,
    };
  },

  getStudentContestAlerts: async (): Promise<StudentContestAlert[]> => {
    const groups = await groupService.getMyGroups().catch(() => []);
    const contestLists = await Promise.all(
      groups.map((g) => groupService.getContests(g.id).catch(() => [])),
    );

    const byId = new Map<
      number,
      { contestId: number; title: string; startAt: string; endAt: string; status?: number }
    >();
    for (const c of contestLists.flat()) byId.set(c.contestId, c);

    // The backend's status: a cancelled contest is never "running", whatever its dates.
    const running = [...byId.values()].filter(
      (c) => resolveContestStatus(c.status, c.startAt, c.endAt) === "Ongoing",
    );

    const alerts = await Promise.all(
      running.map(async (c) => {
        const problems = await contestService
          .getMyProblems(c.contestId)
          .catch(() => [] as Record<string, any>[]);
        const unsolvedCount = problems.filter((p) => !p.submitted).length;
        return {
          contestId: c.contestId,
          title: c.title,
          endAt: c.endAt,
          totalProblems: problems.length,
          unsolvedCount,
        };
      }),
    );

    return alerts.filter((a) => a.unsolvedCount > 0);
  },
};
