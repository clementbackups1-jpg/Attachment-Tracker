import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import {
  CreateUserBody,
  UpdateUserBody,
  ListUsersResponse,
  UpdateUserResponse,
  UpdateUserParams,
  DeactivateUserParams,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../lib/auth";
import { supabaseAdmin } from "../lib/supabase";
import { audit } from "../lib/audit";

const router: IRouter = Router();

router.use("/users", requireAuth, requireRole("superadmin"));

router.get("/users", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(usersTable)
    .orderBy(usersTable.createdAt);
  res.json(ListUsersResponse.parse(rows));
});

router.post("/users", async (req, res): Promise<void> => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { name, email, password, role } = parsed.data;
  const created = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, role },
  });
  if (created.error || !created.data.user) {
    res.status(400).json({ error: created.error?.message ?? "Auth create failed" });
    return;
  }
  try {
    const [row] = await db
      .insert(usersTable)
      .values({
        supabaseUid: created.data.user.id,
        name,
        email,
        role,
      })
      .returning();
    await audit({
      actorId: req.user!.id,
      action: "user.create",
      entity: "user",
      entityId: row.id,
      metadata: { email, role },
    });
    res.status(201).json(UpdateUserResponse.parse(row));
  } catch (err) {
    await supabaseAdmin.auth.admin.deleteUser(created.data.user.id);
    throw err;
  }
});

router.patch("/users/:id", async (req, res): Promise<void> => {
  const params = UpdateUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [row] = await db
    .update(usersTable)
    .set(parsed.data)
    .where(eq(usersTable.id, params.data.id))
    .returning();
  if (!row) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  await audit({
    actorId: req.user!.id,
    action: "user.update",
    entity: "user",
    entityId: row.id,
    metadata: parsed.data,
  });
  res.json(UpdateUserResponse.parse(row));
});

router.delete("/users/:id", async (req, res): Promise<void> => {
  const params = DeactivateUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [row] = await db
    .update(usersTable)
    .set({ isActive: false })
    .where(eq(usersTable.id, params.data.id))
    .returning();
  if (!row) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  // Disable the linked Supabase Auth account so the JWT is rejected on next
  // refresh and password sign-in is blocked.
  if (row.supabaseUid) {
    try {
      await supabaseAdmin.auth.admin.updateUserById(row.supabaseUid, {
        ban_duration: "876000h", // ~100 years
      });
    } catch (err) {
      // Log but don't fail: the app-level isActive flag is already enforced by
      // requireAuth, so the user is effectively locked out.
      console.warn("Failed to ban Supabase user:", err);
    }
  }
  await audit({
    actorId: req.user!.id,
    action: "user.deactivate",
    entity: "user",
    entityId: row.id,
    metadata: {},
  });
  res.sendStatus(204);
});

export default router;
