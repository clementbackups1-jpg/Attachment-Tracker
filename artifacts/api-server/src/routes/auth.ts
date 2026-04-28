import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import {
  LoginBody,
  LoginResponse,
  GetMeResponse,
  RefreshSessionBody,
  RefreshSessionResponse,
} from "@workspace/api-zod";
import { supabaseAnon, supabaseAdmin } from "../lib/supabase";
import { requireAuth } from "../lib/auth";
import { audit } from "../lib/audit";

const router: IRouter = Router();

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { email, password } = parsed.data;
  const { data, error } = await supabaseAnon.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session || !data.user) {
    res.status(401).json({ error: error?.message ?? "Invalid credentials" });
    return;
  }
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.supabaseUid, data.user.id));
  if (!user) {
    res.status(401).json({ error: "User not provisioned in app database" });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({ error: "User is deactivated" });
    return;
  }
  res.json(
    LoginResponse.parse({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? 0,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    }),
  );
});

router.post("/auth/refresh", async (req, res): Promise<void> => {
  const parsed = RefreshSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { data, error } = await supabaseAnon.auth.refreshSession({
    refresh_token: parsed.data.refreshToken,
  });
  if (error || !data.session || !data.user) {
    res.status(401).json({ error: error?.message ?? "Invalid refresh token" });
    return;
  }
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.supabaseUid, data.user.id));
  if (!user || !user.isActive) {
    res.status(401).json({ error: "User unavailable" });
    return;
  }
  res.json(
    RefreshSessionResponse.parse({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? 0,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    }),
  );
});

router.post("/auth/logout", requireAuth, async (req, res): Promise<void> => {
  const auth = req.headers.authorization;
  const token = auth && auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (token) {
    try {
      // Revoke this session (uses the user's JWT to scope the sign-out).
      await supabaseAdmin.auth.admin.signOut(token);
    } catch {
      // Best-effort: even if Supabase rejects the token (e.g. already expired),
      // we still consider the client logged out.
    }
  }
  await audit({
    actorId: req.user!.id,
    action: "auth.logout",
    entity: "user",
    entityId: req.user!.id,
    metadata: {},
  });
  res.sendStatus(204);
});

router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const u = req.user!;
  res.json(
    GetMeResponse.parse({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt,
    }),
  );
});

export default router;
