# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/api-server run seed` — seed TMills stages, vendors, fields, demo users
- `pnpm --filter @workspace/api-server run enable-rls` — enable RLS on all tables (one-shot)

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## TMills Backend (artifacts/api-server)

Multi-stage textile bill workflow: Dyeing → Washing → Quilting. Backed by external Supabase project `TMillsV2`.

- **Database**: 10 Drizzle tables — users, vendors, stage_master, stage_fields, stage_vendors, work_orders, stages, approvals, attachments, logs. GIN index on `stages.values_json`, unique `(work_order_id, stage_order)`, btree on status/vendor/created_at.
- **Auth**: Supabase Auth. JWTs verified with JWKS (ES256) plus HS256 fallback, with issuer + audience checks. `requireAuth` middleware loads the linked `users` row and attaches `req.user` and `req.supabaseUid`. `requireRole(...roles)` for role gating.
- **Storage**: Private bucket `tmills-attachments`, path `work_order/{id}/stage/{id}/{ts}_{file}`. Server-side upload via service role; clients receive short-TTL signed URLs.
- **Routes** (all under `/api`): `/auth/login`, `/auth/me`, `/auth/logout`; `/users` (superadmin) — DELETE bans the linked Supabase Auth user; `/vendors` (admin); `/stages-master` + nested `/fields` and `/vendors`; `/bills` list/create/detail with cursor pagination; `/stages/:id` patch + `/stages/:id/action` (submit/return/suggest/approve); `/stages/:id/attachments`, `/attachments/:id`, `/attachments/:id/signed-url` (mints fresh short-TTL URL); `/analytics/{summary,timeseries,vendors,stages,recent-activity}` accepting `from`/`to`/`vendorId`/`stageId` and returning aging metrics (>20-day `agingCount`/`agingBills`, `oldestPendingDays`, per-stage breakdown, approved/returned counts); `/logs`.
- **Authorization**: object-level predicates live in `src/lib/authz.ts` and run on every bill/stage/attachment read and mutation. Bill scope: alampatti sees own; tmills sees bills with at least one stage in the review queue; chairman sees bills with approved/completed stages; admin/superadmin see everything. Stage scope (also applied to bill-detail responses): chairman sees approved/completed only; tmills sees queue (pending/in-progress/submitted/suggested/returned); alampatti sees own bills' stages. Mutation: chairman is read-only; only tmills/admin/superadmin can approve/return/suggest. Analytics aggregates are restricted to chairman/admin/superadmin. These checks are the primary in-band guard since the API uses the Supabase service-role key.
- **RLS**: all 10 tables have RLS enabled and forced as a defense-in-depth safety net for any direct anon/JWT client. Helper SQL functions `current_app_role()`, `current_app_user_id()`, plus SECURITY DEFINER membership helpers (`bill_has_stage_status`, `stage_owned_by_app_user`, `stage_status`, `bill_owner`) keep the policies non-recursive even with the work_orders↔stages relationship. Policies mirror the API authz: superadmin/admin full read+write on config and read-all on operational; alampatti reads/inserts only own bills (and stages/attachments/approvals on those bills); tmills reads only stages and joined approvals/attachments in the review queue (pending/in-progress/submitted/suggested/returned) plus bills that have such stages; chairman reads only approved/completed stages and joined approvals/attachments plus bills that have such stages; logs are superadmin-only.
- **Workflow integrity**: stage actions enforce legal transitions (no replay on `approved/completed`), require `nextVendorId` on approve into a next stage, and validate vendors against active `stage_vendors` mappings.
- **Audit**: every mutating endpoint writes to `logs` via `audit()`.
- **OpenAPI**: source of truth at `lib/api-spec/openapi.yaml`; orval generates `@workspace/api-zod` (server-side validation) and `@workspace/api-client-react` (frontend hooks).
- **Demo users** (password `TMills@2026`): `superadmin@tmills.local`, `admin@tmills.local`, `alampatti@tmills.local`, `tmills@tmills.local`, `chairman@tmills.local`.
