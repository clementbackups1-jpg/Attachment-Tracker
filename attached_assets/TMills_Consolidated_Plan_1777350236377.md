# TMills – Consolidated Project Plan

---

## 1. App Overview

**TMills** is a bill and workflow management system for multi-stage textile operations. A single work order flows through three processing stages in sequence:

> **Dyeing (Colour Scheme Dept.) → Washing (Washing Dept.) → Quilting/Stitching (Stitching Dept.)**

The system connects four user roles — Alampatti (bill entry), TMills (approver), Chairman (executive oversight), and Superadmin/Admin (system configuration) — across web and mobile interfaces backed by Supabase + Next.js.

---

## 2. Roles & Responsibilities

| Role | Primary Responsibility |
|---|---|
| **Superadmin** | Full system control: users, stages, fields, vendors, audit |
| **Admin** | Subset of superadmin; configures stages/fields/vendors |
| **Alampatti** | Enters bills, uploads attachments, resubmits on suggestion/return |
| **TMills** | Reviews and acts on bills (Approve / Suggest / Return) |
| **Chairman** | Optional intermediate or final approval; executive dashboards |

---

## 3. Stage Configuration (Current Data)

### 3.1 Dyeing — Colour Scheme Department

**Vendors:**

| S.No | Vendor Name |
|---|---|
| 1 | UBL |
| 2 | ADWAITH LAKSHMI |
| 3 | PREMIER |
| 4 | THENI GURU KRISHNA |
| 5 | SAIRAM PRINTING |

**Required Fields (Bill Entry Form):**

| # | Field Name |
|---|---|
| 1 | DC NO |
| 2 | SORT NO |
| 3 | SENT MTRS |
| 4 | INV NO |
| 5 | INV DATE |
| 6 | COLOUR |
| 7 | PPI |
| 8 | GREY PPI |
| 9 | INWARD MTRS |
| 10 | INV QTY |
| 11 | ACTUAL QTY |
| 12 | MTR DIFF |
| 13 | KGS |
| 14 | STANDARD QTY TO BE RECVD |
| 15 | VARIATION BETWEEN STANDARD & ACTUAL |
| 16 | PERCENTAGE OF VARIATION |

---

### 3.2 Washing — Washing Department

**Vendors:**

| S.No | Vendor Name |
|---|---|
| 1 | DENIM BLUESBL |
| 2 | BLUE CHIP |

**Required Fields (Bill Entry Form):**

| # | Field Name |
|---|---|
| 1 | VTM DC.NO |
| 2 | VTM DC DATE |
| 3 | DESCRIPTION |
| 4 | BUNDLE |
| 5 | NO OF PCS |
| 6 | UOM |
| 7 | SEND KGS |
| 8 | INVOICE NO. |
| 9 | INVOICE DATE |
| 10 | DC.NO |
| 11 | DATE |
| 12 | RECEIVED KGS |
| 13 | PROCESSING LOSS |
| 14 | PROCESSING LOSS % |
| 15 | BALANCE FABRIC WITH SUPPLIER |

---

### 3.3 Quilting — Stitching Department

**Vendors:**

| S.No | Vendor Name |
|---|---|
| 1 | SKT |
| 2 | ON CLOUD |
| 3 | VITHUN FAB |

**Required Fields (Bill Entry Form):**

| # | Field Name |
|---|---|
| 1 | VTM DC No |
| 2 | VTM DC Date |
| 3 | Description |
| 4 | Send Mtrs |
| 5 | Invoice No. |
| 6 | Invoice Date |
| 7 | VENDOR DC.No. |
| 8 | DC Date |
| 9 | Recd Mtrs |
| 10 | End Bits & Wastage |
| 11 | End Bits / Wastage in % |
| 12 | Balance Fabric with Supplier |

---

## 4. Core Features

### 4.1 Bill Entry & Management
- Enter new bills per stage with dynamic, stage-specific fields (sourced from `Stage_Fields` table)
- Vendor selection restricted to active vendors for that stage
- File attachments: bills, delivery notes, invoices
- Auto-save draft every 30 seconds
- Automatic calculation of inspection days with visual aging indicators
- Real-time `current_vendor_id` tracking shows which vendor holds the product at any moment

### 4.2 Multi-Level Approval Workflow
Each stage supports three actions by TMills (and optionally Chairman):

| Action | Status Set | Follow-up |
|---|---|---|
| ✅ Approve | Approved | Moves to next stage; `current_vendor_id` updated |
| ✏️ Suggest Modification | Suggested | Comments mandatory; Alampatti notified to edit & resubmit |
| ❌ Return | Returned | Comments mandatory; bill sent back entirely |

- Bulk operations supported for processing multiple bills at once
- Optional Chairman review at any intermediate stage or only at final stage

### 4.3 Continuous Multi-Stage Workflow
- Work order flows: `Dyeing → Washing → Quilting`
- Status lifecycle per stage: `Pending → In Progress → Suggested / Returned → Approved → Closed`
- `current_vendor_id` updated at each transition
- Escalation notifications triggered for stages delayed beyond threshold
- Final stage closure triggers: work order marked Closed, payment hooks, attachment archival, audit log finalization

### 4.4 Dynamic Stage & Vendor Configuration (Admin)
- Add / edit / remove required fields per stage at any time — forms update instantly
- Add / edit / remove vendors per stage; activate or deactivate without deletion
- Add new stages or reorder existing stages — system adjusts workflow automatically
- No redeployment required for any configuration change

### 4.5 Dashboards & Reporting

| Role | Key Metrics |
|---|---|
| **Superadmin** | User activity, stage & vendor configuration state, audit trail |
| **TMills** | Pending approvals by stage, aging alerts (>20 days), vendor-wise workload, stage-wise funds |
| **Alampatti** | Bills entered, in-progress, waiting for resubmission |
| **Chairman** | Financial summaries, aging trends, pending approvals, strategic KPIs |

All dashboards include: stage-wise / vendor-wise / work-order-wise summaries, aging alerts, drill-down capability, and historical analysis.

### 4.6 Administrative Control Center
- Full user CRUD: create, update, disable, assign roles, assign mills
- Configurable workflow rules, approval thresholds, notification settings
- Complete append-only audit trail of all user actions, stage updates, and bill changes
- Optional email/SMS verification for sensitive actions

---

## 5. Database Schema

### Core Tables

| Table | Purpose |
|---|---|
| `users` | All roles: id, name, role (ENUM), email, password_hash, is_active, timestamps |
| `work_orders` | Work order header: material_type, total_quantity, total_estimate, status (Pending/In Progress/Closed) |
| `stage_master` | Stage definitions: Dyeing, Washing, Quilting with default_order |
| `stage_fields` | Dynamic field definitions per stage: field_name, field_type (Text/Number/Date/Dropdown/File), is_required, display_order |
| `vendors` | Vendor master: name, contact, gst_no, address |
| `stage_vendors` | Stage ↔ Vendor mapping with is_active toggle |
| `stages` | Stage entry per work order: assigned_vendor_id, current_vendor_id, amount, quantity, status, values_json (JSONB for dynamic field values) |
| `approvals` | Approval log: stage_id, approved_by, action (Approve/Suggest/Return), comments, timestamp |
| `attachments` | File references: stage_id, file_path (Supabase Storage), uploaded_by |
| `logs` | Append-only audit trail: user_id, action, entity, entity_id, timestamp |

**Key design decisions:**
- Dynamic field values stored in `stages.values_json` (JSONB) with GIN index; schema enforced via `stage_fields` + Zod validation
- RLS policies on every table: role + mill/tenant scoped
- Composite index on `(work_order_id, stage_id)` for fast stage queries
- Supabase Storage bucket structure: `attachments/work_order/{id}/stage/{id}/`

---

## 6. API Endpoints

### User Management (Superadmin)
- `POST /users` — Create user
- `GET /users` — List all users
- `PUT /users/:id` — Update info / roles
- `DELETE /users/:id` — Disable user

### Bills / Work Orders
- `POST /bills` — Create bill, assign stage, set `current_vendor_id`
- `GET /bills/:id` — Full bill detail with stage info and attachments
- `GET /bills?stage=X&vendor=Y&status=Z` — Filtered list

### Stage Actions
- `POST /stages/:id/action` — Approve / Suggest / Return
  - Body: `{ action, comments, updated_fields }`
  - Response: updated stage status + `current_vendor_id`
- `GET /stages/:id/current` — Current vendor, status, field values

### Dynamic Configuration (Admin/Superadmin)
- `GET|POST /stages/:id/fields` — List or add fields
- `PUT|DELETE /fields/:id` — Update or remove a field
- `GET|POST /stages/:id/vendors` — List or add vendors
- `PUT|DELETE /stage_vendors/:id` — Update or remove a stage vendor

### Dashboards
- `GET /dashboard/work-orders?role=TMills|Chairman`
- `GET /dashboard/vendor-tracking`
- `GET /dashboard/stage-wise-summary`

---

## 7. Pages & Navigation Flow

### Superadmin / Admin Pages
| Route | Page |
|---|---|
| `/login` | Auth + role detection |
| `/dashboard` | System stats overview |
| `/users` | User CRUD + role assignment |
| `/config/stages` | Stage master CRUD + ordering |
| `/config/stages/:id/fields` | Dynamic field management per stage |
| `/config/vendors` | Vendor master CRUD |
| `/config/stages/:id/vendors` | Stage-vendor mapping + active/inactive |
| `/logs` | Audit trail |

### Alampatti Pages
| Route | Page |
|---|---|
| `/dashboard` | Bills by status |
| `/bills/new` | New bill entry (dynamic form) |
| `/bills/:id/edit` | Edit suggested/returned bill |
| `/bills/:id` | Bill status + current vendor tracking |

### TMills Pages
| Route | Page |
|---|---|
| `/dashboard` | Pending approvals + aging |
| `/review/:stageId` | Bill review: fields, attachments, vendor |
| `/review/:stageId/action` | Approve / Suggest / Return panel |
| `/reports/stages` | Stage-wise summary |
| `/reports/vendors` | Vendor tracking + workload |

### Chairman Pages
| Route | Page |
|---|---|
| `/dashboard` | Executive view (mobile-friendly) |
| `/bills/:id` | Bill view + approval |
| `/reports/financial` | Financial summaries + aging trends |

### Navigation Flow
```
Login → Role Detection
  ├── Admin     → Admin Dashboard → Manage Users / Stages / Fields / Vendors
  ├── Alampatti → Bill Dashboard → New Bill → [Suggested?] → Edit & Resubmit
  ├── TMills    → TMills Dashboard → Bill Review
  │                  ├── Approve   → Next Stage Assigned → Repeat
  │                  ├── Suggest   → Alampatti notified → Resubmit
  │                  └── Return    → Alampatti notified → Resubmit
  └── Chairman  → Executive Dashboard → Final Approval → Work Order Closed
```

---

## 8. Workflow Logic (Step-by-Step)

1. **Bill Entry** — Alampatti selects stage, selects active vendor, fills dynamic fields, uploads attachments. `current_vendor_id` set. Status → `Pending`.
2. **TMills Review** — Bill appears in TMills dashboard. Reviewer opens bill, sees all fields and attachments.
3. **Action Taken:**
   - **Approve** → status = `Approved`; if more stages remain, next stage created with new vendor assigned, `current_vendor_id` updated. If final stage, triggers closure flow.
   - **Suggest** → status = `Suggested`; mandatory comments sent to Alampatti for edits; bill re-enters review after resubmission.
   - **Return** → status = `Returned`; mandatory comments; bill returned entirely.
4. **Optional Chairman** — Chairman may review at any intermediate stage or only at final. Can approve or comment.
5. **Work Order Closure** — All stages approved → `work_order.status = Closed` → payment hooks triggered → attachments archived → audit log finalized.

---

## 9. Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js (App Router, React 18, TypeScript), Tailwind CSS, shadcn/ui |
| **Forms** | React Hook Form + Zod (schemas derived dynamically from `Stage_Fields`) |
| **Charts** | Recharts / Chart.js |
| **Backend** | Next.js Route Handlers + Server Actions |
| **Database** | PostgreSQL via Supabase (RLS-enabled) |
| **Dynamic fields** | JSONB column (`values_json`) + GIN index |
| **Auth** | Supabase Auth (email/password + optional OTP); secure cookie sessions |
| **Storage** | Supabase Storage with signed URLs (short TTL) |
| **Realtime** | Supabase Realtime on `stages` + `approvals` tables |
| **Migrations** | SQL-first via Supabase CLI |
| **Background jobs** | Supabase Edge Functions (aging checks, escalation rules) |
| **Deployment** | Vercel (frontend + API) + Supabase (DB / Auth / Storage) |
| **Testing** | Vitest + React Testing Library (unit), Playwright (e2e) |
| **CI/CD** | GitHub Actions → Vercel + Supabase |
| **Mobile (Chairman)** | Phase 1: PWA via Next.js; Phase 2: React Native (Expo) |

---

## 10. Style Guidelines

| Token | Value |
|---|---|
| Primary color | Vibrant teal — `#008080` |
| Background | Light teal — `#E0F8F7` |
| Accent | Muted dark green — `#4F7942` |
| Font | Inter (sans-serif) — headlines + body |

---

## 11. Non-Functional Requirements

| Concern | Requirement |
|---|---|
| **Scalability** | Handle thousands of concurrent bills/stages |
| **Real-time** | Stage status, vendor tracking, dashboards via Supabase Realtime |
| **Security** | RBAC at app layer + fine-grained RLS in Postgres; HTTPS; secure cookies; audit trail |
| **Flexibility** | Admin changes fields/vendors without redeployment |
| **Reliability** | 30-second auto-save; error handling; failed-submission notifications |
| **Auditability** | Append-only logs; Postgres triggers on critical mutations |
| **Performance** | Composite + GIN indexes; cursor-based pagination; storage size limits |
| **Mobile** | Responsive web (PWA) for Chairman; optional native app in Phase 2 |

---

## 12. Phased Delivery Recommendation

| Phase | Scope |
|---|---|
| **Phase 1 — Core** | Auth + roles, bill entry (all 3 stages with current field/vendor data), Approve/Suggest/Return workflow, basic dashboards, audit logs |
| **Phase 2 — Admin Config** | Dynamic field management UI, vendor management UI, stage reordering |
| **Phase 3 — Dashboards & Reports** | Role-based analytics, aging alerts, vendor tracking table, drill-down |
| **Phase 4 — Chairman & Bulk** | Chairman approval flow, bulk actions, escalation rules, payment hooks |
| **Phase 5 — Mobile** | Chairman PWA hardening; optional React Native app |
