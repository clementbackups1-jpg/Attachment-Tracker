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

async function main() {
  for (const t of TABLES) {
    await db.execute(sql.raw(`ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY;`));
    await db.execute(
      sql.raw(`ALTER TABLE "${t}" FORCE ROW LEVEL SECURITY;`),
    );
    console.log(`RLS enabled on ${t}`);
  }
  console.log(
    "RLS enabled on all tables. The API server uses the service role key, which bypasses RLS by design. " +
      "Any direct anon/authenticated client access without a matching policy is denied.",
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("enable-rls failed:", err);
  process.exit(1);
});
