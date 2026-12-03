import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateSupportSubmission,
} from "@/lib/support/validation";
import { supportTicketsLimiter } from "@/server/api-limiters";
import { getClientIp } from "@/server/rate-limit";
import {
  cleanupSupportUploads,
  hashGuestSupportToken,
  MAX_SUPPORT_JSON_BYTES,
  MAX_SUPPORT_MULTIPART_BYTES,
  mapSupportTicketRow,
  prepareSupportAttachments,
  reply,
} from "@/server/support-api";
import { readBoundedFormData, readBoundedJson } from "@/server/bounded-body";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return reply({ error: "Sign in to view your support tickets." }, 401);
  }

  const expectedUserId = request.headers.get("x-expected-user-id");
  if (expectedUserId && expectedUserId !== user.id) {
    return reply({ error: "Your account changed. Please refresh and try again." }, 409);
  }

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const limit =
    limitParam && /^\d+$/.test(limitParam)
      ? Math.min(Math.max(1, Number(limitParam)), 50)
      : 50;

  const [ticketsData, landlordComplaintsData] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(limit),
    supabase
      .from("support_tickets")
      .select(
        "id,ticket_number,category,subject,related_listing_id,status,priority,reported_landlord_id,landlord_inquiry_note,landlord_inquiry_sent_at,landlord_response,landlord_responded_at,created_at,updated_at",
      )
      .eq("reported_landlord_id", user.id)
      .eq("status", "awaiting_landlord")
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);

  if (ticketsData.error) {
    return reply({ error: "Could not load support tickets." }, 503);
  }

  const tickets = (ticketsData.data ?? []).map(mapSupportTicketRow);
  if (landlordComplaintsData.error) {
    return reply({
      tickets,
      awaitingLandlordComplaints: [],
      landlordComplaintsError: "Could not load complaints awaiting your response.",
    }, 200);
  }

  const awaitingLandlordComplaints = (landlordComplaintsData.data ?? []).map((row) => ({
    ...mapSupportTicketRow(row),
    supportResolutionNote: null,
    adminResponse: null,
  }));
  return reply({ tickets, awaitingLandlordComplaints }, 200);
}

export async function POST(request: Request) {
  // Check client IP fail-closed before reading or buffering any request body
  const ip = getClientIp(request);
  if (!ip) {
    return reply(
      { error: "Too many support requests. Please wait before trying again." },
      429,
      { "Retry-After": "60" },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  const isMultipart = contentType.includes("multipart/form-data");
  let rawFields: Record<string, unknown> = {};
  const files: File[] = [];
  const tooLarge = () => reply({ error: "Request body exceeds the allowed size limit." }, 413);

  if (isMultipart) {
    const parsed = await readBoundedFormData(request, MAX_SUPPORT_MULTIPART_BYTES);
    if (!parsed.ok) {
      return parsed.reason === "too_large"
        ? tooLarge()
        : reply({ error: "Invalid form data submission." }, 400);
    }
    for (const [key, val] of parsed.form.entries()) {
      if (key === "attachments") {
        if (val instanceof File && val.size > 0) {
          files.push(val);
        }
      } else if (typeof val === "string") {
        rawFields[key] = val;
      }
    }
  } else {
    const parsed = await readBoundedJson(request, MAX_SUPPORT_JSON_BYTES);
    if (!parsed.ok && parsed.reason === "too_large") return tooLarge();
    if (!parsed.ok || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
      return reply({ error: "Invalid JSON request body." }, 400);
    }
    rawFields = parsed.data as Record<string, unknown>;
  }

  // 1. Honeypot check
  const website = rawFields.website;
  if (website !== undefined && website !== null && String(website).trim() !== "") {
    return reply({ error: "Invalid submission." }, 400);
  }

  // 2. Rate limiter
  const actorKey =
    typeof rawFields.requesterEmail === "string" && rawFields.requesterEmail.trim()
      ? rawFields.requesterEmail.trim().toLowerCase()
      : ip;

  const { allowed, retryAfterSeconds } = supportTicketsLimiter.checkDetailed(request, actorKey);
  if (!allowed) {
    return reply(
      { error: "Too many support requests. Please wait before trying again.", retryAfterSeconds },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  // 4. Session & x-expected-user-id check
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const expectedUserId = request.headers.get("x-expected-user-id");
    if (expectedUserId && expectedUserId !== user.id) {
      return reply({ error: "Your account changed. Please refresh and try again." }, 409);
    }
  }

  // 5. Payload validation
  const operationId =
    typeof rawFields.operationId === "string" && rawFields.operationId.trim()
      ? rawFields.operationId.trim()
      : crypto.randomUUID();

  if (!isValidUuid(operationId)) {
    return reply(
      {
        error: "Invalid request id.",
        errors: { operationId: "Operation ID must be a valid UUID." },
      },
      422,
    );
  }

  const validation = validateSupportSubmission({
    operationId,
    requesterName: rawFields.requesterName,
    requesterEmail: rawFields.requesterEmail,
    category: rawFields.category,
    subject: rawFields.subject,
    description: rawFields.description,
    relatedListingId: rawFields.relatedListingId,
  });

  if (!validation.ok) {
    return reply({ error: validation.message, errors: validation.errors }, 422);
  }

  const submission = await prepareSupportAttachments(files);
  if (submission.response) return submission.response;
  const { adminClient, ticketId, uploadedPaths, attachmentsMeta } = submission;

  // Generate one-time cryptographic status lookup token for guest submissions
  const guestToken = user ? null : randomBytes(24).toString("base64url");
  const guestTokenHash = guestToken ? hashGuestSupportToken(guestToken) : null;

  // 8. Invoke service-role-restricted submit_support_ticket RPC
  const { data, error: rpcError } = await adminClient.rpc("submit_support_ticket", {
    p_operation_id: validation.value.operationId,
    p_requester_name: validation.value.requesterName,
    p_requester_email: validation.value.requesterEmail,
    p_category: validation.value.category,
    p_subject: validation.value.subject,
    p_description: validation.value.description,
    p_related_listing_id: validation.value.relatedListingId,
    p_attachments: attachmentsMeta,
    p_ticket_id: ticketId,
    p_user_id: user?.id ?? null,
    p_guest_token_hash: guestTokenHash,
  });

  if (rpcError) {
    const isDeterministicRejection =
      rpcError.code === "23505" || rpcError.code === "22023" || rpcError.code === "42501";

    if (isDeterministicRejection) {
      await cleanupSupportUploads(uploadedPaths);
    } else if (uploadedPaths.length > 0) {
      // Reconcile operationId before cleanup: never delete files referenced by a committed ticket
      try {
        const { data: existing, error: reconcileError } = await adminClient
          .from("support_tickets")
          .select("id")
          .eq("operation_id", validation.value.operationId)
          .maybeSingle();

        if (!reconcileError && (!existing || existing.id !== ticketId)) {
          await cleanupSupportUploads(uploadedPaths);
        }
      } catch {
        // Preserve uploads when reconciliation outcome is uncertain
      }
    }

    if (rpcError.code === "23505") {
      return reply({ error: "Operation ID already used for a different request." }, 409);
    }
    if (rpcError.code === "22023") {
      return reply({ error: "Invalid support ticket payload." }, 400);
    }
    return reply({ error: "Could not submit support ticket. Please try again." }, 503);
  }

  const result = (data ?? {}) as Record<string, unknown>;
  const isReplay = result.replayed === true;
  if (isReplay && uploadedPaths.length > 0) {
    // Discard retry's newly uploaded objects because the replayed ticket keeps its original files
    await cleanupSupportUploads(uploadedPaths);
  }

  return reply(
    {
      ticket: data,
      ...(!isReplay && guestToken ? { guestToken } : {}),
    },
    isReplay ? 200 : 201,
  );
}
