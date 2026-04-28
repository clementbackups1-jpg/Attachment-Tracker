import type { Request, Response, NextFunction } from "express";
import { jwtVerify, createRemoteJWKSet, decodeProtectedHeader } from "jose";
import { eq } from "drizzle-orm";
import { db, usersTable, type User } from "@workspace/db";

const SUPABASE_URL = process.env.SUPABASE_URL;
const JWT_SECRET = process.env.SUPABASE_JWT_SECRET;
if (!SUPABASE_URL) throw new Error("SUPABASE_URL is required");
if (!JWT_SECRET) throw new Error("SUPABASE_JWT_SECRET is required");

const HMAC_KEY = new TextEncoder().encode(JWT_SECRET);
const ISSUER = `${SUPABASE_URL.replace(/\/+$/, "")}/auth/v1`;
const JWKS = createRemoteJWKSet(
  new URL(`${ISSUER}/.well-known/jwks.json`),
);

export async function verifySupabaseToken(token: string): Promise<{
  sub: string;
  email?: string;
}> {
  const header = decodeProtectedHeader(token);
  const alg = header.alg ?? "HS256";
  const { payload } = alg === "HS256"
    ? await jwtVerify(token, HMAC_KEY, {
        algorithms: ["HS256"],
        issuer: ISSUER,
        audience: "authenticated",
      })
    : await jwtVerify(token, JWKS, {
        algorithms: ["ES256"],
        issuer: ISSUER,
        audience: "authenticated",
      });
  if (!payload.sub || typeof payload.sub !== "string") {
    throw new Error("Token missing sub");
  }
  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
  };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }
  const token = header.slice(7).trim();
  try {
    const { sub } = await verifySupabaseToken(token);
    req.supabaseUid = sub;
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.supabaseUid, sub));
    if (!user) {
      res.status(401).json({ error: "User not provisioned" });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: "User is deactivated" });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    req.log?.warn({ err }, "JWT verification failed");
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireRole(...roles: User["role"][]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthenticated" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden: insufficient role" });
      return;
    }
    next();
  };
}
