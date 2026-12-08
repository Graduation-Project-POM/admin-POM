import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { UserRole } from "../types";
import { clearStoredSession, logoutOnServer, MUST_CHANGE_PASSWORD_KEY } from "./authService";

interface AuthState {
  token: string | null;
  role: UserRole | null;
  userName: string | null;
  trainerId: number | null;
  mustChangePassword: boolean;
}

interface AuthContextType extends AuthState {
  login: (data: {
    token: string;
    refreshToken: string;
    role: UserRole;
    userName: string;
    trainerId?: number | null;
    mustChangePassword?: boolean;
  }) => void;
  logout: () => void;
  passwordChanged: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const readStoredState = (): AuthState => {
  const storedTrainerId = localStorage.getItem("trainerId");
  return {
    token: localStorage.getItem("accessToken"),
    role: (localStorage.getItem("role") as UserRole) || null,
    userName: localStorage.getItem("userName"),
    trainerId: storedTrainerId ? Number(storedTrainerId) : null,
    mustChangePassword: localStorage.getItem(MUST_CHANGE_PASSWORD_KEY) === "1",
  };
};

const signedOut: AuthState = {
  token: null,
  role: null,
  userName: null,
  trainerId: null,
  mustChangePassword: false,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(readStoredState);

  // Another tab signed out (or in): follow it instead of failing with stale tokens.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === "accessToken" || e.key === MUST_CHANGE_PASSWORD_KEY) {
        setAuth(readStoredState());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const login: AuthContextType["login"] = (data) => {
    const trainerId = data.trainerId ?? null;
    const passwordChangeRequired = Boolean(data.mustChangePassword);
    localStorage.setItem("accessToken", data.token);
    localStorage.setItem("refreshToken", data.refreshToken);
    localStorage.setItem("role", data.role);
    localStorage.setItem("userName", data.userName);
    if (trainerId != null) localStorage.setItem("trainerId", String(trainerId));
    else localStorage.removeItem("trainerId");
    if (passwordChangeRequired) localStorage.setItem(MUST_CHANGE_PASSWORD_KEY, "1");
    else localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
    setAuth({ token: data.token, role: data.role, userName: data.userName, trainerId, mustChangePassword: passwordChangeRequired });
  };

  // Clears this device at once, then ends the session on the server in the background.
  const logout = () => {
    const accessToken = localStorage.getItem("accessToken");
    const refreshToken = localStorage.getItem("refreshToken");
    clearStoredSession();
    setAuth(signedOut);
    void logoutOnServer(accessToken, refreshToken);
  };

  const passwordChanged = () => {
    localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
    setAuth((a) => ({ ...a, mustChangePassword: false }));
  };

  const value: AuthContextType = { ...auth, login, logout, passwordChanged };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
