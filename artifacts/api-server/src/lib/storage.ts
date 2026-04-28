import { ATTACHMENTS_BUCKET, supabaseAdmin } from "./supabase";

export function attachmentPath(
  workOrderId: number,
  stageId: number,
  fileName: string,
): string {
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, "_");
  const stamp = Date.now();
  return `work_order/${workOrderId}/stage/${stageId}/${stamp}_${safe}`;
}

export async function uploadAttachment(
  path: string,
  buffer: Buffer,
  mimeType: string | undefined,
): Promise<void> {
  const { error } = await supabaseAdmin.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(path, buffer, {
      contentType: mimeType ?? "application/octet-stream",
      upsert: false,
    });
  if (error) throw error;
}

export async function signAttachmentUrl(
  path: string,
  expiresInSeconds = 3600,
): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error || !data) return null;
  return data.signedUrl;
}

export async function removeAttachmentObject(path: string): Promise<void> {
  await supabaseAdmin.storage.from(ATTACHMENTS_BUCKET).remove([path]);
}
