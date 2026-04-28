import {
  pgTable,
  serial,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { stageMasterTable } from "./stage-master";
import { vendorsTable } from "./vendors";

export const stageVendorsTable = pgTable(
  "stage_vendors",
  {
    id: serial("id").primaryKey(),
    stageMasterId: integer("stage_master_id")
      .notNull()
      .references(() => stageMasterTable.id, { onDelete: "cascade" }),
    vendorId: integer("vendor_id")
      .notNull()
      .references(() => vendorsTable.id, { onDelete: "cascade" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("stage_vendors_pair_unique").on(
      table.stageMasterId,
      table.vendorId,
    ),
  ],
);

export const insertStageVendorSchema = createInsertSchema(
  stageVendorsTable,
).omit({ id: true, createdAt: true });
export type InsertStageVendor = z.infer<typeof insertStageVendorSchema>;
export type StageVendor = typeof stageVendorsTable.$inferSelect;
