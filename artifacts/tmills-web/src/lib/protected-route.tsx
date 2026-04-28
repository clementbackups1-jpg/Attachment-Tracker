import type { ReactNode } from "react";
import { Redirect } from "wouter";
import type { UserRole } from "@workspace/api-client-react";
import { useAuth, landingPathForRole } from "./auth-context";

export function ProtectedRoute({
  children,
  allow,
  fallback,
}: {
  children: ReactNode;
  allow?: UserRole[];
  fallback?: ReactNode;
}) {
  const { status, role } = useAuth();
  if (status === "loading") {
    return <>{fallback ?? null}</>;
  }
  if (status === "unauthenticated" || !role) {
    return <Redirect to="/login" />;
  }
  if (allow && allow.length > 0 && !allow.includes(role)) {
    return <Redirect to={landingPathForRole(role)} />;
  }
  return <>{children}</>;
}
