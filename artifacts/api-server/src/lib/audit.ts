import { db, logsTable, type InsertLog } from "@workspace/db";
import { logger } from "./logger";

export async function audit(entry: InsertLog): Promise<void> {
  try {
    await db.insert(logsTable).values(entry);
  } catch (err) {
    logger.error({ err, entry }, "Failed to write audit log");
  }
}
