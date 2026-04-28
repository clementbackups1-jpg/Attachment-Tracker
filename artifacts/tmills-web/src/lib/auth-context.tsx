import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User, UserRole } from "@workspace/api-client-react";
import { apiLogin, apiLogout, apiRefresh } from "./auth-api";
import {
  clearSession,
  getAccessToken,
  isExpired,
  loadSession,
  saveSession,
  type Session,
} from "./session";

type Status = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  status: Status;
  user: User | null;
  role: UserRole | null;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const REFRESH_INTERVAL_MS = 30_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const refreshingRef = useRef<Promise<Session | null> | null>(null);
  const queryClient = useQueryClient();

  const persist = useCallback((session: Session) => {
    saveSession(session);
    setUser(session.user);
    setStatus("authenticated");
  }, []);

  const wipe = useCallback(() => {
    clearSession();
    setUser(null);
    setStatus("unauthenticated");
    queryClient.clear();
  }, [queryClient]);

  const refreshIfNeeded = useCallback(async (): Promise<Session | null> => {
    const current = loadSession();
    if (!current) return null;
    if (!isExpired(current)) return current;
    if (refreshingRef.current) return refreshingRef.current;
    const promise = (async () => {
      try {
        const next = await apiRefresh(current.refreshToken);
        const session: Session = {
          accessToken: next.accessToken,
          refreshToken: next.refreshToken,
          expiresAt: next.expiresAt,
          user: next.user,
        };
        persist(session);
        return session;
      } catch {
        wipe();
        return null;
      } finally {
        refreshingRef.current = null;
      }
    })();
    refreshingRef.current = promise;
    return promise;
  }, [persist, wipe]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const current = loadSession();
      if (!current) {
        setStatus("unauthenticated");
        return;
      }
      if (isExpired(current)) {
        const refreshed = await refreshIfNeeded();
        if (cancelled) return;
        if (!refreshed) return;
      } else {
        setUser(current.user);
        setStatus("authenticated");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshIfNeeded]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const interval = window.setInterval(() => {
      void refreshIfNeeded();
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [status, refreshIfNeeded]);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const result = await apiLogin(email, password);
      const session: Session = {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        expiresAt: result.expiresAt,
        user: result.user,
      };
      queryClient.clear();
      persist(session);
      return result.user;
    },
    [persist, queryClient],
  );

  const logout = useCallback(async () => {
    const token = getAccessToken();
    if (token) await apiLogout(token);
    wipe();
  }, [wipe]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      role: user?.role ?? null,
      login,
      logout,
    }),
    [status, user, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

export function landingPathForRole(role: UserRole): string {
  switch (role) {
    case "alampatti":
      return "/alampatti";
    case "tmills":
      return "/tmills";
    case "chairman":
      return "/chairman";
    case "admin":
    case "superadmin":
      return "/admin";
  }
}
