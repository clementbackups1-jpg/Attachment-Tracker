import {
  pgTable,
  serial,
  integer,
  numeric,
  timestamp,
  jsonb,
  pgEnum,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { workOrdersTable } from "./work-orders";
import { stageMasterTable } from "./stage-master";
import { vendorsTable } from "./vendors";

export const stageStatusEnum = pgEnum("stage_status", [
  "pending",
  "in_progress",
  "submitted",
  "approved",
  "returned",
  "suggested",
  "completed",
]);

export const stagesTable = pgTable(
  "stages",
  {
    id: serial("id").primaryKey(),
    workOrderId: integer("work_order_id")
      .notNull()
      .references(() => workOrdersTable.id, { onDelete: "cascade" }),
    stageMasterId: integer("stage_master_id")
      .notNull()
      .references(() => stageMasterTable.id, { onDelete: "restrict" }),
    stageOrder: integer("stage_order").notNull(),
    assignedVendorId: integer("assigned_vendor_id").references(
      () => vendorsTable.id,
      { onDelete: "set null" },
    ),
    currentVendorId: integer("current_vendor_id").references(
      () => vendorsTable.id,
      { onDelete: "set null" },
    ),
    quantity: numeric("quantity", { precision: 12, scale: 2 }),
    amount: numeric("amount", { precision: 14, scale: 2 }),
    status: stageStatusEnum("status").notNull().default("pending"),
    valuesJson: jsonb("values_json").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("stages_work_order_order_unique").on(
      table.workOrderId,
      table.stageOrder,
    ),
    index("stages_work_order_idx").on(table.workOrderId, table.stageMasterId),
    index("stages_status_idx").on(table.status),
    index("stages_current_vendor_idx").on(table.currentVendorId),
    index("stages_created_at_idx").on(table.createdAt),
    index("stages_values_json_gin").using("gin", sql`${table.valuesJson}`),
  ],
);

export const insertStageSchema = createInsertSchema(stagesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  closedAt: true,
});
export type InsertStage = z.infer<typeof insertStageSchema>;
export type Stage = typeof stagesTable.$inferSelect;
