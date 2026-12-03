import { createHash, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  SupportAttachmentMeta,
  SupportCategory,
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from "@/lib/support/constants";

import {
  inspectSupportMediaBytes,
  sanitizeSupportFilename,
  validateSupportAttachmentFiles,
} from "@/lib/support/validation";
import { reply } from "@/server/role-access";

export { noStoreHeaders, reply } from "@/server/role-access";

export const SUPPORT_ATTACHMENTS_BUCKET = "support-attachments";
export const MAX_SUPPORT_JSON_BYTES = 64 * 1024;
export const MAX_SUPPORT_MULTIPART_BYTES = 17 * 1024 * 1024;

export function hashGuestSupportToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyGuestSupportToken(token: string, expectedHash: string | null | undefined): boolean {
  if (!token || !expectedHash) return false;
  const actual = Buffer.from(hashGuestSupportToken(token), "utf8");
  const expected = Buffer.from(expectedHash, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export { readBoundedBody } from "@/server/bounded-body";

export function mapSupportTicketRow(row: Record<string, unknown>): SupportTicketRecord {
  const rawAttachments = row.attachments;
  const attachments: SupportAttachmentMeta[] = Array.isArray(rawAttachments)
    ? (rawAttachments as Record<string, unknown>[]).map((item) => ({
        storagePath: String(item?.storagePath ?? item?.storage_path ?? ""),
        fileName: String(item?.fileName ?? item?.file_name ?? "attachment"),
        fileSize: Number(item?.fileSize ?? item?.file_size ?? 0),
        mimeType: String(item?.mimeType ?? item?.mime_type ?? "application/octet-stream"),
      }))
    : [];

  return {
    id: String(row.id ?? ""),
    ticketNumber: String(row.ticket_number ?? row.ticketNumber ?? ""),
    userId: (row.user_id ?? row.userId ?? null) as string | null,
    requesterName: String(row.requester_name ?? row.requesterName ?? ""),
    requesterEmail: String(row.requester_email ?? row.requesterEmail ?? ""),
    requesterRole: String(row.requester_role ?? row.requesterRole ?? "guest"),
    category: (row.category ?? "other") as SupportCategory,
    subject: String(row.subject ?? ""),
    description: String(row.description ?? ""),
    relatedListingId: (row.related_listing_id ?? row.relatedListingId ?? null) as string | null,
    attachments,
    status: (row.status ?? "open") as SupportTicketStatus,
    priority: (row.priority ?? "normal") as SupportTicketPriority,
    reportedLandlordId: (row.reported_landlord_id ?? row.reportedLandlordId ?? null) as string | null,
    reportedLandlordName: (row.reported_landlord_name ?? row.reportedLandlordName ?? null) as string | null,
    landlordInquiryNote: (row.landlord_inquiry_note ?? row.landlordInquiryNote ?? null) as string | null,
    landlordInquirySentAt: (row.landlord_inquiry_sent_at ?? row.landlordInquirySentAt ?? null) as string | null,
    landlordResponse: (row.landlord_response ?? row.landlordResponse ?? null) as string | null,
    landlordRespondedAt: (row.landlord_responded_at ?? row.landlordRespondedAt ?? null) as string | null,
    supportResolutionNote: (row.support_resolution_note ?? row.supportResolutionNote ?? null) as string | null,
    adminResponse: (row.admin_response ?? row.adminResponse ?? null) as string | null,
    assignedAdminId: (row.assigned_admin_id ?? row.assignedAdminId ?? null) as string | null,
    assignedAdminName: (row.assigned_admin_name ?? row.assignedAdminName ?? null) as string | null,
    resolvedAt: (row.resolved_at ?? row.resolvedAt ?? null) as string | null,
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? ""),
  };
}

export async function cleanupSupportUploads(paths: readonly string[]): Promise<void> {
  if (!paths || paths.length === 0) return;
  try {
    const admin = createAdminClient();
    await admin.storage.from(SUPPORT_ATTACHMENTS_BUCKET).remove([...paths]);
  } catch {
    // Best-effort cleanup on failure; errors suppressed
  }
}

function getFileExtension(mimeType: string, filename: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "application/pdf":
      return "pdf";
    default: {
      const match = filename.match(/\.([0-9a-z]+)$/i);
      return match ? match[1].toLowerCase() : "bin";
    }
  }
}

export async function prepareSupportAttachments(files: File[]) {
  const fileBuffers: Uint8Array[] = [];
  if (files.length > 0) {
    const fileMeta = files.map((f) => ({ name: f.name, type: f.type, size: f.size }));
    const filesError = validateSupportAttachmentFiles(fileMeta);
    if (filesError) {
      return { response: reply({ error: filesError, errors: { attachments: filesError } }, 400) };
    }

    for (const file of files) {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const inspectedMime = inspectSupportMediaBytes(file.type, bytes);
      if (!inspectedMime) {
        return {
          response: reply({
            error: `File "${sanitizeSupportFilename(file.name)}" does not match its declared format.`,
            errors: { attachments: "Invalid file format." },
          }, 400),
        };
      }
      fileBuffers.push(bytes);
    }
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { response: reply({ error: "Support service is temporarily unavailable. Please try again later." }, 503) };
  }

  let adminClient: ReturnType<typeof createAdminClient>;
  try {
    adminClient = createAdminClient();
  } catch {
    return { response: reply({ error: "Support service is temporarily unavailable. Please try again later." }, 503) };
  }

  const ticketId = crypto.randomUUID();
  const uploadedPaths: string[] = [];
  const attachmentsMeta: SupportAttachmentMeta[] = [];

  if (files.length > 0) {
    const prepared = files.map((file, i) => ({
      file,
      bytes: fileBuffers[i],
      storagePath: `${ticketId}/${crypto.randomUUID()}.${getFileExtension(file.type, file.name)}`,
    }));

    const results = await Promise.all(
      prepared.map(async ({ file, bytes, storagePath }) => {
        try {
          const { error: uploadError } = await adminClient.storage
            .from(SUPPORT_ATTACHMENTS_BUCKET)
            .upload(storagePath, bytes, {
              contentType: file.type,
              upsert: false,
            });
          return { file, storagePath, uploadError };
        } catch (err) {
          return { file, storagePath, uploadError: err ?? new Error("Upload failed") };
        }
      }),
    );

    for (const res of results) {
      if (!res.uploadError) {
        uploadedPaths.push(res.storagePath);
        attachmentsMeta.push({
          storagePath: res.storagePath,
          fileName: sanitizeSupportFilename(res.file.name),
          fileSize: res.file.size,
          mimeType: res.file.type,
        });
      }
    }

    if (results.some((res) => res.uploadError)) {
      await cleanupSupportUploads(uploadedPaths);
      return { response: reply({ error: "Failed to upload attachments. Please retry." }, 503) };
    }
  }

  return { adminClient, ticketId, uploadedPaths, attachmentsMeta };
}
