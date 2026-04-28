import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const TABLES = [
  "users",
  "vendors",
  "stage_master",
  "stage_fields",
  "stage_vendors",
  "work_orders",
  "stages",
  "approvals",
  "attachments",
  "logs",
];

// Helper that returns the app role (users.role) for the currently
// authenticated Supabase user, callable from any RLS policy.
const HELPER_FN = sql`
  CREATE OR REPLACE FUNCTION public.current_app_role() RETURNS text AS $$
    SELECT role::text
    FROM public.users
    WHERE supabase_uid = auth.uid()
      AND is_active = true
    LIMIT 1
  $$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
  GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated, anon;
`;

// Helper returning the linked users.id for the current Supabase user.
const HELPER_UID = sql`
  CREATE OR REPLACE FUNCTION public.current_app_user_id() RETURNS uuid AS $$
    SELECT id
    FROM public.users
    WHERE supabase_uid = auth.uid()
    LIMIT 1
  $$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
  GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO authenticated, anon;
`;

// SECURITY DEFINER membership lookups -- bypass RLS to avoid recursive
// policy evaluation when joining work_orders <-> stages.
const HELPER_BILL_HAS_STATUS = sql`
  CREATE OR REPLACE FUNCTION public.bill_has_stage_status(_wo_id integer, _statuses text[])
  RETURNS boolean AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.stages s
      WHERE s.work_order_id = _wo_id AND s.status::text = ANY(_statuses)
    );
  $$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
  GRANT EXECUTE ON FUNCTION public.bill_has_stage_status(integer, text[]) TO authenticated, anon;
`;

const HELPER_STAGE_OWNED_BY_APP_USER = sql`
  CREATE OR REPLACE FUNCTION public.stage_owned_by_app_user(_stage_id integer, _user_id uuid)
  RETURNS boolean AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.stages s
      JOIN public.work_orders wo ON wo.id = s.work_order_id
      WHERE s.id = _stage_id AND wo.created_by = _user_id
    );
  $$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
  GRANT EXECUTE ON FUNCTION public.stage_owned_by_app_user(integer, uuid) TO authenticated, anon;
`;

const HELPER_STAGE_STATUS = sql`
  CREATE OR REPLACE FUNCTION public.stage_status(_stage_id integer)
  RETURNS text AS $$
    SELECT s.status::text FROM public.stages s WHERE s.id = _stage_id;
  $$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
  GRANT EXECUTE ON FUNCTION public.stage_status(integer) TO authenticated, anon;
`;

const HELPER_BILL_OWNER = sql`
  CREATE OR REPLACE FUNCTION public.bill_owner(_wo_id integer)
  RETURNS uuid AS $$
    SELECT created_by FROM public.work_orders WHERE id = _wo_id;
  $$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
  GRANT EXECUTE ON FUNCTION public.bill_owner(integer) TO authenticated, anon;
`;

type Policy = { table: string; name: string; sql: string };

const POLICIES: Policy[] = [
  // ---- users
  {
    table: "users",
    name: "users_self_or_superadmin_select",
    sql: `
      CREATE POLICY users_self_or_superadmin_select ON public.users
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin')
          OR supabase_uid = auth.uid()
        );
    `,
  },
  // ---- vendors / config: superadmin+admin write, everyone authenticated reads
  {
    table: "vendors",
    name: "vendors_read_all",
    sql: `CREATE POLICY vendors_read_all ON public.vendors
      FOR SELECT TO authenticated USING (true);`,
  },
  {
    table: "vendors",
    name: "vendors_admin_write",
    sql: `CREATE POLICY vendors_admin_write ON public.vendors
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('superadmin','admin'))
      WITH CHECK (public.current_app_role() IN ('superadmin','admin'));`,
  },
  {
    table: "stage_master",
    name: "stage_master_read_all",
    sql: `CREATE POLICY stage_master_read_all ON public.stage_master
      FOR SELECT TO authenticated USING (true);`,
  },
  {
    table: "stage_master",
    name: "stage_master_admin_write",
    sql: `CREATE POLICY stage_master_admin_write ON public.stage_master
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('superadmin','admin'))
      WITH CHECK (public.current_app_role() IN ('superadmin','admin'));`,
  },
  {
    table: "stage_fields",
    name: "stage_fields_read_all",
    sql: `CREATE POLICY stage_fields_read_all ON public.stage_fields
      FOR SELECT TO authenticated USING (true);`,
  },
  {
    table: "stage_fields",
    name: "stage_fields_admin_write",
    sql: `CREATE POLICY stage_fields_admin_write ON public.stage_fields
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('superadmin','admin'))
      WITH CHECK (public.current_app_role() IN ('superadmin','admin'));`,
  },
  {
    table: "stage_vendors",
    name: "stage_vendors_read_all",
    sql: `CREATE POLICY stage_vendors_read_all ON public.stage_vendors
      FOR SELECT TO authenticated USING (true);`,
  },
  {
    table: "stage_vendors",
    name: "stage_vendors_admin_write",
    sql: `CREATE POLICY stage_vendors_admin_write ON public.stage_vendors
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('superadmin','admin'))
      WITH CHECK (public.current_app_role() IN ('superadmin','admin'));`,
  },
  // ---- work_orders / bills
  // Read matrix (mirrors src/lib/authz.ts billScopeSql / canReadBill):
  //   superadmin / admin: all
  //   alampatti:          rows where created_by = self
  //   tmills:             rows with EXISTS stage in queue statuses
  //   chairman:           rows with EXISTS stage in (approved, completed)
  {
    table: "work_orders",
    name: "work_orders_role_select",
    sql: `
      CREATE POLICY work_orders_role_select ON public.work_orders
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin')
          OR (public.current_app_role() = 'alampatti'
              AND created_by = public.current_app_user_id())
          OR (public.current_app_role() = 'tmills'
              AND public.bill_has_stage_status(
                    work_orders.id,
                    ARRAY['pending','in_progress','submitted','suggested','returned']))
          OR (public.current_app_role() = 'chairman'
              AND public.bill_has_stage_status(
                    work_orders.id,
                    ARRAY['approved','completed']))
        );
    `,
  },
  // Insert: alampatti creates her own bills; admin/superadmin can also insert.
  {
    table: "work_orders",
    name: "work_orders_insert",
    sql: `
      CREATE POLICY work_orders_insert ON public.work_orders
        FOR INSERT TO authenticated
        WITH CHECK (
          (
            public.current_app_role() IN ('superadmin','admin')
          )
          OR (
            public.current_app_role() = 'alampatti'
            AND created_by = public.current_app_user_id()
          )
        );
    `,
  },
  // Update: superadmin/admin (config); the workflow-changing updates go via
  // service role.
  {
    table: "work_orders",
    name: "work_orders_admin_update",
    sql: `
      CREATE POLICY work_orders_admin_update ON public.work_orders
        FOR UPDATE TO authenticated
        USING (public.current_app_role() IN ('superadmin','admin'))
        WITH CHECK (public.current_app_role() IN ('superadmin','admin'));
    `,
  },
  // ---- stages
  // Read matrix:
  //   superadmin/admin: all
  //   chairman: only approved/completed stages (cumulative view)
  //   tmills: pending/in_progress/submitted/suggested (the queue they review)
  //   alampatti: stages of their own bills
  {
    table: "stages",
    name: "stages_role_select",
    sql: `
      CREATE POLICY stages_role_select ON public.stages
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin')
          OR (public.current_app_role() = 'chairman'
              AND status::text IN ('approved','completed'))
          OR (public.current_app_role() = 'tmills'
              AND status::text IN ('pending','in_progress','submitted','suggested','returned'))
          OR (public.current_app_role() = 'alampatti'
              AND public.bill_owner(stages.work_order_id) = public.current_app_user_id())
        );
    `,
  },
  // Stage writes go through the API as service role; deny non-admin direct
  // mutation.
  {
    table: "stages",
    name: "stages_admin_write",
    sql: `
      CREATE POLICY stages_admin_write ON public.stages
        FOR ALL TO authenticated
        USING (public.current_app_role() IN ('superadmin','admin'))
        WITH CHECK (public.current_app_role() IN ('superadmin','admin'));
    `,
  },
  // ---- approvals: visible alongside the stage you can see (mirrors authz.ts)
  {
    table: "approvals",
    name: "approvals_role_select",
    sql: `
      CREATE POLICY approvals_role_select ON public.approvals
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin')
          OR (public.current_app_role() = 'alampatti'
              AND public.stage_owned_by_app_user(approvals.stage_id, public.current_app_user_id()))
          OR (public.current_app_role() = 'tmills'
              AND public.stage_status(approvals.stage_id) = ANY(ARRAY['pending','in_progress','submitted','suggested','returned']))
          OR (public.current_app_role() = 'chairman'
              AND public.stage_status(approvals.stage_id) = ANY(ARRAY['approved','completed']))
        );
    `,
  },
  // ---- attachments: scoped to the visible stage (mirrors authz.ts)
  {
    table: "attachments",
    name: "attachments_role_select",
    sql: `
      CREATE POLICY attachments_role_select ON public.attachments
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin')
          OR (public.current_app_role() = 'alampatti'
              AND public.stage_owned_by_app_user(attachments.stage_id, public.current_app_user_id()))
          OR (public.current_app_role() = 'tmills'
              AND public.stage_status(attachments.stage_id) = ANY(ARRAY['pending','in_progress','submitted','suggested','returned']))
          OR (public.current_app_role() = 'chairman'
              AND public.stage_status(attachments.stage_id) = ANY(ARRAY['approved','completed']))
        );
    `,
  },
  // ---- logs: superadmin only
  {
    table: "logs",
    name: "logs_superadmin_select",
    sql: `
      CREATE POLICY logs_superadmin_select ON public.logs
        FOR SELECT TO authenticated
        USING (public.current_app_role() = 'superadmin');
    `,
  },
];

async function main() {
  await db.execute(HELPER_FN);
  await db.execute(HELPER_UID);
  await db.execute(HELPER_BILL_HAS_STATUS);
  await db.execute(HELPER_STAGE_OWNED_BY_APP_USER);
  await db.execute(HELPER_STAGE_STATUS);
  await db.execute(HELPER_BILL_OWNER);
  console.log("created/updated SECURITY DEFINER policy helpers");

  for (const t of TABLES) {
    await db.execute(sql.raw(`ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY;`));
    await db.execute(
      sql.raw(`ALTER TABLE "${t}" FORCE ROW LEVEL SECURITY;`),
    );
    console.log(`RLS enabled on ${t}`);
  }

  for (const p of POLICIES) {
    await db.execute(
      sql.raw(`DROP POLICY IF EXISTS "${p.name}" ON public."${p.table}";`),
    );
    await db.execute(sql.raw(p.sql));
    console.log(`policy ${p.table}.${p.name}`);
  }

  console.log(
    "RLS + role-scoped policies installed. The API server uses the service " +
      "role key, which bypasses RLS by design. Direct anon/JWT clients are " +
      "filtered by these policies.",
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("enable-rls failed:", err);
  process.exit(1);
});
