import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  pgEnum,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { stageMasterTable } from "./stage-master";

export const fieldTypeEnum = pgEnum("field_type", [
  "text",
  "number",
  "date",
  "select",
  "multiselect",
  "textarea",
  "boolean",
]);

export const stageFieldsTable = pgTable(
  "stage_fields",
  {
    id: serial("id").primaryKey(),
    stageMasterId: integer("stage_master_id")
      .notNull()
      .references(() => stageMasterTable.id, { onDelete: "cascade" }),
    fieldName: text("field_name").notNull(),
    fieldLabel: text("field_label").notNull(),
    fieldType: fieldTypeEnum("field_type").notNull(),
    isRequired: boolean("is_required").notNull().default(false),
    options: text("options").array(),
    displayOrder: integer("display_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("stage_fields_stage_field_unique").on(
      table.stageMasterId,
      table.fieldName,
    ),
    index("stage_fields_stage_master_idx").on(table.stageMasterId),
  ],
);

export const insertStageFieldSchema = createInsertSchema(
  stageFieldsTable,
).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertStageField = z.infer<typeof insertStageFieldSchema>;
export type StageField = typeof stageFieldsTable.$inferSelect;
