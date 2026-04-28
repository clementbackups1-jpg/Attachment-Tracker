import { Router, type IRouter } from "express";
import { and, asc, desc, eq, ilike, lt, or, sql, type SQL } from "drizzle-orm";
import {
  db,
  workOrdersTable,
  stagesTable,
  stageMasterTable,
  stageVendorsTable,
} from "@workspace/db";
import {
  CreateBillBody,
  GetBillParams,
  GetBillResponse,
  ListBillsQueryParams,
  ListBillsResponse,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../lib/auth";
import { audit } from "../lib/audit";
import {
  buildBillSummary,
  buildBillDetail,
  encodeCursor,
  decodeCursor,
} from "../lib/bill-helpers";
import {
  billScopeSql,
  loadBillForRead,
  canReadStage,
  type Actor,
} from "../lib/authz";
import { stagesTable as st } from "@workspace/db";

const router: IRouter = Router();

router.use(["/bills"], requireAuth);

router.get("/bills", async (req, res): Promise<void> => {
  const query = ListBillsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const { limit, cursor, status, stageMasterId, vendorId, search } =
    query.data;
  const lim = limit ?? 25;

  const conditions: SQL[] = [];
  const actor: Actor = { id: req.user!.id, role: req.user!.role };
  const scope = billScopeSql(actor);
  if (scope) conditions.push(scope);
  if (status) conditions.push(eq(workOrdersTable.status, status));
  if (search) {
    const term = `%${search}%`;
    conditions.push(
      or(
        ilike(workOrdersTable.billNumber, term),
        ilike(workOrdersTable.materialType, term),
      )!,
    );
  }
  if (cursor) {
    const c = decodeCursor(cursor);
    if (c) {
      conditions.push(
        or(
          lt(workOrdersTable.createdAt, c.createdAt),
          and(
            eq(workOrdersTable.createdAt, c.createdAt),
            lt(workOrdersTable.id, c.id),
          ),
        )!,
      );
    }
  }

  const stageJoin = stageMasterId || vendorId;
  let rows;
  if (stageJoin) {
    const stageConds: SQL[] = [
      eq(stagesTable.workOrderId, workOrdersTable.id),
      eq(stagesTable.stageOrder, workOrdersTable.currentStageOrder),
    ];
    if (stageMasterId)
      stageConds.push(eq(stagesTable.stageMasterId, stageMasterId));
    if (vendorId) stageConds.push(eq(stagesTable.currentVendorId, vendorId));
    rows = await db
      .selectDistinct({
        id: workOrdersTable.id,
        createdAt: workOrdersTable.createdAt,
      })
      .from(workOrdersTable)
      .innerJoin(stagesTable, and(...stageConds))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(workOrdersTable.createdAt), desc(workOrdersTable.id))
      .limit(lim + 1);
  } else {
    rows = await db
      .select({
        id: workOrdersTable.id,
        createdAt: workOrdersTable.createdAt,
      })
      .from(workOrdersTable)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(workOrdersTable.createdAt), desc(workOrdersTable.id))
      .limit(lim + 1);
  }

  const hasMore = rows.length > lim;
  const page = hasMore ? rows.slice(0, lim) : rows;
  const items = await Promise.all(page.map((r) => buildBillSummary(r.id)));
  const filtered = items.filter((x): x is NonNullable<typeof x> => x !== null);
  const nextCursor =
    hasMore && page.length > 0
      ? encodeCursor({
          createdAt: page[page.length - 1].createdAt,
          id: page[page.length - 1].id,
        })
      : null;
  res.json(ListBillsResponse.parse({ items: filtered, nextCursor }));
});

router.post(
  "/bills",
  requireRole("superadmin", "admin", "alampatti"),
  async (req, res): Promise<void> => {
  const parsed = CreateBillBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const data = parsed.data;
  let result;
  try {
    result = await db.transaction(async (tx) => {
      const stageMasters = await tx
        .select()
        .from(stageMasterTable)
        .where(eq(stageMasterTable.isActive, true))
        .orderBy(asc(stageMasterTable.defaultOrder));
      if (stageMasters.length === 0) {
        throw Object.assign(new Error("No active stages configured"), {
          httpStatus: 500,
        });
      }
      const first = stageMasters[0];
      const [link] = await tx
        .select()
        .from(stageVendorsTable)
        .where(
          and(
            eq(stageVendorsTable.stageMasterId, first.id),
            eq(stageVendorsTable.vendorId, data.firstStageVendorId),
            eq(stageVendorsTable.isActive, true),
          ),
        );
      if (!link) {
        throw Object.assign(
          new Error("firstStageVendorId is not an active vendor for the first stage"),
          { httpStatus: 400 },
        );
      }
      const [bill] = await tx
        .insert(workOrdersTable)
        .values({
          billNumber: data.billNumber,
          materialType: data.materialType,
          totalQuantity: data.totalQuantity ?? null,
          totalEstimate: data.totalEstimate ?? null,
          notes: data.notes ?? null,
          createdBy: req.user!.id,
          status: "in_progress",
          currentStageOrder: 1,
        })
        .returning();
      await tx.insert(stagesTable).values({
        workOrderId: bill.id,
        stageMasterId: first.id,
        stageOrder: 1,
        assignedVendorId: data.firstStageVendorId,
        currentVendorId: data.firstStageVendorId,
        status: "in_progress",
        valuesJson: {},
      });
      return bill;
    });
  } catch (err) {
    const e = err as { httpStatus?: number; message: string };
    res.status(e.httpStatus ?? 500).json({ error: e.message });
    return;
  }
  await audit({
    actorId: req.user!.id,
    action: "bill.create",
    entity: "work_order",
    entityId: String(result.id),
    workOrderId: result.id,
    metadata: { billNumber: result.billNumber },
  });
  const detail = await buildBillDetail(result.id);
  res.status(201).json(GetBillResponse.parse(detail));
  },
);

router.get("/bills/:id", async (req, res): Promise<void> => {
  const params = GetBillParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const actor: Actor = { id: req.user!.id, role: req.user!.role };
  const bill = await loadBillForRead(params.data.id, actor);
  if (!bill) {
    res.status(404).json({ error: "Bill not found" });
    return;
  }
  const detail = await buildBillDetail(params.data.id);
  if (!detail) {
    res.status(404).json({ error: "Bill not found" });
    return;
  }
  // Stage-level filtering: only return stages the actor is allowed to see.
  // Attachments live under each stage, so filtering stages prunes them too.
  const filteredStages = detail.stages.filter((s) =>
    canReadStage(s as unknown as typeof st.$inferSelect, bill, actor),
  );
  res.json(GetBillResponse.parse({ ...detail, stages: filteredStages }));
});

export default router;
