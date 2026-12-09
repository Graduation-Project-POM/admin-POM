import { api } from "./authService";

export interface BackendUser {
  id: number;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  email: string;
  userName: string;
  phoneNumber?: string | null;
  gender?: string | null;
  profileImageUrl?: string | null;
  bio?: string | null;
  isActive: boolean;
  // The owner proved the e-mail address through a link.
  emailVerified?: boolean;
  // Legacy account from before verification existed; treated as verified.
  emailVerificationExempt?: boolean;
  // The password was set by an administrator and must be changed at the next sign-in.
  mustChangePassword?: boolean;
  createdAt: string;
  lastUpdatedAt: string;
  // The user endpoints do not return a role id: the role shows as the nested
  // trainer or student profile (neither for an administrator). Use roleIdOf().
  basicTrainer?: unknown | null;
  basicStudent?: unknown | null;
}

/** Role of a user as returned by /User: trainer or student profile present, otherwise administrator. */
export const roleIdOf = (u: Pick<BackendUser, "basicTrainer" | "basicStudent">): number =>
  u.basicTrainer ? RoleId.Trainer : u.basicStudent ? RoleId.Student : RoleId.Admin;

/** True when the account has never proven its e-mail address (not verified, not exempt). */
export const isEmailUnconfirmed = (u: Pick<BackendUser, "emailVerified" | "emailVerificationExempt">): boolean =>
  u.emailVerified === false && !u.emailVerificationExempt;

export const RoleId = {
  Admin: 1,
  Trainer: 2,
  Student: 3,
} as const;

export interface CreateUserPayload {
  firstName: string;
  middleName?: string;
  lastName: string;
  email: string;
  // Omit to let the backend generate one from the user's name.
  userName?: string;
  phoneNumber?: string;
  gender?: string;
  profileImageUrl?: string;
  // Omit to send the user an activation link so they choose their own password.
  // When set, the user must confirm the e-mail and change it at first sign-in.
  password?: string;
  roleID: number;
  isActive?: boolean;
}

export interface CreateUserResponse {
  message: string;
  userId: number;
  // No password was sent: the user received a link to activate the account and choose one.
  activationEmailSent: boolean;
  // A password was sent: the user received a link to confirm the e-mail address.
  verificationEmailSent: boolean;
}

export interface UpdateUserPayload {
  firstName: string;
  middleName?: string;
  lastName: string;
  email: string;
  userName: string;
  phoneNumber?: string;
  gender?: string;
  profileImageUrl?: string;
  bio?: string;
}

// Admin-only fields for PUT /User/{id}; omitted fields are left unchanged.
export interface AdminUpdateUserPayload extends UpdateUserPayload {
  newPassword?: string;
  roleID?: number;
  isActive?: boolean;
}

export const getUsers = async (): Promise<BackendUser[]> => {
  const response = await api.get<BackendUser[]>("/User");
  return response.data;
};

export const getUserById = async (id: number): Promise<BackendUser> => {
  const response = await api.get<BackendUser>(`/User/${id}`);
  return response.data;
};

export const getCurrentUser = async (): Promise<BackendUser> => {
  const response = await api.get<BackendUser>("/User/me");
  return response.data;
};

export const updateCurrentUser = async (data: UpdateUserPayload) => {
  const response = await api.put("/User/me", data);
  return response.data;
};

export const createUser = async (data: CreateUserPayload): Promise<CreateUserResponse> => {
  const response = await api.post<CreateUserResponse>("/User", data);
  return response.data;
};

export const updateUser = async (id: number, data: AdminUpdateUserPayload) => {
  const response = await api.put(`/User/${id}`, data);
  return response.data;
};

export const deleteUser = async (id: number) => {
  const response = await api.delete(`/User/${id}`);
  return response.data;
};

// POST /User/{id}/send-activation: sends the activation link again (409 ALREADY_ACTIVATED).
// OD-57: an administrator starts an e-mail change for an account in use. The answer is
// neutral; nothing changes until the owner opens the link sent to the new address.
export const requestUserEmailChange = async (id: number, newEmail: string) => {
  const response = await api.post<{ message: string }>(`/User/${id}/email-change`, { newEmail });
  return response.data;
};

export const sendActivationLink = async (id: number) => {
  const response = await api.post(`/User/${id}/send-activation`);
  return response.data;
};

// Deactivates an account through PUT /User/{id}. The backend requires the full
// profile, so the current values are sent back unchanged with isActive=false.
export const deactivateUser = async (user: BackendUser) =>
  updateUser(user.id, {
    firstName: user.firstName,
    middleName: user.middleName ?? "",
    lastName: user.lastName,
    userName: user.userName,
    email: user.email,
    phoneNumber: user.phoneNumber || undefined,
    gender: user.gender || undefined,
    profileImageUrl: user.profileImageUrl ?? "",
    isActive: false,
  });

export const roleIdToLabel = (roleId: number): string => {
  switch (roleId) {
    case RoleId.Admin:
      return "admin";
    case RoleId.Trainer:
      return "trainer";
    case RoleId.Student:
      return "student";
    default:
      return "student";
  }
};

export const roleNameToId = (roleName: string): number => {
  switch (roleName?.toUpperCase()) {
    case "ADMIN":
      return RoleId.Admin;
    case "TRAINER":
      return RoleId.Trainer;
    case "STUDENT":
      return RoleId.Student;
    default:
      return RoleId.Student;
  }
};

// One sign-up request on the admin Approvals page (GET /User/approvals),
// for any self-registering role.
export interface ApprovalRequest {
  userId: number;
  // Student.Id or Trainer.Id — what accept and the profile page are keyed by.
  profileId: number;
  role: "Student" | "Trainer";
  name: string;
  email: string;
  phoneNumber: string;
  isAccepted: boolean;
  emailVerified: boolean;
  // Only verified (or legacy exempt) accounts can be approved.
  canBeApproved: boolean;
  createdAt: string;
  // Grade level for students, specialization for trainers.
  detail: string;
}

// Raw row from GET /User/approvals.
interface ApprovalResponse {
  userId: number;
  profileId: number;
  role: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string | null;
  isAccepted: boolean;
  emailVerified?: boolean;
  canBeApproved?: boolean;
  createdAt?: string;
  gradeLevel?: string | null;
  specialization?: string | null;
}

export const approvalService = {
  getAll: async (): Promise<ApprovalRequest[]> => {
    const { data } = await api.get<ApprovalResponse[]>("/User/approvals");
    return data.map((a) => ({
      userId: Number(a.userId),
      profileId: Number(a.profileId),
      role: a.role === "Trainer" ? "Trainer" : "Student",
      name: `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim(),
      email: a.email ?? "",
      phoneNumber: a.phoneNumber ?? "",
      isAccepted: Boolean(a.isAccepted),
      emailVerified: Boolean(a.emailVerified),
      // Older backends without the flag: keep the previous behaviour (approvable).
      canBeApproved: a.canBeApproved ?? true,
      createdAt: a.createdAt ?? "",
      detail: (a.role === "Trainer" ? a.specialization : a.gradeLevel) ?? "",
    }));
  },

  // PATCH /Student/{id}/accept or /Trainer/{id}/accept.
  accept: async (request: ApprovalRequest): Promise<void> => {
    await api.patch(`/${request.role}/${request.profileId}/accept`);
  },

  // Rejecting (or deleting from history) removes the user account and its
  // role profile, whatever the role.
  remove: async (userId: number): Promise<void> => {
    await deleteUser(userId);
  },
};
