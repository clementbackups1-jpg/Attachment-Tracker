import {
  db,
  stageMasterTable,
  stageFieldsTable,
  vendorsTable,
  stageVendorsTable,
  usersTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { supabaseAdmin, ATTACHMENTS_BUCKET } from "../lib/supabase";

type StageDef = {
  code: string;
  name: string;
  defaultOrder: number;
  vendors: string[];
  fields: string[];
};

const STAGES: StageDef[] = [
  {
    code: "DYEING",
    name: "Dyeing",
    defaultOrder: 1,
    vendors: [
      "UBL",
      "ADWAITH LAKSHMI",
      "PREMIER",
      "THENI GURU KRISHNA",
      "SAIRAM PRINTING",
    ],
    fields: [
      "DC NO",
      "SORT NO",
      "SENT MTRS",
      "INV NO",
      "INV DATE",
      "COLOUR",
      "PPI",
      "GREY PPI",
      "INWARD MTRS",
      "INV QTY",
      "ACTUAL QTY",
      "MTR DIFF",
      "KGS",
      "STANDARD QTY TO BE RECVD",
      "VARIATION BETWEEN STANDARD & ACTUAL",
    ],
  },
  {
    code: "WASHING",
    name: "Washing",
    defaultOrder: 2,
    vendors: ["DENIM BLUESBL", "BLUE CHIP"],
    fields: [
      "VTM DC.NO",
      "VTM DC DATE",
      "DESCRIPTION",
      "BUNDLE",
      "NO OF PCS",
      "UOM",
      "SEND KGS",
      "INVOICE NO.",
      "INVOICE DATE",
      "DC.NO",
      "DATE",
      "RECEIVED KGS",
      "PROCESSING LOSS",
      "PROCESSING LOSS %",
      "BALANCE FABRIC WITH SUPPLIER",
    ],
  },
  {
    code: "QUILTING",
    name: "Quilting",
    defaultOrder: 3,
    vendors: ["SKT", "ON CLOUD", "VITHUN FAB"],
    fields: [
      "VTM DC No",
      "VTM DC Date",
      "Description",
      "Send Mtrs",
      "Invoice No.",
      "Invoice Date",
      "VENDOR DC.No.",
      "DC Date",
      "Recd Mtrs",
      "End Bits & Wastage",
      "End Bits / Wastage in %",
      "Balance Fabric with Supplier",
    ],
  },
];

type FieldType = "text" | "number" | "date" | "textarea";
function inferFieldType(label: string): FieldType {
  const upper = label.toUpperCase();
  if (upper.includes("DATE")) return "date";
  if (
    upper.includes("MTRS") ||
    upper.includes("MTR") ||
    upper.includes("KGS") ||
    upper.includes("QTY") ||
    upper.includes("PPI") ||
    upper.includes("PCS") ||
    upper.includes("BUNDLE") ||
    upper.includes("LOSS") ||
    upper.includes("DIFF") ||
    upper.includes("VARIATION") ||
    upper.includes("BALANCE") ||
    upper.includes("WASTAGE")
  )
    return "number";
  if (upper.includes("DESCRIPTION")) return "textarea";
  return "text";
}

function fieldNameFromLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const DEMO_USERS: Array<{
  email: string;
  password: string;
  name: string;
  role: "superadmin" | "admin" | "alampatti" | "tmills" | "chairman";
}> = [
  {
    email: "superadmin@tmills.local",
    password: "TMills@2026",
    name: "Super Admin",
    role: "superadmin",
  },
  {
    email: "admin@tmills.local",
    password: "TMills@2026",
    name: "Admin",
    role: "admin",
  },
  {
    email: "alampatti@tmills.local",
    password: "TMills@2026",
    name: "Alampatti Operator",
    role: "alampatti",
  },
  {
    email: "tmills@tmills.local",
    password: "TMills@2026",
    name: "TMills Reviewer",
    role: "tmills",
  },
  {
    email: "chairman@tmills.local",
    password: "TMills@2026",
    name: "Chairman",
    role: "chairman",
  },
];

async function ensureStorageBucket() {
  const { data: buckets, error: listErr } =
    await supabaseAdmin.storage.listBuckets();
  if (listErr) throw listErr;
  const exists = buckets?.some((b) => b.name === ATTACHMENTS_BUCKET);
  if (exists) {
    console.log(`bucket ${ATTACHMENTS_BUCKET} already exists`);
    return;
  }
  const { error } = await supabaseAdmin.storage.createBucket(
    ATTACHMENTS_BUCKET,
    {
      public: false,
      fileSizeLimit: 25 * 1024 * 1024,
    },
  );
  if (error) throw error;
  console.log(`created bucket ${ATTACHMENTS_BUCKET}`);
}

async function seedStages() {
  for (const stage of STAGES) {
    const existing = await db
      .select()
      .from(stageMasterTable)
      .where(eq(stageMasterTable.code, stage.code))
      .limit(1);
    let stageId: number;
    if (existing.length > 0) {
      stageId = existing[0]!.id;
    } else {
      const [row] = await db
        .insert(stageMasterTable)
        .values({
          code: stage.code,
          name: stage.name,
          defaultOrder: stage.defaultOrder,
          isActive: true,
        })
        .returning();
      stageId = row!.id;
      console.log(`inserted stage ${stage.code} id=${stageId}`);
    }

    for (let i = 0; i < stage.fields.length; i++) {
      const label = stage.fields[i]!;
      const name = fieldNameFromLabel(label);
      const existingField = await db
        .select()
        .from(stageFieldsTable)
        .where(eq(stageFieldsTable.stageMasterId, stageId))
        .limit(200);
      if (existingField.some((f) => f.fieldName === name)) continue;
      await db.insert(stageFieldsTable).values({
        stageMasterId: stageId,
        fieldName: name,
        fieldLabel: label,
        fieldType: inferFieldType(label),
        isRequired: true,
        displayOrder: i + 1,
      });
    }

    for (const vendorName of stage.vendors) {
      const existingV = await db
        .select()
        .from(vendorsTable)
        .where(eq(vendorsTable.name, vendorName))
        .limit(1);
      let vendorId: number;
      if (existingV.length > 0) {
        vendorId = existingV[0]!.id;
      } else {
        const [v] = await db
          .insert(vendorsTable)
          .values({ name: vendorName, isActive: true })
          .returning();
        vendorId = v!.id;
        console.log(`inserted vendor ${vendorName} id=${vendorId}`);
      }
      const link = await db
        .select()
        .from(stageVendorsTable)
        .where(eq(stageVendorsTable.vendorId, vendorId))
        .limit(50);
      if (!link.some((l) => l.stageMasterId === stageId)) {
        await db.insert(stageVendorsTable).values({
          stageMasterId: stageId,
          vendorId,
          isActive: true,
        });
      }
    }
  }
}

async function seedUsers() {
  for (const user of DEMO_USERS) {
    const existing = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, user.email))
      .limit(1);
    if (existing.length > 0) {
      console.log(`user ${user.email} already exists`);
      continue;
    }

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: user.email,
      password: user.password,
      email_confirm: true,
      user_metadata: { name: user.name, role: user.role },
    });
    if (error) {
      const { data: list } = await supabaseAdmin.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      const found = list?.users.find(
        (u: { email?: string | null }) => u.email === user.email,
      );
      if (!found) throw error;
      await db.insert(usersTable).values({
        supabaseUid: found.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: true,
      });
      console.log(`linked existing supabase user ${user.email}`);
      continue;
    }
    if (!created.user) throw new Error("supabase create returned no user");
    await db.insert(usersTable).values({
      supabaseUid: created.user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: true,
    });
    console.log(`created user ${user.email} (${user.role})`);
  }
}

async function main() {
  console.log("starting seed...");
  await ensureStorageBucket();
  await seedStages();
  await seedUsers();
  console.log("seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error("seed failed:", err);
  process.exit(1);
});
