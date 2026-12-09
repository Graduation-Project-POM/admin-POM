import type { ContestStatus } from "./contest";

export interface Group {
  id: number;
  name: string;
  description: string | null;
  startDate: string;
  trainerId: number;
  studentCount: number;
  trainerName: string | null;
  trainerEmail: string | null;
  trainerSpecialization: string | null;
}

export interface CreateGroupInput {
  name: string;
  description?: string;
  trainerId: number;
}

export interface UpdateGroupInput {
  name: string;
  description?: string;
  // Admins only: reassigns the group to this trainer.
  trainerId?: number;
}
export interface GroupStudent {
  studentId: number;
  fullName: string;
  joinDate: string;
  // Problems in this group's contests the student has solved (real, from backend).
  problemSolved: number;
}

export interface GroupContest {
  contestId: number;
  title: string;
  addDate: string;
  startAt: string;
  endAt: string;
  // Distinct students who submitted to the contest (from any of its groups).
  participantCount?: number;
  // Contest state from the backend (1 Upcoming, 2 Running, 3 Ended, 4 Cancelled):
  // derived from the dates, except that Cancelled overrides them.
  status: ContestStatus;
  // When the contest was cancelled (UTC); null unless cancelled.
  cancelledAt: string | null;
}
