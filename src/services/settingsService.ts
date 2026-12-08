import { api } from "./authService";

/** Problem Bank settings, with the range the server accepts. */
export interface ProblemBankSettings {
  maxSubmissionsPerStudentPerProblem: number;
  minimum: number;
  maximum: number;
}

export interface SystemSettings {
  problemBank: ProblemBankSettings;
}

const BASE = "/api/Settings";

export const settingsService = {
  get: async (): Promise<SystemSettings> => {
    const { data } = await api.get<SystemSettings>(BASE);
    return data;
  },

  /** Admins only. 400 INVALID_SETTING_VALUE when outside minimum..maximum. */
  updateProblemBank: async (maxSubmissionsPerStudentPerProblem: number): Promise<ProblemBankSettings> => {
    const { data } = await api.put<ProblemBankSettings>(`${BASE}/problem-bank`, {
      maxSubmissionsPerStudentPerProblem,
    });
    return data;
  },
};
