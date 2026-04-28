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
  // Read matrix:
  //   superadmin/admin/tmills/chairman: all
  //   alampatti: only own (created_by = self)
  {
    table: "work_orders",
    name: "work_orders_role_select",
    sql: `
      CREATE POLICY work_orders_role_select ON public.work_orders
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin','tmills','chairman')
          OR (public.current_app_role() = 'alampatti'
              AND created_by = public.current_app_user_id())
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
              AND status IN ('approved','completed'))
          OR (public.current_app_role() = 'tmills'
              AND status IN ('pending','in_progress','submitted','suggested','returned'))
          OR (public.current_app_role() = 'alampatti'
              AND EXISTS (
                SELECT 1 FROM public.work_orders wo
                WHERE wo.id = stages.work_order_id
                  AND wo.created_by = public.current_app_user_id()
              ))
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
  // ---- approvals: visible alongside the stage you can see
  {
    table: "approvals",
    name: "approvals_role_select",
    sql: `
      CREATE POLICY approvals_role_select ON public.approvals
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin','tmills','chairman')
          OR (public.current_app_role() = 'alampatti'
              AND EXISTS (
                SELECT 1 FROM public.stages s
                JOIN public.work_orders wo ON wo.id = s.work_order_id
                WHERE s.id = approvals.stage_id
                  AND wo.created_by = public.current_app_user_id()
              ))
        );
    `,
  },
  // ---- attachments
  {
    table: "attachments",
    name: "attachments_role_select",
    sql: `
      CREATE POLICY attachments_role_select ON public.attachments
        FOR SELECT TO authenticated
        USING (
          public.current_app_role() IN ('superadmin','admin','tmills','chairman')
          OR (public.current_app_role() = 'alampatti'
              AND EXISTS (
                SELECT 1 FROM public.stages s
                JOIN public.work_orders wo ON wo.id = s.work_order_id
                WHERE s.id = attachments.stage_id
                  AND wo.created_by = public.current_app_user_id()
              ))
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
  console.log("created/updated current_app_role() and current_app_user_id()");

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
