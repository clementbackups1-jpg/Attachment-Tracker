import { Router, type IRouter, type Request } from "express";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  AnalyticsSummaryResponse,
  AnalyticsTimeseriesResponse,
  AnalyticsVendorsResponse,
  AnalyticsStagesResponse,
  AnalyticsRecentActivityQueryParams,
  AnalyticsRecentActivityResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../lib/auth";

const router: IRouter = Router();

router.use("/analytics", requireAuth);

type Filters = {
  from?: Date;
  to?: Date;
  vendorId?: number;
  stageId?: number;
};

function parseFilters(req: Request): Filters | { error: string } {
  const out: Filters = {};
  const q = req.query as Record<string, string | undefined>;
  if (q.from) {
    const d = new Date(q.from);
    if (Number.isNaN(d.getTime())) return { error: "invalid 'from'" };
    out.from = d;
  }
  if (q.to) {
    const d = new Date(q.to);
    if (Number.isNaN(d.getTime())) return { error: "invalid 'to'" };
    out.to = d;
  }
  if (q.vendorId) {
    const n = Number(q.vendorId);
    if (!Number.isInteger(n) || n < 1) return { error: "invalid 'vendorId'" };
    out.vendorId = n;
  }
  if (q.stageId) {
    const n = Number(q.stageId);
    if (!Number.isInteger(n) || n < 1) return { error: "invalid 'stageId'" };
    out.stageId = n;
  }
  return out;
}

function billWhere(f: Filters): SQL {
  const parts: SQL[] = [sql`TRUE`];
  if (f.from) parts.push(sql`wo.created_at >= ${f.from.toISOString()}`);
  if (f.to) parts.push(sql`wo.created_at < ${f.to.toISOString()}`);
  if (f.vendorId)
    parts.push(
      sql`EXISTS (SELECT 1 FROM stages sx WHERE sx.work_order_id = wo.id AND sx.current_vendor_id = ${f.vendorId})`,
    );
  if (f.stageId)
    parts.push(
      sql`EXISTS (SELECT 1 FROM stages sx WHERE sx.work_order_id = wo.id AND sx.stage_master_id = ${f.stageId})`,
    );
  return sql.join(parts, sql` AND `);
}

function stageWhere(f: Filters, alias = "s"): SQL {
  const a = sql.raw(alias);
  const parts: SQL[] = [sql`TRUE`];
  if (f.from) parts.push(sql`${a}.created_at >= ${f.from.toISOString()}`);
  if (f.to) parts.push(sql`${a}.created_at < ${f.to.toISOString()}`);
  if (f.vendorId) parts.push(sql`${a}.current_vendor_id = ${f.vendorId}`);
  if (f.stageId) parts.push(sql`${a}.stage_master_id = ${f.stageId}`);
  return sql.join(parts, sql` AND `);
}

router.get("/analytics/summary", async (req, res): Promise<void> => {
  const f = parseFilters(req);
  if ("error" in f) {
    res.status(400).json({ error: f.error });
    return;
  }
  const billRes = await db.execute(sql`
    SELECT
      COUNT(*)::int AS total_bills,
      COUNT(*) FILTER (WHERE wo.status = 'in_progress')::int AS active_bills,
      COUNT(*) FILTER (WHERE wo.status = 'completed')::int AS completed_bills,
      COALESCE(SUM(wo.total_estimate), 0)::text AS total_estimate,
      COALESCE(SUM(wo.total_quantity), 0)::text AS total_quantity
    FROM work_orders wo
    WHERE ${billWhere(f)}
  `);
  const stageRes = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE s.status IN ('approved','completed'))::int AS approved_stages,
      COUNT(*) FILTER (WHERE s.status = 'returned')::int AS returned_stages,
      AVG(EXTRACT(EPOCH FROM (s.closed_at - s.created_at)) / 86400.0)
        FILTER (WHERE s.closed_at IS NOT NULL) AS avg_inspection_days,
      MAX(EXTRACT(EPOCH FROM (NOW() - s.created_at)) / 86400.0)
        FILTER (WHERE s.status NOT IN ('approved','completed')) AS oldest_pending_days
    FROM stages s
    WHERE ${stageWhere(f)}
  `);
  const b = billRes.rows[0] ?? {};
  const s = stageRes.rows[0] ?? {};
  res.json(
    AnalyticsSummaryResponse.parse({
      totalBills: Number(b.total_bills ?? 0),
      activeBills: Number(b.active_bills ?? 0),
      completedBills: Number(b.completed_bills ?? 0),
      approvedStages: Number(s.approved_stages ?? 0),
      returnedStages: Number(s.returned_stages ?? 0),
      totalEstimate: String(b.total_estimate ?? "0"),
      totalQuantity: String(b.total_quantity ?? "0"),
      avgInspectionDays:
        s.avg_inspection_days == null ? null : Number(s.avg_inspection_days),
      oldestPendingDays:
        s.oldest_pending_days == null ? null : Number(s.oldest_pending_days),
    }),
  );
});

router.get("/analytics/timeseries", async (req, res): Promise<void> => {
  const f = parseFilters(req);
  if ("error" in f) {
    res.status(400).json({ error: f.error });
    return;
  }
  const bucket = (req.query.bucket as string | undefined) ?? "month";
  if (bucket !== "week" && bucket !== "month") {
    res.status(400).json({ error: "bucket must be 'week' or 'month'" });
    return;
  }
  const truncUnit = sql.raw(`'${bucket === "week" ? "week" : "month"}'`);
  const result = await db.execute(sql`
    SELECT
      to_char(date_trunc(${truncUnit}, wo.created_at), 'YYYY-MM-DD') AS bucket,
      COUNT(*)::int AS bills,
      COALESCE(SUM(wo.total_estimate), 0)::text AS total_estimate,
      COALESCE(SUM(wo.total_quantity), 0)::text AS total_quantity
    FROM work_orders wo
    WHERE ${billWhere(f)}
    GROUP BY date_trunc(${truncUnit}, wo.created_at)
    ORDER BY date_trunc(${truncUnit}, wo.created_at)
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

router.get("/analytics/vendors", async (req, res): Promise<void> => {
  const f = parseFilters(req);
  if ("error" in f) {
    res.status(400).json({ error: f.error });
    return;
  }
  const result = await db.execute(sql`
    SELECT
      v.id AS vendor_id,
      v.name AS vendor_name,
      COUNT(DISTINCT s.work_order_id)::int AS bills,
      COUNT(*) FILTER (WHERE s.status IN ('approved','completed'))::int AS approved_stages,
      COUNT(*) FILTER (WHERE s.status = 'returned')::int AS returned_stages,
      COALESCE(SUM(s.amount), 0)::text AS total_estimate,
      COALESCE(SUM(s.quantity), 0)::text AS total_quantity,
      AVG(EXTRACT(EPOCH FROM (s.closed_at - s.created_at)) / 86400.0)
        FILTER (WHERE s.closed_at IS NOT NULL) AS avg_inspection_days,
      MAX(EXTRACT(EPOCH FROM (NOW() - s.created_at)) / 86400.0)
        FILTER (WHERE s.status NOT IN ('approved','completed')) AS oldest_pending_days
    FROM vendors v
    LEFT JOIN stages s ON s.current_vendor_id = v.id AND ${stageWhere(f)}
    GROUP BY v.id, v.name
    ORDER BY bills DESC, v.name
  `);
  res.json(
    AnalyticsVendorsResponse.parse(
      result.rows.map((r) => ({
        vendorId: Number(r.vendor_id),
        vendorName: String(r.vendor_name),
        bills: Number(r.bills ?? 0),
        approvedStages: Number(r.approved_stages ?? 0),
        returnedStages: Number(r.returned_stages ?? 0),
        totalEstimate: String(r.total_estimate ?? "0"),
        totalQuantity: String(r.total_quantity ?? "0"),
        avgInspectionDays:
          r.avg_inspection_days == null
            ? null
            : Number(r.avg_inspection_days),
        oldestPendingDays:
          r.oldest_pending_days == null
            ? null
            : Number(r.oldest_pending_days),
      })),
    ),
  );
});

router.get("/analytics/stages", async (req, res): Promise<void> => {
  const f = parseFilters(req);
  if ("error" in f) {
    res.status(400).json({ error: f.error });
    return;
  }
  const result = await db.execute(sql`
    SELECT
      sm.id AS stage_master_id,
      sm.name AS stage_name,
      COUNT(DISTINCT s.work_order_id)::int AS bills,
      COUNT(*) FILTER (WHERE s.status IN ('approved','completed'))::int AS approved_stages,
      COUNT(*) FILTER (WHERE s.status = 'returned')::int AS returned_stages,
      COALESCE(SUM(s.amount), 0)::text AS total_estimate,
      COALESCE(SUM(s.quantity), 0)::text AS total_quantity,
      AVG(EXTRACT(EPOCH FROM (s.closed_at - s.created_at)) / 86400.0)
        FILTER (WHERE s.closed_at IS NOT NULL) AS avg_inspection_days,
      MAX(EXTRACT(EPOCH FROM (NOW() - s.created_at)) / 86400.0)
        FILTER (WHERE s.status NOT IN ('approved','completed')) AS oldest_pending_days
    FROM stage_master sm
    LEFT JOIN stages s ON s.stage_master_id = sm.id AND ${stageWhere(f)}
    GROUP BY sm.id, sm.name, sm.default_order
    ORDER BY sm.default_order
  `);
  res.json(
    AnalyticsStagesResponse.parse(
      result.rows.map((r) => ({
        stageMasterId: Number(r.stage_master_id),
        stageName: String(r.stage_name),
        bills: Number(r.bills ?? 0),
        approvedStages: Number(r.approved_stages ?? 0),
        returnedStages: Number(r.returned_stages ?? 0),
        totalEstimate: String(r.total_estimate ?? "0"),
        totalQuantity: String(r.total_quantity ?? "0"),
        avgInspectionDays:
          r.avg_inspection_days == null
            ? null
            : Number(r.avg_inspection_days),
        oldestPendingDays:
          r.oldest_pending_days == null
            ? null
            : Number(r.oldest_pending_days),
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
