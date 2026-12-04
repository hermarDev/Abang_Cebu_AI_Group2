import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidatePublicRentalsCache } from "@/server/rentals/public-rentals";
import { invalidateLandlordPortfolioCache } from "@/server/landlord-portfolio-cache";
import { landlordSubmissionsLimiter } from "@/server/api-limiters";
import { readBoundedJson } from "@/server/bounded-body";
import { createRoleGuard, jsonError, noStoreHeaders, uuidPattern } from "@/server/role-access";

const access = createRoleGuard({
  allowedRoles: ["landlord"],
  unauthenticatedMessage: "Sign in required.",
  forbiddenMessage: "Landlord account required.",
});

export async function POST(request: Request) {
  const session = await access(request);
  if ("response" in session && session.response) return session.response;
  const limit = landlordSubmissionsLimiter.checkDetailed(request, session.user.id);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many property submission attempts. Please wait a moment before trying again." },
      { status: 429, headers: { ...noStoreHeaders, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }
  const parsed = await readBoundedJson(request, 64 * 1024);
  if (!parsed.ok) {
    return jsonError(
      parsed.reason === "too_large" ? "Submission request is too large." : "Invalid submission request.",
      parsed.reason === "too_large" ? 413 : 400,
    );
  }
  const body = parsed.data;
  if (
    !body || typeof body !== "object" || Array.isArray(body) ||
    !("operationId" in body) || typeof body.operationId !== "string" || !uuidPattern.test(body.operationId) ||
    !("draftId" in body) || typeof body.draftId !== "string" || !uuidPattern.test(body.draftId) ||
    !("expectedRevision" in body) || typeof body.expectedRevision !== "number" || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1
  ) {
    return jsonError("Invalid submission request.", 400);
  }

  const { data, error } = await session.supabase.rpc("submit_property_from_draft", {
    p_operation_id: body.operationId,
    p_draft_id: body.draftId,
    p_expected_revision: body.expectedRevision,
  });

  if (error?.code === "23505" && error.message?.includes("duplicate active property at this location")) {
    return Response.json(
      { error: "You already have a pending or approved listing at this location. Edit that listing instead of creating a duplicate.", code: "duplicate_property" },
      { status: 409, headers: noStoreHeaders },
    );
  }
  if (error?.code === "23505" || error?.code === "40001") {
    const isAlreadySubmitted = error?.message?.includes("this draft revision was already submitted");
    if (isAlreadySubmitted) {
      return Response.json(
        { error: "This draft revision was already submitted.", code: "already_submitted" },
        { status: 409, headers: noStoreHeaders }
      );
    }
    return Response.json(
      { error: "This draft changed or was already submitted. Reload the draft before submitting.", code: "draft_conflict" },
      { status: 409, headers: noStoreHeaders }
    );
  }
  if (error?.code === "22023") {
    return jsonError("The listing information is incomplete or invalid.", 400);
  }
  if (error?.code === "42501") {
    return jsonError("Landlord account required.", 403);
  }
  if (error || !data || typeof data !== "object" || !("property_id" in data) || typeof data.property_id !== "string") {
    return jsonError("Submission could not be completed. Please retry.", 503);
  }

  invalidatePublicRentalsCache();
  invalidateLandlordPortfolioCache(session.user.id);
  try {
    for (const path of ["/landlord/dashboard", "/landlord/properties", "/landlord/map"]) {
      revalidatePath(path);
    }
  } catch { /* ignore outside Next request context */ }
  return Response.json({ propertyId: data.property_id, status: "pending" }, { headers: noStoreHeaders });
}

export async function PATCH(request: Request) {
  const session = await access(request);
  if ("response" in session && session.response) return session.response;
  const limit = landlordSubmissionsLimiter.checkDetailed(request, session.user.id);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many property requests. Please wait a moment before trying again." },
      { status: 429, headers: { ...noStoreHeaders, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }
  const parsed = await readBoundedJson(request, 16 * 1024);
  if (!parsed.ok) {
    return jsonError(
      parsed.reason === "too_large" ? "Request is too large." : "Invalid archive request.",
      parsed.reason === "too_large" ? 413 : 400,
    );
  }
  const body = parsed.data;
  if (
    !body || typeof body !== "object" || Array.isArray(body) ||
    !("propertyId" in body) || typeof body.propertyId !== "string" || !uuidPattern.test(body.propertyId) ||
    !("action" in body) || body.action !== "archive"
  ) {
    return jsonError("Invalid archive request.", 400);
  }

  const admin = createAdminClient();
  const now = new Date().toISOString();

  const { data: prop, error: propError } = await admin
    .from("properties")
    .select("id,status")
    .eq("id", body.propertyId)
    .eq("landlord_id", session.user.id)
    .maybeSingle();

  if (propError) {
    return jsonError("Property could not be archived. Please retry.", 503);
  }

  if (prop) {
    if (prop.status !== "archived") {
      const { error: updateError } = await admin
        .from("properties")
        .update({ status: "archived", updated_at: now })
        .eq("id", body.propertyId)
        .eq("landlord_id", session.user.id);
      if (updateError) {
        return jsonError("Property could not be archived. Please retry.", 503);
      }
    }
  } else {
    const { data: listing, error: listingError } = await admin
      .from("listings")
      .select("id,status")
      .eq("id", body.propertyId)
      .eq("owner_id", session.user.id)
      .maybeSingle();
    if (listingError) {
      return jsonError("Property could not be archived. Please retry.", 503);
    }
    if (!listing) {
      return jsonError("Property not found.", 404);
    }
    if (listing.status !== "archived") {
      const { error: updateError } = await admin
        .from("listings")
        .update({ status: "archived", is_available: false, published_at: null, updated_at: now })
        .eq("id", body.propertyId)
        .eq("owner_id", session.user.id);
      if (updateError) {
        return jsonError("Property could not be archived. Please retry.", 503);
      }
    }
  }

  invalidatePublicRentalsCache();
  invalidateLandlordPortfolioCache(session.user.id);
  try {
    for (const path of ["/landlord/dashboard", "/landlord/properties", "/landlord/map", "/"]) {
      revalidatePath(path);
    }
  } catch { /* ignore outside Next request context */ }
  return Response.json({ propertyId: body.propertyId, status: "archived" }, { headers: noStoreHeaders });
}
