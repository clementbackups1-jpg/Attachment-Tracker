// Object-level authorization predicates. The API server uses the Supabase
// service-role key (which bypasses RLS), so route handlers MUST apply these
// predicates explicitly. RLS in the database is the safety net for any direct
// non-server consumer; these predicates are the in-band enforcement.
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import {
  db,
  workOrdersTable,
  stagesTable,
  attachmentsTable,
} from "@workspace/db";

export type Role = "superadmin" | "admin" | "alampatti" | "tmills" | "chairman";

export type Actor = { id: string; role: Role };

// Stages a tmills reviewer is allowed to see/act on.
const TMILLS_QUEUE = [
  "pending",
  "in_progress",
  "submitted",
  "suggested",
  "returned",
] as const;

// Stages chairman can see (read-only, post-approval view).
const CHAIRMAN_VISIBLE = ["approved", "completed"] as const;

/**
 * Build a SQL predicate that scopes a SELECT against `work_orders` to the
 * rows the current actor is allowed to see. Returns `undefined` for
 * unrestricted (admin/superadmin).
 */
export function billScopeSql(actor: Actor): SQL | undefined {
  switch (actor.role) {
    case "superadmin":
    case "admin":
      return undefined;
    case "alampatti":
      return eq(workOrdersTable.createdBy, actor.id);
    case "tmills":
      // Bills with at least one stage currently in the review queue.
      return sql`EXISTS (
        SELECT 1 FROM ${stagesTable}
        WHERE ${stagesTable.workOrderId} = ${workOrdersTable.id}
          AND ${stagesTable.status} IN ('pending','in_progress','submitted','suggested','returned')
      )`;
    case "chairman":
      // Bills that have produced approved/completed work for the executive view.
      return sql`EXISTS (
        SELECT 1 FROM ${stagesTable}
        WHERE ${stagesTable.workOrderId} = ${workOrdersTable.id}
          AND ${stagesTable.status} IN ('approved','completed')
      )`;
  }
}

/**
 * Build a SQL predicate that scopes a SELECT against `stages` to the rows
 * the current actor is allowed to see.
 */
export function stageScopeSql(actor: Actor): SQL | undefined {
  switch (actor.role) {
    case "superadmin":
    case "admin":
      return undefined;
    case "tmills":
      return inArray(stagesTable.status, [...TMILLS_QUEUE]);
    case "chairman":
      return inArray(stagesTable.status, [...CHAIRMAN_VISIBLE]);
    case "alampatti": {
      // Stages whose work order was created by the actor.
      // Implemented at row-fetch time via assertCanReadStage; at scan time we
      // restrict via a subquery pattern in the caller.
      return undefined;
    }
  }
}

/**
 * Look up a bill and check the actor can read it. Returns the row or null.
 */
export async function loadBillForRead(
  billId: number,
  actor: Actor,
): Promise<typeof workOrdersTable.$inferSelect | null> {
  const [row] = await db
    .select()
    .from(workOrdersTable)
    .where(eq(workOrdersTable.id, billId));
  if (!row) return null;
  if (await canReadBill(row, actor)) return row;
  return null;
}

export async function canReadBill(
  bill: typeof workOrdersTable.$inferSelect,
  actor: Actor,
): Promise<boolean> {
  switch (actor.role) {
    case "superadmin":
    case "admin":
      return true;
    case "alampatti":
      return bill.createdBy === actor.id;
    case "tmills": {
      const rows = await db
        .select({ id: stagesTable.id })
        .from(stagesTable)
        .where(
          and(
            eq(stagesTable.workOrderId, bill.id),
            inArray(stagesTable.status, [...TMILLS_QUEUE]),
          ),
        )
        .limit(1);
      return rows.length > 0;
    }
    case "chairman": {
      const rows = await db
        .select({ id: stagesTable.id })
        .from(stagesTable)
        .where(
          and(
            eq(stagesTable.workOrderId, bill.id),
            inArray(stagesTable.status, [...CHAIRMAN_VISIBLE]),
          ),
        )
        .limit(1);
      return rows.length > 0;
    }
  }
}

export type LoadedStage = {
  stage: typeof stagesTable.$inferSelect;
  bill: typeof workOrdersTable.$inferSelect;
};

/**
 * Load a stage joined with its work order and check the actor can read it.
 */
export async function loadStageForRead(
  stageId: number,
  actor: Actor,
): Promise<LoadedStage | null> {
  const rows = await db
    .select({ stage: stagesTable, bill: workOrdersTable })
    .from(stagesTable)
    .innerJoin(
      workOrdersTable,
      eq(workOrdersTable.id, stagesTable.workOrderId),
    )
    .where(eq(stagesTable.id, stageId));
  if (rows.length === 0) return null;
  const { stage, bill } = rows[0];
  if (!canReadStage(stage, bill, actor)) return null;
  return { stage, bill };
}

export function canReadStage(
  stage: typeof stagesTable.$inferSelect,
  bill: typeof workOrdersTable.$inferSelect,
  actor: Actor,
): boolean {
  switch (actor.role) {
    case "superadmin":
    case "admin":
      return true;
    case "tmills":
      return (TMILLS_QUEUE as readonly string[]).includes(stage.status);
    case "chairman":
      return (CHAIRMAN_VISIBLE as readonly string[]).includes(stage.status);
    case "alampatti":
      return bill.createdBy === actor.id;
  }
}

/**
 * Mutation policy for stages: who can PATCH stage values_json or POST
 * /stages/:id/action.
 */
export function canMutateStage(
  stage: typeof stagesTable.$inferSelect,
  bill: typeof workOrdersTable.$inferSelect,
  actor: Actor,
  kind: "patch" | "submit" | "approve" | "return" | "suggest" | "upload",
): boolean {
  if (actor.role === "superadmin" || actor.role === "admin") return true;
  if (actor.role === "chairman") return false;
  if (actor.role === "alampatti") {
    // Operator can edit own stage values + submit own stage. Cannot approve/return/suggest.
    if (bill.createdBy !== actor.id) return false;
    if (kind === "patch" || kind === "submit" || kind === "upload") return true;
    return false;
  }
  if (actor.role === "tmills") {
    // Reviewer can approve / return / suggest stages in the review queue and
    // upload supporting evidence on those same stages.
    if (!(TMILLS_QUEUE as readonly string[]).includes(stage.status)) return false;
    if (
      kind === "approve" ||
      kind === "return" ||
      kind === "suggest" ||
      kind === "upload"
    )
      return true;
    return false;
  }
  return false;
}

/**
 * Attachment ACL: piggybacks on stage read.
 */
export async function loadAttachmentForRead(
  attachmentId: number,
  actor: Actor,
): Promise<{
  attachment: typeof attachmentsTable.$inferSelect;
  stage: typeof stagesTable.$inferSelect;
  bill: typeof workOrdersTable.$inferSelect;
} | null> {
  const rows = await db
    .select({
      attachment: attachmentsTable,
      stage: stagesTable,
      bill: workOrdersTable,
    })
    .from(attachmentsTable)
    .innerJoin(stagesTable, eq(stagesTable.id, attachmentsTable.stageId))
    .innerJoin(
      workOrdersTable,
      eq(workOrdersTable.id, stagesTable.workOrderId),
    )
    .where(eq(attachmentsTable.id, attachmentId));
  if (rows.length === 0) return null;
  const r = rows[0];
  if (!canReadStage(r.stage, r.bill, actor)) return null;
  return r;
}

export function canDeleteAttachment(
  bill: typeof workOrdersTable.$inferSelect,
  actor: Actor,
): boolean {
  if (actor.role === "superadmin" || actor.role === "admin") return true;
  if (actor.role === "alampatti") return bill.createdBy === actor.id;
  if (actor.role === "tmills") return true; // reviewers can prune bad uploads
  return false;
}

// Re-export raw `and` for caller convenience.
export { and };
