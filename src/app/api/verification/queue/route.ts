import { createAdminClient } from "@/lib/supabase/admin";
import { signProfileAvatars } from "@/lib/profile-avatar";
import {
  jsonError,
  jsonOk,
  pageParams,
  requireActiveVerifier,
  verifierRpc,
} from "@/server/verification-access";

const allowedStatuses = ["pending_verification", "verified", "flagged", "all"];
const STORAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(?:jpg|png|webp|pdf)$/i;
const PHOTO_PATH = /\.(?:jpg|png|webp)$/i;

type QueueRow = Record<string, unknown> & {
  id: string;
  submissionDraftId?: string;
  submissionOperationId?: string;
  landlordId?: string;
  landlordPhone?: string | null;
  proposedUnit?: { monthly_rent?: unknown } | null;
  proposedUnits?: Array<{ monthly_rent?: unknown }> | null;
};

const uniqueIds = (ids: Array<string | undefined>) =>
  [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))];

async function signMedia(bucket: string, paths: string[]) {
  const signed = new Map<string, string>();
  if (!paths.length) return signed;
  try {
    const { data, error } = await createAdminClient().storage.from(bucket).createSignedUrls([...new Set(paths)], 900);
    if (!error) {
      for (const entry of data ?? []) {
        if (entry?.path && entry.signedUrl) signed.set(entry.path, entry.signedUrl);
      }
    }
  } catch {
    // Queue items remain usable when storage is unavailable.
  }
  return signed;
}

async function loadPropertyPhotos(items: QueueRow[]): Promise<Map<string, string[]>> {
  const draftIds = uniqueIds(items.map((item) => item.submissionDraftId));
  const operationIds = uniqueIds(items.map((item) => item.submissionOperationId));
  if (!draftIds.length || !operationIds.length) return new Map();

  const client = createAdminClient();
  const [submissions, draftMedia] = await Promise.allSettled([
    client.from("property_submissions")
      .select("property_id,draft_id,operation_id,snapshot_media")
      .in("draft_id", draftIds)
      .in("operation_id", operationIds),
    client.from("property_draft_media")
      .select("draft_id,object_path")
      .in("draft_id", draftIds)
      .eq("kind", "photo")
      .eq("confirmed", true)
      .is("released_at", null)
      .order("created_at", { ascending: true }),
  ]);
  if (submissions.status === "rejected" || submissions.value.error) return new Map();

  const submissionKey = (propertyId: string, draftId: string | undefined, operationId: string | undefined) =>
    `${propertyId}/${draftId}/${operationId}`;
  const snapshots = new Map((submissions.value.data ?? []).map((row) =>
    [submissionKey(row.property_id, row.draft_id, row.operation_id), row.snapshot_media]));
  const fallback = new Map<string, string[]>();
  if (draftMedia.status === "fulfilled" && !draftMedia.value.error) {
    for (const row of draftMedia.value.data ?? []) {
      const paths = fallback.get(row.draft_id) ?? [];
      paths.push(row.object_path);
      fallback.set(row.draft_id, paths);
    }
  }

  const pathsByProperty = new Map(items.map((item) => {
    const snapshot = snapshots.get(submissionKey(item.id, item.submissionDraftId, item.submissionOperationId));
    const paths: unknown[] = Array.isArray(snapshot) && snapshot.length
      ? snapshot.filter((media) => media?.kind === "photo").map((media) => media.object_path)
      : item.submissionDraftId ? fallback.get(item.submissionDraftId) ?? [] : [];
    const prefix = `${item.landlordId}/${item.submissionDraftId}/`;
    return [item.id, [...new Set(paths.filter((path): path is string =>
      typeof path === "string" && path.startsWith(prefix) && STORAGE_PATH.test(path) && PHOTO_PATH.test(path),
    ))]];
  }));
  const signed = await signMedia("property-draft-media", [...pathsByProperty.values()].flat());
  return new Map([...pathsByProperty].map(([id, paths]) =>
    [id, paths.map((path) => signed.get(path)).filter((url): url is string => Boolean(url))]));
}

function parseRent(value: unknown): number | null {
  const rent = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof rent === "number" && Number.isFinite(rent) && rent > 0 ? rent : null;
}

function proposedRent(item: QueueRow) {
  return parseRent(item.proposedUnit?.monthly_rent) ?? parseRent(item.proposedUnits?.[0]?.monthly_rent);
}

async function loadUnitRents(items: QueueRow[]) {
  const propertyIds = uniqueIds(items.filter((item) => proposedRent(item) === null).map((item) => item.id));
  const rents = new Map<string, number>();
  if (!propertyIds.length) return rents;
  const { data, error } = await createAdminClient().from("rental_units")
    .select("property_id,monthly_rent")
    .in("property_id", propertyIds)
    .eq("is_retired", false)
    .order("is_available", { ascending: false })
    .order("monthly_rent", { ascending: true });
  if (!error) {
    for (const unit of data ?? []) {
      const rent = parseRent(unit.monthly_rent);
      if (rent !== null && !rents.has(unit.property_id)) rents.set(unit.property_id, rent);
    }
  }
  return rents;
}

async function loadLandlords(items: QueueRow[]) {
  const ids = uniqueIds(items.map((item) => item.landlordId));
  const landlords = new Map<string, { avatarUrl: string | null; bio: string | null; phone: string | null }>();
  if (!ids.length) return landlords;
  const { data, error } = await createAdminClient().from("profiles")
    .select("id,avatar_url,bio,phone_number")
    .in("id", ids);
  if (error || !data?.length) return landlords;
  const signed = await signProfileAvatars(data.map((row) => ({ userId: row.id, avatarReference: row.avatar_url })))
    .catch(() => new Map<string, string>());
  for (const row of data) {
    const avatar = row.avatar_url;
    landlords.set(row.id, {
      avatarUrl: avatar && /^https:\/\//i.test(avatar) ? avatar : signed.get(avatar) ?? null,
      bio: row.bio,
      phone: row.phone_number,
    });
  }
  return landlords;
}

export async function GET(request: Request) {
  const session = await requireActiveVerifier(request);
  if ("response" in session && session.response) return session.response;

  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const page = pageParams(params);
  if (!page || (status !== null && !allowedStatuses.includes(status))) {
    return jsonError("Invalid queue filter.", 400);
  }

  const { data, error } = await verifierRpc(session.supabase, "verifier_list_queue", {
    p_status: status && status !== "all" ? status : null,
    p_search: params.get("search")?.trim() || null,
    p_limit: page.limit,
    p_offset: page.offset,
  });

  if (error || !Array.isArray(data)) {
    return jsonError("Queue could not be loaded. Please retry.", 503);
  }

  const items = data as QueueRow[];
  const proofPaths: string[] = [];
  for (const item of items) {
    if (Array.isArray(item.fieldVerificationProof)) {
      for (const proof of item.fieldVerificationProof) {
        if (proof && typeof proof === "object" && typeof (proof as { object_path?: unknown }).object_path === "string") {
          proofPaths.push((proof as { object_path: string }).object_path);
        }
      }
    }
  }

  const [signed, photos, rents, landlords] = await Promise.all([
    signMedia("field-verification-media", proofPaths),
    loadPropertyPhotos(items).catch(() => null),
    loadUnitRents(items).catch(() => null),
    loadLandlords(items).catch(() => null),
  ]);

  const enhanced = items.map((item) => {
    let proofWithUrls = item.fieldVerificationProof;
    if (Array.isArray(item.fieldVerificationProof)) {
      proofWithUrls = item.fieldVerificationProof.map((proof) => {
        if (proof && typeof proof === "object" && typeof (proof as { object_path?: unknown }).object_path === "string") {
          const path = (proof as { object_path: string }).object_path;
          return { ...proof, signedUrl: signed.get(path) || null };
        }
        return proof;
      });
    }
    const photoUrls = photos?.get(item.id) ?? [];
    const landlord = item.landlordId ? landlords?.get(item.landlordId) : null;
    return {
      ...item,
      fieldVerificationProof: proofWithUrls,
      photoUrls,
      coverPhotoUrl: photoUrls[0] ?? null,
      monthlyRent: proposedRent(item) ?? rents?.get(item.id) ?? null,
      landlordAvatarUrl: landlord?.avatarUrl ?? null,
      landlordBio: landlord?.bio ?? null,
      landlordPhone: item.landlordPhone?.trim() ? item.landlordPhone : landlord?.phone ?? null,
    };
  });

  return jsonOk({ queue: enhanced });
}
