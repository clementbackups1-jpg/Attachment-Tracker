import { Router, type IRouter } from "express";
import { and, asc, eq } from "drizzle-orm";
import {
  db,
  stagesTable,
  stageMasterTable,
  workOrdersTable,
  approvalsTable,
  attachmentsTable,
  stageVendorsTable,
} from "@workspace/db";
import {
  GetStageParams,
  GetStageResponse,
  UpdateStageParams,
  UpdateStageBody,
  UpdateStageResponse,
  ActStageParams,
  ActStageBody,
  ActStageResponse,
  ListStageAttachmentsParams,
  ListStageAttachmentsResponse,
  UploadStageAttachmentParams,
  ListStageAttachmentsResponseItem,
  DeleteAttachmentParams,
  GetAttachmentSignedUrlParams,
  GetAttachmentSignedUrlQueryParams,
  GetAttachmentSignedUrlResponse,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../lib/auth";
import { audit } from "../lib/audit";
import {
  buildBillSummary,
  loadStageDetail,
} from "../lib/bill-helpers";
import { uploadSingleFile } from "../lib/upload";
import {
  attachmentPath,
  removeAttachmentObject,
  signAttachmentUrl,
  uploadAttachment,
} from "../lib/storage";
import {
  loadStageForRead,
  loadAttachmentForRead,
  canMutateStage,
  canDeleteAttachment,
  type Actor,
} from "../lib/authz";

const router: IRouter = Router();

router.use(["/stages", "/attachments"], requireAuth);

router.get("/stages/:id", async (req, res): Promise<void> => {
  const params = GetStageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const actor: Actor = { id: req.user!.id, role: req.user!.role };
  const loaded = await loadStageForRead(params.data.id, actor);
  if (!loaded) {
    res.status(404).json({ error: "Stage not found" });
    return;
  }
  const detail = await loadStageDetail(params.data.id);
  if (!detail) {
    res.status(404).json({ error: "Stage not found" });
    return;
  }
  res.json(GetStageResponse.parse(detail));
});

router.patch(
  "/stages/:id",
  requireRole("superadmin", "admin", "alampatti"),
  async (req, res): Promise<void> => {
    const params = UpdateStageParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateStageBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const updates: Record<string, unknown> = {};
    if (parsed.data.quantity !== undefined)
      updates.quantity = parsed.data.quantity;
    if (parsed.data.amount !== undefined) updates.amount = parsed.data.amount;
    if (parsed.data.currentVendorId !== undefined)
      updates.currentVendorId = parsed.data.currentVendorId;
    if (parsed.data.valuesJson !== undefined)
      updates.valuesJson = parsed.data.valuesJson;
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No fields to update" });
      return;
    }
    const actor: Actor = { id: req.user!.id, role: req.user!.role };
    const loaded = await loadStageForRead(params.data.id, actor);
    if (!loaded) {
      res.status(404).json({ error: "Stage not found" });
      return;
    }
    if (!canMutateStage(loaded.stage, loaded.bill, actor, "patch")) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const [row] = await db
      .update(stagesTable)
      .set(updates)
      .where(eq(stagesTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Stage not found" });
      return;
    }
    await audit({
      actorId: req.user!.id,
      action: "stage.update",
      entity: "stage",
      entityId: String(row.id),
      workOrderId: row.workOrderId,
      stageId: row.id,
      metadata: updates,
    });
    res.json(UpdateStageResponse.parse(row));
  },
);

router.post(
  "/stages/:id/action",
  requireRole("superadmin", "admin", "alampatti", "tmills"),
  async (req, res): Promise<void> => {
    const params = ActStageParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = ActStageBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const action = parsed.data.action;
    const comments = parsed.data.comments ?? null;

    if (
      (action === "return" || action === "suggest") &&
      (comments === null || comments.trim().length === 0)
    ) {
      res
        .status(400)
        .json({ error: "Comments are required for return/suggest actions" });
      return;
    }

    const actor: Actor = { id: req.user!.id, role: req.user!.role };
    const result = await db.transaction(async (tx) => {
      const [stage] = await tx
        .select()
        .from(stagesTable)
        .where(eq(stagesTable.id, params.data.id));
      if (!stage) return { notFound: true as const };

      const [bill] = await tx
        .select()
        .from(workOrdersTable)
        .where(eq(workOrdersTable.id, stage.workOrderId));
      if (!bill) return { notFound: true as const };

      if (!canMutateStage(stage, bill, actor, action)) {
        return { forbidden: "Forbidden" as const };
      }

      const FINAL_STATES = new Set(["approved", "completed"]);
      if (FINAL_STATES.has(stage.status)) {
        return {
          forbidden: `Stage is already ${stage.status} and cannot be modified` as const,
        };
      }

      let updatedStage = stage;
      let nextStage: typeof stage | null = null;
      let updatedBillId = bill.id;

      const role = req.user!.role;
      const isApprover =
        role === "tmills" || role === "admin" || role === "superadmin";

      if (action === "submit") {
        if (stage.status !== "in_progress" && stage.status !== "returned" && stage.status !== "suggested") {
          return {
            forbidden: `Cannot submit a stage in status ${stage.status}` as const,
          };
        }
        [updatedStage] = await tx
          .update(stagesTable)
          .set({ status: "submitted" })
          .where(eq(stagesTable.id, stage.id))
          .returning();
      } else if (action === "return") {
        if (!isApprover)
          return {
            forbidden: "Only TMills/Admin can return a stage" as const,
          };
        [updatedStage] = await tx
          .update(stagesTable)
          .set({ status: "returned" })
          .where(eq(stagesTable.id, stage.id))
          .returning();
      } else if (action === "suggest") {
        if (!isApprover)
          return {
            forbidden: "Only TMills/Admin can suggest a vendor" as const,
          };
        const suggestedVendorId = parsed.data.suggestedVendorId ?? null;
        [updatedStage] = await tx
          .update(stagesTable)
          .set({
            status: "suggested",
            currentVendorId: suggestedVendorId ?? stage.currentVendorId,
          })
          .where(eq(stagesTable.id, stage.id))
          .returning();
      } else if (action === "approve") {
        if (!isApprover)
          return {
            forbidden: "Only TMills/Admin can approve a stage" as const,
          };
        const remaining = await tx
          .select()
          .from(stageMasterTable)
          .orderBy(asc(stageMasterTable.defaultOrder));
        const currentIdx = remaining.findIndex(
          (s) => s.id === stage.stageMasterId,
        );
        const nextMaster = remaining[currentIdx + 1];
        if (nextMaster) {
          if (
            parsed.data.nextVendorId === undefined ||
            parsed.data.nextVendorId === null
          ) {
            return {
              forbidden:
                "nextVendorId is required to approve into the next stage" as const,
            };
          }
          const [link] = await tx
            .select()
            .from(stageVendorsTable)
            .where(
              and(
                eq(stageVendorsTable.stageMasterId, nextMaster.id),
                eq(stageVendorsTable.vendorId, parsed.data.nextVendorId),
                eq(stageVendorsTable.isActive, true),
              ),
            );
          if (!link) {
            return {
              forbidden:
                "nextVendorId is not an active vendor for the next stage" as const,
            };
          }
        }
        [updatedStage] = await tx
          .update(stagesTable)
          .set({
            status: "approved",
            closedAt: new Date(),
          })
          .where(eq(stagesTable.id, stage.id))
          .returning();
        if (nextMaster) {
          const nextOrder = stage.stageOrder + 1;
          [nextStage] = await tx
            .insert(stagesTable)
            .values({
              workOrderId: stage.workOrderId,
              stageMasterId: nextMaster.id,
              stageOrder: nextOrder,
              assignedVendorId: parsed.data.nextVendorId ?? null,
              currentVendorId: parsed.data.nextVendorId ?? null,
              status: "pending",
              valuesJson: {},
            })
            .returning();
          await tx
            .update(workOrdersTable)
            .set({ currentStageOrder: nextOrder })
            .where(eq(workOrdersTable.id, bill.id));
        } else {
          await tx
            .update(workOrdersTable)
            .set({ status: "completed", closedAt: new Date() })
            .where(eq(workOrdersTable.id, bill.id));
        }
      }

      await tx.insert(approvalsTable).values({
        stageId: stage.id,
        actorId: req.user!.id,
        action,
        comments,
      });

      return { stage: updatedStage, nextStage, billId: updatedBillId };
    });

    if ("notFound" in result) {
      res.status(404).json({ error: "Stage not found" });
      return;
    }
    if ("forbidden" in result) {
      res.status(403).json({ error: result.forbidden });
      return;
    }

    await audit({
      actorId: req.user!.id,
      action: `stage.${action}`,
      entity: "stage",
      entityId: String(result.stage.id),
      workOrderId: result.stage.workOrderId,
      stageId: result.stage.id,
      metadata: {
        comments,
        suggestedVendorId: parsed.data.suggestedVendorId,
        nextVendorId: parsed.data.nextVendorId,
      },
    });

    const billSummary = await buildBillSummary(result.billId);
    res.json(
      ActStageResponse.parse({
        stage: result.stage,
        nextStage: result.nextStage,
        bill: billSummary,
      }),
    );
  },
);

router.get(
  "/stages/:id/attachments",
  async (req, res): Promise<void> => {
    const params = ListStageAttachmentsParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const actor: Actor = { id: req.user!.id, role: req.user!.role };
    const loaded = await loadStageForRead(params.data.id, actor);
    if (!loaded) {
      res.status(404).json({ error: "Stage not found" });
      return;
    }
    const rows = await db
      .select()
      .from(attachmentsTable)
      .where(eq(attachmentsTable.stageId, params.data.id))
      .orderBy(asc(attachmentsTable.createdAt));
    const items = await Promise.all(
      rows.map(async (a) => ({
        ...a,
        signedUrl: await signAttachmentUrl(a.storagePath),
      })),
    );
    res.json(ListStageAttachmentsResponse.parse(items));
  },
);

router.post(
  "/stages/:id/attachments",
  requireRole("superadmin", "admin", "alampatti", "tmills"),
  uploadSingleFile,
  async (req, res): Promise<void> => {
    const params = UploadStageAttachmentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Missing file" });
      return;
    }
    const actor: Actor = { id: req.user!.id, role: req.user!.role };
    const loaded = await loadStageForRead(params.data.id, actor);
    if (!loaded) {
      res.status(404).json({ error: "Stage not found" });
      return;
    }
    if (!canMutateStage(loaded.stage, loaded.bill, actor, "upload")) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const stage = loaded.stage;
    const path = attachmentPath(stage.workOrderId, stage.id, file.originalname);
    await uploadAttachment(path, file.buffer, file.mimetype);
    const [row] = await db
      .insert(attachmentsTable)
      .values({
        stageId: stage.id,
        fileName: file.originalname,
        storagePath: path,
        mimeType: file.mimetype ?? null,
        fileSize: file.size,
        uploadedBy: req.user!.id,
      })
      .returning();
    await audit({
      actorId: req.user!.id,
      action: "attachment.upload",
      entity: "attachment",
      entityId: String(row.id),
      workOrderId: stage.workOrderId,
      stageId: stage.id,
      metadata: { fileName: row.fileName, fileSize: row.fileSize },
    });
    const signedUrl = await signAttachmentUrl(row.storagePath);
    res.status(201).json(
      ListStageAttachmentsResponseItem.parse({
        ...row,
        signedUrl,
      }),
    );
  },
);

router.get(
  "/attachments/:id/signed-url",
  async (req, res): Promise<void> => {
    const params = GetAttachmentSignedUrlParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const query = GetAttachmentSignedUrlQueryParams.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: query.error.message });
      return;
    }
    const actor: Actor = { id: req.user!.id, role: req.user!.role };
    const loaded = await loadAttachmentForRead(params.data.id, actor);
    if (!loaded) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    const row = loaded.attachment;
    const ttl = query.data.expiresIn ?? 600;
    const signedUrl = await signAttachmentUrl(row.storagePath, ttl);
    if (!signedUrl) {
      res.status(404).json({ error: "Attachment object missing" });
      return;
    }
    res.json(
      GetAttachmentSignedUrlResponse.parse({
        id: row.id,
        signedUrl,
        expiresAt: new Date(Date.now() + ttl * 1000),
      }),
    );
  },
);

router.delete(
  "/attachments/:id",
  requireRole("superadmin", "admin", "alampatti", "tmills"),
  async (req, res): Promise<void> => {
    const params = DeleteAttachmentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const actor: Actor = { id: req.user!.id, role: req.user!.role };
    const loaded = await loadAttachmentForRead(params.data.id, actor);
    if (!loaded) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    if (!canDeleteAttachment(loaded.bill, actor)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const [row] = await db
      .delete(attachmentsTable)
      .where(eq(attachmentsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    await removeAttachmentObject(row.storagePath);
    await audit({
      actorId: req.user!.id,
      action: "attachment.delete",
      entity: "attachment",
      entityId: String(row.id),
      stageId: row.stageId,
      metadata: { fileName: row.fileName },
    });
    res.sendStatus(204);
  },
);

export default router;
