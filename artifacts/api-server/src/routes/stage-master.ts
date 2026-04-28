import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import {
  db,
  stageMasterTable,
  stageFieldsTable,
  stageVendorsTable,
  vendorsTable,
} from "@workspace/db";
import {
  ListStageMasterResponse,
  ListStageFieldsResponse,
  AddStageFieldBody,
  UpdateStageFieldResponse,
  UpdateStageFieldBody,
  ListStageVendorsResponse,
  AddStageVendorBody,
  UpdateStageVendorResponse,
  UpdateStageVendorBody,
  ListStageFieldsParams,
  AddStageFieldParams,
  UpdateStageFieldParams,
  DeleteStageFieldParams,
  ListStageVendorsParams,
  AddStageVendorParams,
  UpdateStageVendorParams,
  DeleteStageVendorParams,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../lib/auth";
import { audit } from "../lib/audit";

const router: IRouter = Router();

router.use(["/stages-master", "/stage-fields", "/stage-vendors"], requireAuth);

router.get("/stages-master", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(stageMasterTable)
    .orderBy(stageMasterTable.defaultOrder);
  res.json(ListStageMasterResponse.parse(rows));
});

router.get("/stages-master/:id/fields", async (req, res): Promise<void> => {
  const params = ListStageFieldsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const rows = await db
    .select()
    .from(stageFieldsTable)
    .where(eq(stageFieldsTable.stageMasterId, params.data.id))
    .orderBy(stageFieldsTable.displayOrder);
  res.json(ListStageFieldsResponse.parse(rows));
});

router.post(
  "/stages-master/:id/fields",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = AddStageFieldParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = AddStageFieldBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const [row] = await db
      .insert(stageFieldsTable)
      .values({ stageMasterId: params.data.id, ...parsed.data })
      .returning();
    await audit({
      actorId: req.user!.id,
      action: "stage_field.create",
      entity: "stage_field",
      entityId: String(row.id),
      metadata: { stageMasterId: params.data.id, fieldName: row.fieldName },
    });
    res.status(201).json(UpdateStageFieldResponse.parse(row));
  },
);

router.patch(
  "/stage-fields/:id",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = UpdateStageFieldParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateStageFieldBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const [row] = await db
      .update(stageFieldsTable)
      .set(parsed.data)
      .where(eq(stageFieldsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Stage field not found" });
      return;
    }
    await audit({
      actorId: req.user!.id,
      action: "stage_field.update",
      entity: "stage_field",
      entityId: String(row.id),
      metadata: parsed.data,
    });
    res.json(UpdateStageFieldResponse.parse(row));
  },
);

router.delete(
  "/stage-fields/:id",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = DeleteStageFieldParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const [row] = await db
      .delete(stageFieldsTable)
      .where(eq(stageFieldsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Stage field not found" });
      return;
    }
    await audit({
      actorId: req.user!.id,
      action: "stage_field.delete",
      entity: "stage_field",
      entityId: String(row.id),
      metadata: {},
    });
    res.sendStatus(204);
  },
);

router.get("/stages-master/:id/vendors", async (req, res): Promise<void> => {
  const params = ListStageVendorsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const rows = await db
    .select({
      id: stageVendorsTable.id,
      stageMasterId: stageVendorsTable.stageMasterId,
      vendorId: stageVendorsTable.vendorId,
      isActive: stageVendorsTable.isActive,
      vendorName: vendorsTable.name,
    })
    .from(stageVendorsTable)
    .innerJoin(vendorsTable, eq(stageVendorsTable.vendorId, vendorsTable.id))
    .where(eq(stageVendorsTable.stageMasterId, params.data.id))
    .orderBy(vendorsTable.name);
  res.json(ListStageVendorsResponse.parse(rows));
});

router.post(
  "/stages-master/:id/vendors",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = AddStageVendorParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = AddStageVendorBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const [row] = await db
      .insert(stageVendorsTable)
      .values({
        stageMasterId: params.data.id,
        vendorId: parsed.data.vendorId,
      })
      .returning();
    const [vendor] = await db
      .select({ name: vendorsTable.name })
      .from(vendorsTable)
      .where(eq(vendorsTable.id, parsed.data.vendorId));
    await audit({
      actorId: req.user!.id,
      action: "stage_vendor.create",
      entity: "stage_vendor",
      entityId: String(row.id),
      metadata: {
        stageMasterId: params.data.id,
        vendorId: parsed.data.vendorId,
      },
    });
    res.status(201).json(
      UpdateStageVendorResponse.parse({
        ...row,
        vendorName: vendor?.name ?? "",
      }),
    );
  },
);

router.patch(
  "/stage-vendors/:id",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = UpdateStageVendorParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateStageVendorBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const [row] = await db
      .update(stageVendorsTable)
      .set({ isActive: parsed.data.isActive })
      .where(eq(stageVendorsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Stage vendor not found" });
      return;
    }
    const [vendor] = await db
      .select({ name: vendorsTable.name })
      .from(vendorsTable)
      .where(eq(vendorsTable.id, row.vendorId));
    await audit({
      actorId: req.user!.id,
      action: "stage_vendor.update",
      entity: "stage_vendor",
      entityId: String(row.id),
      metadata: { isActive: row.isActive },
    });
    res.json(
      UpdateStageVendorResponse.parse({
        ...row,
        vendorName: vendor?.name ?? "",
      }),
    );
  },
);

router.delete(
  "/stage-vendors/:id",
  requireRole("superadmin", "admin"),
  async (req, res): Promise<void> => {
    const params = DeleteStageVendorParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const [row] = await db
      .delete(stageVendorsTable)
      .where(eq(stageVendorsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Stage vendor not found" });
      return;
    }
    await audit({
      actorId: req.user!.id,
      action: "stage_vendor.delete",
      entity: "stage_vendor",
      entityId: String(row.id),
      metadata: {},
    });
    res.sendStatus(204);
  },
);

export default router;
