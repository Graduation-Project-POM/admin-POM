import { api } from "./authService";

export interface TrainerOption {
  id: number;
  name: string;
  specialization: string;
  // Deactivated trainers cannot be given a group (backend answers 409 ACCOUNT_INACTIVE).
  isActive: boolean;
}

// Full trainer profile (GET /Trainer/{id}) for the View Profile screen.
export interface TrainerProfile {
  id: number;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  userName: string;
  phoneNumber: string | null;
  specialization: string;
}

// The current trainer's own profile (self-service, GET/PUT /Trainer/me).
export interface MyTrainerProfile {
  id: number;
  specialization: string;
}

export const getMyTrainerProfile = async (): Promise<MyTrainerProfile> => {
  const { data } = await api.get<Record<string, any>>("/Trainer/me");
  return {
    id: Number(data.id ?? data.iD ?? data.ID),
    specialization: data.specialization ?? "",
  };
};

export const updateMyTrainerProfile = async (specialization: string) => {
  const { data } = await api.put("/Trainer/me", { specialization });
  return data;
};

export const trainerService = {
  getAll: async (): Promise<TrainerOption[]> => {
    const { data } = await api.get<Record<string, any>[]>("/Trainer");
    // Self-registered trainers awaiting approval can't be assigned to groups.
    return data.filter((tr) => tr.isAccepted !== false).map((tr) => {
      const u = tr.basicUser ?? {};
      const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim();
      return {
        id: Number(tr.id ?? tr.iD ?? tr.ID),
        name: name || `Trainer #${tr.id ?? tr.iD ?? tr.ID}`,
        specialization: tr.specialization ?? "",
        isActive: tr.isActive !== false,
      };
    });
  },

  // GET /Trainer/{id} — full profile by id. Backend restricts this to Admin;
  // other callers get 403.
  getById: async (id: number): Promise<TrainerProfile> => {
    const { data } = await api.get<Record<string, any>>(`/Trainer/${id}`);
    const u = data.basicUser ?? {};
    return {
      id: Number(data.id ?? data.iD ?? data.ID),
      firstName: u.firstName ?? "",
      lastName: u.lastName ?? "",
      fullName: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim(),
      email: u.email ?? "",
      userName: u.userName ?? "",
      phoneNumber: u.phoneNumber ?? null,
      specialization: data.specialization ?? "",
    };
  },
};
