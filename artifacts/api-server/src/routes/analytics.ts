import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  AnalyticsSummaryResponse,
  AnalyticsTimeseriesQueryParams,
  AnalyticsTimeseriesResponse,
  AnalyticsVendorsResponse,
  AnalyticsStagesResponse,
  AnalyticsRecentActivityQueryParams,
  AnalyticsRecentActivityResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../lib/auth";

const router: IRouter = Router();

router.use("/analytics", requireAuth);

router.get("/analytics/summary", async (_req, res): Promise<void> => {
  const result = await db.execute(sql`
    SELECT
      COUNT(*)::int AS total_bills,
      COUNT(*) FILTER (WHERE status = 'in_progress')::int AS active_bills,
      COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_bills,
      COALESCE(SUM(total_estimate), 0)::text AS total_estimate,
      COALESCE(SUM(total_quantity), 0)::text AS total_quantity
    FROM work_orders
  `);
  const row = result.rows[0] ?? {};
  res.json(
    AnalyticsSummaryResponse.parse({
      totalBills: Number(row.total_bills ?? 0),
      activeBills: Number(row.active_bills ?? 0),
      completedBills: Number(row.completed_bills ?? 0),
      totalEstimate: String(row.total_estimate ?? "0"),
      totalQuantity: String(row.total_quantity ?? "0"),
    }),
  );
});

router.get("/analytics/timeseries", async (req, res): Promise<void> => {
  const query = AnalyticsTimeseriesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const bucket = query.data.bucket ?? "month";
  const truncUnit = bucket === "week" ? "week" : "month";
  const result = await db.execute(sql`
    SELECT
      to_char(date_trunc(${truncUnit}, created_at), 'YYYY-MM-DD') AS bucket,
      COUNT(*)::int AS bills,
      COALESCE(SUM(total_estimate), 0)::text AS total_estimate,
      COALESCE(SUM(total_quantity), 0)::text AS total_quantity
    FROM work_orders
    GROUP BY date_trunc(${truncUnit}, created_at)
    ORDER BY date_trunc(${truncUnit}, created_at)
  `);
  res.json(
    AnalyticsTimeseriesResponse.parse(
      result.rows.map((r) => ({
        bucket: String(r.bucket),
        bills: Number(r.bills ?? 0),
        totalEstimate: String(r.total_estimate ?? "0"),
        totalQuantity: String(r.total_quantity ?? "0"),
      })),
    ),
  );
});

router.get("/analytics/vendors", async (_req, res): Promise<void> => {
  const result = await db.execute(sql`
    SELECT
      v.id AS vendor_id,
      v.name AS vendor_name,
      COUNT(DISTINCT s.work_order_id)::int AS bills,
      COALESCE(SUM(s.amount), 0)::text AS total_estimate,
      COALESCE(SUM(s.quantity), 0)::text AS total_quantity
    FROM vendors v
    LEFT JOIN stages s ON s.current_vendor_id = v.id
    GROUP BY v.id, v.name
    ORDER BY bills DESC, v.name
  `);
  res.json(
    AnalyticsVendorsResponse.parse(
      result.rows.map((r) => ({
        vendorId: Number(r.vendor_id),
        vendorName: String(r.vendor_name),
        bills: Number(r.bills ?? 0),
        totalEstimate: String(r.total_estimate ?? "0"),
        totalQuantity: String(r.total_quantity ?? "0"),
      })),
    ),
  );
});

router.get("/analytics/stages", async (_req, res): Promise<void> => {
  const result = await db.execute(sql`
    SELECT
      sm.id AS stage_master_id,
      sm.name AS stage_name,
      COUNT(DISTINCT s.work_order_id)::int AS bills,
      COALESCE(SUM(s.amount), 0)::text AS total_estimate,
      COALESCE(SUM(s.quantity), 0)::text AS total_quantity
    FROM stage_master sm
    LEFT JOIN stages s ON s.stage_master_id = sm.id
    GROUP BY sm.id, sm.name, sm.default_order
    ORDER BY sm.default_order
  `);
  res.json(
    AnalyticsStagesResponse.parse(
      result.rows.map((r) => ({
        stageMasterId: Number(r.stage_master_id),
        stageName: String(r.stage_name),
        bills: Number(r.bills ?? 0),
        totalEstimate: String(r.total_estimate ?? "0"),
        totalQuantity: String(r.total_quantity ?? "0"),
      })),
    ),
  );
});

router.get("/analytics/recent-activity", async (req, res): Promise<void> => {
  const query = AnalyticsRecentActivityQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const lim = query.data.limit ?? 20;
  const result = await db.execute(sql`
    SELECT
      l.id, l.action, l.entity, l.entity_id, l.work_order_id, l.stage_id,
      l.metadata, l.created_at,
      u.name AS actor_name,
      wo.bill_number AS bill_number
    FROM logs l
    LEFT JOIN users u ON u.id = l.actor_id
    LEFT JOIN work_orders wo ON wo.id = l.work_order_id
    ORDER BY l.created_at DESC
    LIMIT ${lim}
  `);
  res.json(
    AnalyticsRecentActivityResponse.parse(
      result.rows.map((r) => ({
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
      })),
    ),
  );
});

export default router;
