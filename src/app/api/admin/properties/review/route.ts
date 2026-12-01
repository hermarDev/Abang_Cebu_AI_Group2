import { revalidatePath } from "next/cache";
import { invalidatePublicRentalsCache } from "@/server/rentals/public-rentals";
import { invalidateLandlordPortfolioCache } from "@/server/landlord-portfolio-cache";
import { adminLifecycleLimiter, rateLimited, requireActiveAdmin } from "@/server/admin-access";
import { readBoundedJson } from "@/server/bounded-body";
import { jsonError, noStoreHeaders, uuidPattern } from "@/server/role-access";

export async function POST(request: Request) {
  const session = await requireActiveAdmin(request);
  if ("response" in session && session.response) return session.response;
  const limited = rateLimited(adminLifecycleLimiter, request, session.user.id);
  if (limited) return limited;
  const parsed = await readBoundedJson(request, 16 * 1024);
  if (!parsed.ok) {
    return jsonError(parsed.reason === "too_large" ? "Review payload is too large." : "Invalid review.", parsed.reason === "too_large" ? 413 : 400);
  }
  const body = parsed.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("Invalid review.", 400);
  const input = body as Record<string, unknown>;
  if (typeof input.propertyId !== "string" || !uuidPattern.test(input.propertyId) || typeof input.operationId !== "string" || !uuidPattern.test(input.operationId) || (input.decision !== "approved" && input.decision !== "rejected")) return jsonError("Invalid review.", 400);
  const note = input.decision === "rejected" && typeof input.note === "string" ? input.note : null;
  if (input.decision === "rejected" && (!note || !note.trim() || note.length > 1000)) return jsonError("A rejection reason is required.", 400);
  const draftId = typeof input.submissionDraftId === "string" && uuidPattern.test(input.submissionDraftId) ? input.submissionDraftId : null;
  const expectedRevision = Number.isSafeInteger(input.submissionExpectedRevision) && (input.submissionExpectedRevision as number) >= 1 ? input.submissionExpectedRevision as number : null;
  if (draftId === null || expectedRevision === null) return jsonError("Provide the exact submission revision.", 400);
  const docDecision = typeof input.documentApplicabilityDecision === "string" && ["documents_verified", "exemption_accepted", "documents_required"].includes(input.documentApplicabilityDecision) ? input.documentApplicabilityDecision : null;
  // Business rule must not depend on a custom SQLSTATE surviving PostgREST; the trigger stays as the race backstop.
  if (input.decision === "approved") {
    const { data: gate, error: gateError } = await session.supabase
      .from("property_submissions")
      .select("field_verification_status")
      .eq("property_id", input.propertyId)
      .eq("draft_id", draftId)
      .eq("expected_revision", expectedRevision)
      .is("superseded_by", null)
      .maybeSingle();
    if (gateError) return jsonError("The review outcome could not be confirmed. Reload its status before retrying.", 503);
    if (gate?.field_verification_status !== "verified") {
      return Response.json(
        { error: "Field verification is required before admin approval can be granted.", code: "FIELD_VERIFICATION_REQUIRED" },
        { status: 409, headers: noStoreHeaders },
      );
    }
  }
  let result;
  try {
    result = await session.supabase.rpc("review_property", {
      p_property_id: input.propertyId,
      p_operation_id: input.operationId,
      p_decision: input.decision,
      p_note: note,
      p_submission_draft_id: draftId,
      p_submission_expected_revision: expectedRevision,
      ...(docDecision ? { p_document_decision: docDecision } : {}),
    });
  } catch {
    return jsonError("The review outcome could not be confirmed. Reload its status before retrying.", 503);
  }
  const { data, error } = result;
  if (error?.code === "23505") return jsonError("This review operation conflicts with an earlier attempt.", 409);
  if (error?.message?.includes("field verification required")) {
    return Response.json(
      { error: "Field verification is required before admin approval can be granted.", code: "FIELD_VERIFICATION_REQUIRED" },
      { status: 409, headers: noStoreHeaders },
    );
  }
  if (error?.code === "40001") {
    return jsonError("This property changed after it was submitted. Reload and review the current submission.", 409);
  }
  if (error?.code === "42501" || error?.code === "22023") return jsonError("This property is not pending review.", 409);
  if (error) return jsonError("The review could not be saved. Please retry.", 503);
  if (!data || typeof data !== "object" || !("status" in data)) return jsonError("Review could not be confirmed. Please retry.", 503);
  invalidatePublicRentalsCache();
  invalidateLandlordPortfolioCache();
  try {
    for (const path of ["/", "/landlord/dashboard", "/landlord/properties", "/landlord/map", "/admin/dashboard", "/admin/reviews", "/admin/audit"]) {
      revalidatePath(path);
    }
  } catch { /* ignore outside Next request context */ }
  return Response.json({ status: data.status }, { headers: noStoreHeaders });
}
