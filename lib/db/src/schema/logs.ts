import {
  pgTable,
  serial,
  text,
  uuid,
  integer,
  jsonb,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const logsTable = pgTable(
  "logs",
  {
    id: serial("id").primaryKey(),
    actorId: uuid("actor_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    workOrderId: integer("work_order_id"),
    stageId: integer("stage_id"),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("logs_created_at_idx").on(table.createdAt),
    index("logs_actor_idx").on(table.actorId),
    index("logs_entity_idx").on(table.entity, table.entityId),
    index("logs_work_order_idx").on(table.workOrderId),
  ],
);

export const insertLogSchema = createInsertSchema(logsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertLog = z.infer<typeof insertLogSchema>;
export type Log = typeof logsTable.$inferSelect;
