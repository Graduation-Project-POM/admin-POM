export const ContestStatus = {
  Upcoming: 1,
  Running: 2,
  Ended: 3,
  Cancelled: 4,
} as const;

export type ContestStatus = (typeof ContestStatus)[keyof typeof ContestStatus];

export const CONTEST_STATUS_LABEL: Record<number, string> = {
  1: "Upcoming",
  2: "Ongoing",
  3: "Ended",
  4: "Cancelled",
};

export interface Contest {
  id: number;
  title: string;
  description: string;
  // Derived by the backend from the dates; Cancelled overrides them.
  status: ContestStatus;
  // When the contest was cancelled (UTC ISO), or null.
  cancelledAt?: string | null;
  // 1 = Easy, 2 = Medium, 3 = Hard (same values as problem difficulty).
  difficulty: number;
  startAt: string; 
  endAt: string; 
  trainerId: number;
  problemCount: number;
  studentCount: number;
  // The group the contest is assigned to.
  groupId?: number | null;
  groupName?: string | null;
}

export interface CreateContestInput {
  title: string;
  description?: string;
  status: ContestStatus;
  difficulty?: number;
  startAt: string; 
  endAt: string; 
  problemIds?: number[];
  groupId: number; 
}
export type UpdateContestInput = Partial<CreateContestInput>;

export interface CreateContestResult {
  message: string;
  contestID: number;
}

export interface ContestLeaderboardEntry {
  rank: number;
  studentId: number;
  studentName: string;
  score: number;
  // True when the contest was cancelled: a read-only historical result.
  contestCancelled?: boolean;
}
