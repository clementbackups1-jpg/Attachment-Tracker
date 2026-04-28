import type { User } from "@workspace/api-client-react";

export type Session = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: User;
};

const STORAGE_KEY = "tmills.session.v1";

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (
      typeof parsed?.accessToken !== "string" ||
      typeof parsed?.refreshToken !== "string" ||
      typeof parsed?.expiresAt !== "number" ||
      !parsed?.user?.id
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function getAccessToken(): string | null {
  return loadSession()?.accessToken ?? null;
}

const SKEW_SECONDS = 60;

export function isExpired(session: Session, now: number = Date.now()): boolean {
  return session.expiresAt * 1000 - SKEW_SECONDS * 1000 <= now;
}
