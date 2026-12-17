import axios from "axios";
import { markSilent } from "../utils/apiError";

// Configurable per environment. Set VITE_API_URL in .env / .env.production.
// Falls back to the local dev backend so existing local workflows keep working.
export const API_URL = import.meta.env.VITE_API_URL ?? "https://localhost:7205";

export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Why the last session ended, shown once on the sign-in page (an error code
// such as SESSION_REVOKED). Session storage: per tab, gone when it closes.
export const AUTH_NOTICE_KEY = "authNotice";
export const MUST_CHANGE_PASSWORD_KEY = "mustChangePassword";
export const CHANGE_PASSWORD_PATH = "/credentials/change-password";

export const clearStoredSession = () => {
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("role");
  localStorage.removeItem("userName");
  localStorage.removeItem("trainerId");
  localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
};

const clearSessionAndRedirect = (reason?: string) => {
  clearStoredSession();
  if (reason) sessionStorage.setItem(AUTH_NOTICE_KEY, reason);
  if (!window.location.pathname.startsWith("/credentials")) {
    window.location.href = "/credentials/login";
  }
};

const errorCode = (err: unknown): string | undefined => {
  const code = axios.isAxiosError(err) ? (err.response?.data as { code?: unknown })?.code : undefined;
  return typeof code === "string" ? code : undefined;
};

// Code of the last failed renewal, so the sign-in page can say why.
let lastRefreshFailure: string | undefined;

// Exchanges the refresh token for a new pair. Refresh tokens are single-use
// (rotated on every refresh) and shared by all tabs via localStorage, so:
//  - one refresh at a time per tab (`refreshing`), and
//  - Web Locks serialize tabs; a tab that waited finds the token already
//    replaced by another tab and just reuses the new one.
let refreshing: Promise<string | null> | null = null;

const doRefresh = async (expiredAccessToken: string): Promise<string | null> => {
  const current = localStorage.getItem("accessToken");
  if (current && current !== expiredAccessToken) return current;

  const refreshToken = localStorage.getItem("refreshToken");
  if (!refreshToken) return null;
  try {
    // Plain axios, not `api`, so a failure here can't re-enter this interceptor.
    const { data } = await axios.post(`${API_URL}/Auth/refresh`, { refreshToken });
    localStorage.setItem("accessToken", data.accessToken);
    localStorage.setItem("refreshToken", data.refreshToken);
    lastRefreshFailure = undefined;
    return data.accessToken as string;
  } catch (err) {
    lastRefreshFailure = errorCode(err) ?? "SESSION_ENDED";
    return null;
  }
};

const refreshAccessToken = (expiredAccessToken: string): Promise<string | null> => {
  if (!refreshing) {
    const run = () => doRefresh(expiredAccessToken);
    refreshing = (navigator.locks ? navigator.locks.request("pom-auth-refresh", run) : run())
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
};

const retried = new WeakSet<object>();

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const config = error?.config;
    const url: string = config?.url ?? "";
    const isAuthCall = url.includes("/Auth/");

    // Expired access token: refresh silently and retry the request once, so
    // active users stay signed in. Deactivated accounts can't be refreshed.
    if (
      status === 401 &&
      !isAuthCall &&
      config &&
      !retried.has(config) &&
      error?.response?.data?.code !== "ACCOUNT_INACTIVE" &&
      localStorage.getItem("refreshToken")
    ) {
      const usedToken = String(config.headers?.Authorization ?? "").replace(/^Bearer /, "");
      const newToken = await refreshAccessToken(usedToken);
      if (newToken) {
        retried.add(config);
        config.headers.Authorization = `Bearer ${newToken}`;
        return api(config);
      }
    }

    if (status === 401 && !isAuthCall && localStorage.getItem("accessToken")) {
      const code = error?.response?.data?.code;
      clearSessionAndRedirect(
        code === "ACCOUNT_INACTIVE" ? code : lastRefreshFailure ?? (typeof code === "string" ? code : "SESSION_ENDED"),
      );
      // The sign-in page explains why; no toast on the way out.
      markSilent(error);
    }

    // A password set by an administrator must be replaced before anything else works.
    if (status === 403 && error?.response?.data?.code === "PASSWORD_CHANGE_REQUIRED") {
      localStorage.setItem(MUST_CHANGE_PASSWORD_KEY, "1");
      if (window.location.pathname !== CHANGE_PASSWORD_PATH) {
        window.location.href = CHANGE_PASSWORD_PATH;
        markSilent(error);
      }
    }
    return Promise.reject(error);
  },
);

/**
 * Ends the session on the server (best effort; the caller clears local state
 * regardless). Uses the tokens captured before they were cleared. An expired
 * access token is renewed once so the refresh token can still be revoked.
 */
export const logoutOnServer = async (accessToken: string | null, refreshToken: string | null) => {
  if (!accessToken) return;
  const call = (token: string) =>
    axios.post(`${API_URL}/Auth/logout`, { refreshToken }, { headers: { Authorization: `Bearer ${token}` } });
  try {
    await call(accessToken);
  } catch (err) {
    if (!axios.isAxiosError(err) || err.response?.status !== 401 || !refreshToken) return;
    try {
      const { data } = await axios.post(`${API_URL}/Auth/refresh`, { refreshToken });
      await axios.post(
        `${API_URL}/Auth/logout`,
        { refreshToken: data.refreshToken },
        { headers: { Authorization: `Bearer ${data.accessToken}` } },
      );
    } catch {
      // The session is already over on the server, or unreachable: nothing more to do.
    }
  }
};

export const logoutAllDevices = async () => {
  const { data } = await api.post<{ message: string; sessionsEnded: number }>("/Auth/logout-all");
  return data;
};

export interface SessionInfo {
  id: string;
  deviceLabel: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

export const getSessions = async () => (await api.get<SessionInfo[]>("/Auth/sessions")).data;
export const endSession = async (id: string) => {
  await api.delete(`/Auth/sessions/${id}`);
};

// Links sent by e-mail carry a one-time token: /verify-email, /activate-account,
// /reset-password and /confirm-email-change on this site.
// What the page of an e-mailed link should show, asked when the page opens. Uses nothing up:
// "valid" (show the button or form), "done" (the address is already confirmed, nothing to
// do) or "invalid" (the link is no longer valid).
export type LinkKind = "verify" | "activate" | "reset" | "emailChange";
export type LinkState = "valid" | "done" | "invalid";
export const getLinkStatus = async (token: string, kind: LinkKind) =>
  (await api.post<{ state: LinkState }>("/Auth/link-status", { token, kind })).data.state;

// alreadyConfirmed: the link was used before (or replaced by a newer one that was used),
// and the address it was sent to is confirmed. Nothing changed this time.
export const verifyEmail = async (token: string) =>
  (await api.post<{ message: string; alreadyConfirmed?: boolean }>("/Auth/verify-email", { token })).data;

export const resendVerification = async (email: string) =>
  (await api.post<{ message: string }>("/Auth/resend-verification", { email })).data;

export const activateAccount = async (token: string, newPassword: string) =>
  (await api.post<{ message: string }>("/Auth/activate", { token, newPassword })).data;

export const confirmEmailChange = async (token: string) =>
  (await api.post<{ message: string }>("/Auth/confirm-email-change", { token })).data;

export const changeOwnPassword = async (currentPassword: string, newPassword: string) =>
  (await api.put<{ message: string }>("/User/me/password", { currentPassword, newPassword })).data;

export const requestOwnEmailChange = async (newEmail: string, currentPassword: string) =>
  (await api.post<{ message: string }>("/User/me/email-change", { newEmail, currentPassword })).data;

export const loginUser = async (userName: string, password: string) => {
  const response = await api.post("/Auth/auth", { userName, password });
  return response.data;
};

export interface SignupInput {
  firstName: string;
  middleName?: string;
  lastName: string;
  email: string;
  userName: string;
  phoneNumber?: string | null;
  gender: string;
  profileImageUrl?: string;
  password: string;
  roleID: number;
}

export const signupUser = async (data: SignupInput) => {
  const response = await api.post("/User/register", data);
  return response.data;
};
// Sends a reset link to the account's email. The backend answers the same way
// whether or not the email exists, so the page never reveals which emails are
// registered.
export const requestPasswordReset = async (email: string) => {
  const response = await api.post("/Auth/forgot-password", { email });
  return response.data;
};

// Sets a new password using the token from the emailed link.
export const resetPassword = async (data: { token: string; newPassword: string }) => {
  const response = await api.post("/Auth/reset-password", data);
  return response.data;
};
