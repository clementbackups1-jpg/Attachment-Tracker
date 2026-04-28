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
import { requireAuth, requireRole } from "../lib/auth";

const router: IRouter = Router();

// Analytics aggregates are org-wide. Restrict to roles that legitimately
// need a global view: chairman (executive dashboard), admin, superadmin.
// Operator/reviewer roles (alampatti, tmills) work off scoped lists, not
// aggregates.
router.use(
  "/analytics",
  requireAuth,
  requireRole("chairman", "admin", "superadmin"),
);

const AGING_DAYS = 20;
const AGING_INTERVAL = sql`INTERVAL '20 days'`;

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
      COUNT(*)::int AS total_work_orders,
      COUNT(*)::int AS total_bills,
      COALESCE(SUM(wo.total_estimate), 0)::text AS total_amount,
      COUNT(*) FILTER (WHERE wo.status = 'in_progress')::int AS in_progress_count,
      COUNT(*) FILTER (WHERE wo.status = 'completed')::int AS approved_count
    FROM work_orders wo
    WHERE ${billWhere(f)}
  `);
  const agingRes = await db.execute(sql`
    SELECT COUNT(*)::int AS aging_count
    FROM stages s
    WHERE ${stageWhere(f)}
      AND s.status NOT IN ('approved','completed')
      AND s.created_at < NOW() - ${AGING_INTERVAL}
  `);
  const perStageRes = await db.execute(sql`
    SELECT sm.id AS stage_id, sm.name, COUNT(s.id)::int AS count
    FROM stage_master sm
    LEFT JOIN stages s ON s.stage_master_id = sm.id AND ${stageWhere(f)}
    GROUP BY sm.id, sm.name, sm.default_order
    ORDER BY sm.default_order
  `);
  const b = billRes.rows[0] ?? {};
  const a = agingRes.rows[0] ?? {};
  res.json(
    AnalyticsSummaryResponse.parse({
      totalWorkOrders: Number(b.total_work_orders ?? 0),
      totalBills: Number(b.total_bills ?? 0),
      totalAmount: String(b.total_amount ?? "0"),
      inProgressCount: Number(b.in_progress_count ?? 0),
      approvedCount: Number(b.approved_count ?? 0),
      agingCount: Number(a.aging_count ?? 0),
      perStage: perStageRes.rows.map((r) => ({
        stageId: Number(r.stage_id),
        name: String(r.name),
        count: Number(r.count ?? 0),
      })),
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
    WITH bills AS (
      SELECT
        date_trunc(${truncUnit}, wo.created_at) AS bk,
        COUNT(*)::int AS cnt,
        COALESCE(SUM(wo.total_estimate), 0)::numeric AS total_amount
      FROM work_orders wo
      WHERE ${billWhere(f)}
      GROUP BY date_trunc(${truncUnit}, wo.created_at)
    ),
    stage_actions AS (
      SELECT
        date_trunc(${truncUnit}, a.created_at) AS bk,
        COUNT(*) FILTER (WHERE a.action = 'approve')::int AS approved_count,
        COUNT(*) FILTER (WHERE a.action = 'return')::int AS returned_count
      FROM approvals a
      JOIN stages s ON s.id = a.stage_id
      WHERE ${stageWhere(f)}
        ${f.from ? sql`AND a.created_at >= ${f.from.toISOString()}` : sql``}
        ${f.to ? sql`AND a.created_at < ${f.to.toISOString()}` : sql``}
      GROUP BY date_trunc(${truncUnit}, a.created_at)
    )
    SELECT
      to_char(COALESCE(b.bk, sa.bk), 'YYYY-MM-DD') AS bucket,
      COALESCE(b.cnt, 0)::int AS count,
      COALESCE(b.total_amount, 0)::text AS total_amount,
      COALESCE(sa.approved_count, 0)::int AS approved_count,
      COALESCE(sa.returned_count, 0)::int AS returned_count
    FROM bills b
    FULL OUTER JOIN stage_actions sa ON sa.bk = b.bk
    ORDER BY COALESCE(b.bk, sa.bk)
  `);
  res.json(
    AnalyticsTimeseriesResponse.parse(
      result.rows.map((r) => ({
        bucket: String(r.bucket),
        count: Number(r.count ?? 0),
        totalAmount: String(r.total_amount ?? "0"),
        approvedCount: Number(r.approved_count ?? 0),
        returnedCount: Number(r.returned_count ?? 0),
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
  // One row per (vendor, stage) reflecting the stage_vendors mapping.
  const result = await db.execute(sql`
    SELECT
      v.id AS vendor_id,
      v.name AS vendor_name,
      s.stage_master_id AS stage_id,
      COUNT(DISTINCT s.work_order_id) FILTER (
        WHERE s.status NOT IN ('approved','completed')
      )::int AS active_bills_count,
      COALESCE(SUM(s.amount), 0)::text AS total_amount,
      AVG(EXTRACT(EPOCH FROM (s.closed_at - s.created_at)) / 86400.0)
        FILTER (WHERE s.closed_at IS NOT NULL) AS avg_inspection_days,
      COUNT(*) FILTER (
        WHERE s.status NOT IN ('approved','completed')
          AND s.created_at < NOW() - ${AGING_INTERVAL}
      )::int AS aging_bills
    FROM vendors v
    JOIN stages s ON s.current_vendor_id = v.id AND ${stageWhere(f)}
    GROUP BY v.id, v.name, s.stage_master_id
    ORDER BY active_bills_count DESC, v.name
  `);
  res.json(
    AnalyticsVendorsResponse.parse(
      result.rows.map((r) => ({
        vendorId: Number(r.vendor_id),
        name: String(r.vendor_name),
        stageId: r.stage_id == null ? null : Number(r.stage_id),
        activeBillsCount: Number(r.active_bills_count ?? 0),
        totalAmount: String(r.total_amount ?? "0"),
        avgInspectionDays:
          r.avg_inspection_days == null
            ? null
            : Number(r.avg_inspection_days),
        agingBills: Number(r.aging_bills ?? 0),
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
      sm.id AS stage_id,
      sm.name,
      COUNT(*) FILTER (WHERE s.status = 'pending')::int AS pending_count,
      COUNT(*) FILTER (WHERE s.status IN ('in_progress','submitted','suggested'))::int AS in_progress_count,
      COUNT(*) FILTER (WHERE s.status IN ('approved','completed'))::int AS approved_count,
      COUNT(*) FILTER (WHERE s.status = 'returned')::int AS returned_count,
      COALESCE(SUM(s.amount), 0)::text AS total_amount,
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
        stageId: Number(r.stage_id),
        name: String(r.name),
        pendingCount: Number(r.pending_count ?? 0),
        inProgressCount: Number(r.in_progress_count ?? 0),
        approvedCount: Number(r.approved_count ?? 0),
        returnedCount: Number(r.returned_count ?? 0),
        totalAmount: String(r.total_amount ?? "0"),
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

// Suppress unused-warning for AGING_DAYS (kept for documentation alongside the interval literal).
void AGING_DAYS;

export default router;
