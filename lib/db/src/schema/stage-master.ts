import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const stageMasterTable = pgTable(
  "stage_master",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    defaultOrder: integer("default_order").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [uniqueIndex("stage_master_code_unique").on(table.code)],
);

export const insertStageMasterSchema = createInsertSchema(
  stageMasterTable,
).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertStageMaster = z.infer<typeof insertStageMasterSchema>;
export type StageMaster = typeof stageMasterTable.$inferSelect;
