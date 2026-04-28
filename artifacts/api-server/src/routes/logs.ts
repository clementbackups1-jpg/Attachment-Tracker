import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  ListLogsQueryParams,
  ListLogsResponse,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../lib/auth";
import { decodeCursor, encodeCursor } from "../lib/bill-helpers";

const router: IRouter = Router();

router.use("/logs", requireAuth, requireRole("superadmin"));

router.get("/logs", async (req, res): Promise<void> => {
  const query = ListLogsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const lim = query.data.limit ?? 50;
  const cursor = query.data.cursor ? decodeCursor(query.data.cursor) : null;
  const cursorClause = cursor
    ? sql`WHERE l.created_at < ${cursor.createdAt.toISOString()} OR (l.created_at = ${cursor.createdAt.toISOString()} AND l.id < ${cursor.id})`
    : sql``;
  const result = await db.execute(sql`
    SELECT
      l.id, l.action, l.entity, l.entity_id, l.work_order_id, l.stage_id,
      l.metadata, l.created_at,
      u.name AS actor_name,
      wo.bill_number AS bill_number
    FROM logs l
    LEFT JOIN users u ON u.id = l.actor_id
    LEFT JOIN work_orders wo ON wo.id = l.work_order_id
    ${cursorClause}
    ORDER BY l.created_at DESC, l.id DESC
    LIMIT ${lim + 1}
  `);
  const hasMore = result.rows.length > lim;
  const page = hasMore ? result.rows.slice(0, lim) : result.rows;
  const items = page.map((r) => ({
    id: Number(r.id),
    actorName: r.actor_name == null ? null : String(r.actor_name),
    action: String(r.action),
    entity: String(r.entity),
    entityId: r.entity_id == null ? null : String(r.entity_id),
    workOrderId: r.work_order_id == null ? null : Number(r.work_order_id),
    billNumber: r.bill_number == null ? null : String(r.bill_number),
    stageId: r.stage_id == null ? null : Number(r.stage_id),
    metadata: (r.metadata as object) ?? {},
    createdAt: new Date(r.created_at as string),
  }));
  const nextCursor =
    hasMore && page.length > 0
      ? encodeCursor({
          createdAt: new Date(page[page.length - 1].created_at as string),
          id: Number(page[page.length - 1].id),
        })
      : null;
  res.json(ListLogsResponse.parse({ items, nextCursor }));
});

export default router;
