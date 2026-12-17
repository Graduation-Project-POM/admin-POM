import { api } from "./authService";
import { rememberUploadPreview } from "../utils/media";
import type {
  CreateProblemInput,
  UpdateProblemInput,
  ProblemDetail,
  Difficulty,
} from "../types/problem";
import { idempotencyHeaders } from "../utils/idempotency";

const BASE = "/api/Problems";
export interface ProblemSubmission {
  id: number;
  problemId: number;
  studentId: number;
  contestId: number | null;
  contestTitle: string | null;
  studentName: string;
  solutionText: string | null;
  solutionPhotoUrl: string | null;
  submittedAt: string;
  score: number | null;
  feedback: string | null;
  gradedAt: string | null;
  problemPoints: number;   
}

export const problemsService = {
  create: async (input: CreateProblemInput, idempotencyKey?: string): Promise<number> => {
    const { data } = await api.post<{ problemId: number }>(BASE, input, idempotencyHeaders(idempotencyKey));
    return Number(data.problemId);
  },

  getById: async (id: number): Promise<ProblemDetail> => {
    const { data } = await api.get<Record<string, any>>(`${BASE}/${id}`);
    return {
      id: Number(data.id ?? data.iD ?? data.ID),
      title: String(data.title ?? ""),
      statement: data.statement ?? null,
      constraints: data.constraints ?? null,
      examples: Array.isArray(data.examples) ? data.examples : null,
      difficulty: Number(data.difficulty) as Difficulty,
      topic: String(data.topic ?? ""),
      photoUrl: data.photoUrl ?? data.photoURL ?? null,
      isPublished: Boolean(data.isPublished),
      points: Number(data.points ?? 100),
      solvedCount: Number(data.solvedCount ?? 0),
      originProblemId: data.originProblemId != null ? Number(data.originProblemId) : null,
      versionNumber: Number(data.versionNumber ?? 1),
      isProtected: Boolean(data.isProtected),
      canModify: Boolean(data.canModify),
    };
  },

  // Returns the storage key, which is what records must store (the API refuses
  // the short-lived preview link). The link is kept for previews only.
  uploadImage: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const { data } = await api.post<{ fileKey: string; url: string }>(
      `${BASE}/upload-image`,
      form,
    );
    rememberUploadPreview(data.fileKey, data.url);
    return data.fileKey;
  },

  // A problem can be reused in several contests: the submission is made in (and
  // belongs to) the contest given here.
  submitSolution: async (
    problemId: number,
    body: { contestId: number; solutionText?: string; photoFileKey?: string },
    idempotencyKey?: string,
  ): Promise<void> => {
    await api.post(`${BASE}/${problemId}/submit`, body, idempotencyHeaders(idempotencyKey));
  },

  // With contestId: only that contest's submissions to the problem.
  getSubmissions: async (problemId: number, contestId?: number | null): Promise<ProblemSubmission[]> => {
    const { data } = await api.get<Record<string, any>[]>(`${BASE}/${problemId}/submissions`, {
      params: contestId != null ? { contestId } : undefined,
    });
    return data.map((s) => ({
      id: Number(s.id ?? s.iD ?? s.ID),
      problemId: Number(s.problemId),
      studentId: Number(s.studentId),
      contestId: s.contestId != null ? Number(s.contestId) : null,
      contestTitle: s.contestTitle ?? null,
      studentName: String(s.studentName ?? ""),
      solutionText: s.solutionText ?? null,
      solutionPhotoUrl: s.photoUrl ?? s.solutionPhotoUrl ?? null,
      submittedAt: s.submittedAt ?? "",
      score: s.grade ?? s.score ?? null,
      feedback: s.feedback ?? null,
      gradedAt: s.gradedAt ?? null,
      problemPoints: Number(s.problemPoints ?? 100),
    }));
  },

  gradeSubmission: async (
    submissionId: number,
    body: { score: number; feedback?: string },
  ): Promise<void> => {
    await api.put(`${BASE}/submissions/${submissionId}/grade`, {
      grade: body.score,
      feedback: body.feedback,
    });
  },

  update: async (id: number, input: UpdateProblemInput): Promise<void> => {
    await api.put(`${BASE}/${id}`, input);
  },
  remove: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/${id}`);
  },
};
