import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, vendorsTable } from "@workspace/db";
import {
  CreateVendorBody,
  UpdateVendorBody,
  ListVendorsResponse,
  UpdateVendorResponse,
  UpdateVendorParams,
  DeleteVendorParams,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../lib/auth";
import { audit } from "../lib/audit";

const router: IRouter = Router();

router.use("/vendors", requireAuth);

router.get("/vendors", async (_req, res): Promise<void> => {
  const rows = await db.select().from(vendorsTable).orderBy(vendorsTable.name);
  res.json(ListVendorsResponse.parse(rows));
});

router.post(
  "/vendors",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const parsed = CreateVendorBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const [row] = await db.insert(vendorsTable).values(parsed.data).returning();
    await audit({
      actorId: req.user!.id,
      action: "vendor.create",
      entity: "vendor",
      entityId: String(row.id),
      metadata: { name: row.name },
    });
    res.status(201).json(UpdateVendorResponse.parse(row));
  },
);

router.patch(
  "/vendors/:id",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = UpdateVendorParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateVendorBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const [row] = await db
      .update(vendorsTable)
      .set(parsed.data)
      .where(eq(vendorsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    await audit({
      actorId: req.user!.id,
      action: "vendor.update",
      entity: "vendor",
      entityId: String(row.id),
      metadata: parsed.data,
    });
    res.json(UpdateVendorResponse.parse(row));
  },
);

router.delete(
  "/vendors/:id",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = DeleteVendorParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const [row] = await db
      .update(vendorsTable)
      .set({ isActive: false })
      .where(eq(vendorsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    await audit({
      actorId: req.user!.id,
      action: "vendor.deactivate",
      entity: "vendor",
      entityId: String(row.id),
      metadata: {},
    });
    res.sendStatus(204);
  },
);

export default router;
