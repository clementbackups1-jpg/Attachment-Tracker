import {
  pgTable,
  serial,
  text,
  uuid,
  integer,
  numeric,
  timestamp,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const workOrderStatusEnum = pgEnum("work_order_status", [
  "draft",
  "in_progress",
  "completed",
  "cancelled",
]);

export const workOrdersTable = pgTable(
  "work_orders",
  {
    id: serial("id").primaryKey(),
    billNumber: text("bill_number").notNull().unique(),
    materialType: text("material_type").notNull(),
    totalQuantity: numeric("total_quantity", { precision: 12, scale: 2 }),
    totalEstimate: numeric("total_estimate", { precision: 14, scale: 2 }),
    notes: text("notes"),
    status: workOrderStatusEnum("status").notNull().default("in_progress"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    currentStageOrder: integer("current_stage_order").notNull().default(1),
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
    index("work_orders_status_idx").on(table.status),
    index("work_orders_created_at_idx").on(table.createdAt),
    index("work_orders_created_by_idx").on(table.createdBy),
  ],
);

export const insertWorkOrderSchema = createInsertSchema(workOrdersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  closedAt: true,
});
export type InsertWorkOrder = z.infer<typeof insertWorkOrderSchema>;
export type WorkOrder = typeof workOrdersTable.$inferSelect;
