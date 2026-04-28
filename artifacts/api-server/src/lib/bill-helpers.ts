import { and, asc, eq } from "drizzle-orm";
import {
  db,
  workOrdersTable,
  stagesTable,
  stageMasterTable,
  stageFieldsTable,
  vendorsTable,
  approvalsTable,
  attachmentsTable,
  usersTable,
  type WorkOrder,
} from "@workspace/db";
import { signAttachmentUrl } from "./storage";

export type BillSummary = {
  id: number;
  billNumber: string;
  materialType: string;
  totalQuantity: string | null;
  totalEstimate: string | null;
  status: WorkOrder["status"];
  currentStageOrder: number;
  currentStageName: string | null;
  currentVendorName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export async function buildBillSummary(
  workOrderId: number,
): Promise<BillSummary | null> {
  const [bill] = await db
    .select()
    .from(workOrdersTable)
    .where(eq(workOrdersTable.id, workOrderId));
  if (!bill) return null;
  const [currentStage] = await db
    .select({
      stageName: stageMasterTable.name,
      vendorName: vendorsTable.name,
    })
    .from(stagesTable)
    .innerJoin(
      stageMasterTable,
      eq(stagesTable.stageMasterId, stageMasterTable.id),
    )
    .leftJoin(
      vendorsTable,
      eq(stagesTable.currentVendorId, vendorsTable.id),
    )
    .where(
      and(
        eq(stagesTable.workOrderId, workOrderId),
        eq(stagesTable.stageOrder, bill.currentStageOrder),
      ),
    );
  return {
    id: bill.id,
    billNumber: bill.billNumber,
    materialType: bill.materialType,
    totalQuantity: bill.totalQuantity,
    totalEstimate: bill.totalEstimate,
    status: bill.status,
    currentStageOrder: bill.currentStageOrder,
    currentStageName: currentStage?.stageName ?? null,
    currentVendorName: currentStage?.vendorName ?? null,
    createdAt: bill.createdAt,
    updatedAt: bill.updatedAt,
  };
}

export async function buildBillDetail(workOrderId: number) {
  const [bill] = await db
    .select()
    .from(workOrdersTable)
    .where(eq(workOrdersTable.id, workOrderId));
  if (!bill) return null;
  const stages = await loadStageDetails(workOrderId);
  return {
    id: bill.id,
    billNumber: bill.billNumber,
    materialType: bill.materialType,
    totalQuantity: bill.totalQuantity,
    totalEstimate: bill.totalEstimate,
    notes: bill.notes,
    status: bill.status,
    currentStageOrder: bill.currentStageOrder,
    createdBy: bill.createdBy,
    createdAt: bill.createdAt,
    updatedAt: bill.updatedAt,
    closedAt: bill.closedAt,
    stages,
  };
}

export async function loadStageDetail(stageId: number) {
  const [stage] = await db
    .select()
    .from(stagesTable)
    .where(eq(stagesTable.id, stageId));
  if (!stage) return null;
  return await stageDetailFor(stage);
}

async function loadStageDetails(workOrderId: number) {
  const stages = await db
    .select()
    .from(stagesTable)
    .where(eq(stagesTable.workOrderId, workOrderId))
    .orderBy(asc(stagesTable.stageOrder));
  const out = [];
  for (const stage of stages) {
    out.push(await stageDetailFor(stage));
  }
  return out;
}

async function stageDetailFor(stage: typeof stagesTable.$inferSelect) {
  const [stageMaster] = await db
    .select()
    .from(stageMasterTable)
    .where(eq(stageMasterTable.id, stage.stageMasterId));
  const fields = await db
    .select()
    .from(stageFieldsTable)
    .where(eq(stageFieldsTable.stageMasterId, stage.stageMasterId))
    .orderBy(asc(stageFieldsTable.displayOrder));
  const approvals = await db
    .select({
      id: approvalsTable.id,
      stageId: approvalsTable.stageId,
      actorId: approvalsTable.actorId,
      action: approvalsTable.action,
      comments: approvalsTable.comments,
      createdAt: approvalsTable.createdAt,
      actorName: usersTable.name,
    })
    .from(approvalsTable)
    .leftJoin(usersTable, eq(approvalsTable.actorId, usersTable.id))
    .where(eq(approvalsTable.stageId, stage.id))
    .orderBy(asc(approvalsTable.createdAt));
  const attachmentsRaw = await db
    .select()
    .from(attachmentsTable)
    .where(eq(attachmentsTable.stageId, stage.id))
    .orderBy(asc(attachmentsTable.createdAt));
  const attachments = await Promise.all(
    attachmentsRaw.map(async (a) => ({
      ...a,
      signedUrl: await signAttachmentUrl(a.storagePath),
    })),
  );
  let assignedVendor = null;
  let currentVendor = null;
  if (stage.assignedVendorId) {
    const [v] = await db
      .select()
      .from(vendorsTable)
      .where(eq(vendorsTable.id, stage.assignedVendorId));
    assignedVendor = v ?? null;
  }
  if (stage.currentVendorId) {
    const [v] = await db
      .select()
      .from(vendorsTable)
      .where(eq(vendorsTable.id, stage.currentVendorId));
    currentVendor = v ?? null;
  }
  return {
    ...stage,
    stageMaster,
    fields,
    approvals,
    attachments,
    assignedVendor,
    currentVendor,
  };
}

export function encodeCursor(cursor: { createdAt: Date; id: number }): string {
  return Buffer.from(
    JSON.stringify({ t: cursor.createdAt.toISOString(), i: cursor.id }),
  ).toString("base64url");
}

export function decodeCursor(
  raw: string,
): { createdAt: Date; id: number } | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof parsed.t !== "string" || typeof parsed.i !== "number")
      return null;
    return { createdAt: new Date(parsed.t), id: parsed.i };
  } catch {
    return null;
  }
}
