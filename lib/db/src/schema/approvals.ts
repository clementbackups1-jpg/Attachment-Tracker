import {
  pgTable,
  serial,
  integer,
  text,
  uuid,
  timestamp,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { stagesTable } from "./stages";
import { usersTable } from "./users";

export const approvalActionEnum = pgEnum("approval_action", [
  "approve",
  "return",
  "suggest",
  "submit",
]);

export const approvalsTable = pgTable(
  "approvals",
  {
    id: serial("id").primaryKey(),
    stageId: integer("stage_id")
      .notNull()
      .references(() => stagesTable.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    action: approvalActionEnum("action").notNull(),
    comments: text("comments"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("approvals_stage_idx").on(table.stageId),
    index("approvals_actor_idx").on(table.actorId),
  ],
);

export const insertApprovalSchema = createInsertSchema(approvalsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertApproval = z.infer<typeof insertApprovalSchema>;
export type Approval = typeof approvalsTable.$inferSelect;
