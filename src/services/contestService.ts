import { api } from "./authService";
import type {
  Contest,
  CreateContestInput,
  UpdateContestInput,
  CreateContestResult,
  ContestLeaderboardEntry,
} from "../types/contest";
import { idempotencyHeaders } from "../utils/idempotency";

const BASE = "/Contest";

export const contestService = {
  getAll: async (): Promise<Contest[]> => {
    const { data } = await api.get<Contest[]>(BASE);
    return data;
  },
  getById: async (id: number): Promise<Contest> => {
    const { data } = await api.get<Contest>(`${BASE}/${id}`);
    return data;
  },

  getProblems: async (id: number): Promise<Record<string, unknown>[]> => {
    const { data } = await api.get<Record<string, unknown>[]>(
      `${BASE}/${id}/problems`,
    );
    return data;
  },

  getMyProblems: async (id: number): Promise<Record<string, any>[]> => {
    const { data } = await api.get<Record<string, any>[]>(
      `${BASE}/${id}/my-problems`,
    );
    return data;
  },

  getLeaderboard: async (id: number): Promise<ContestLeaderboardEntry[]> => {
    const { data } = await api.get<ContestLeaderboardEntry[]>(
      `${BASE}/${id}/leaderboard`,
    );
    return data;
  },

  create: async (input: CreateContestInput, idempotencyKey?: string): Promise<CreateContestResult> => {
    const { data } = await api.post<CreateContestResult>(BASE, input, idempotencyHeaders(idempotencyKey));
    return data;
  },

  update: async (id: number, input: UpdateContestInput): Promise<void> => {
    await api.put(`${BASE}/${id}`, input);
  },

  // POST /Contest/{id}/cancel — cancels an upcoming or running contest.
  // Permanent: a cancelled contest can never be reactivated.
  cancel: async (id: number): Promise<Contest> => {
    const { data } = await api.post<Contest>(`${BASE}/${id}/cancel`);
    return data;
  },

  // DELETE /Contest/{id} — archives the contest (kept with all its results).
  remove: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/${id}`);
  },
};
