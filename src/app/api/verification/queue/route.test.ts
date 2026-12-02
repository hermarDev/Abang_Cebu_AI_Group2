import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profile: vi.fn(),
  rpc: vi.fn(),
  createSignedUrls: vi.fn(),
  adminFrom: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: mocks.adminFrom,
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: (paths: string[], ttl: number) => mocks.createSignedUrls(bucket, paths, ttl),
      }),
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));

import { GET } from "./route";

function query(data: unknown, error: unknown = null) {
  const result = Object.assign(Promise.resolve({ data, error }), {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
  });
  for (const method of [result.select, result.in, result.eq, result.is, result.order]) {
    method.mockReturnValue(result);
  }
  return result;
}

function setup() {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "officer-1" } }, error: null });
  mocks.profile.mockResolvedValue({ data: { role: "verification_officer", is_suspended: false }, error: null });
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  mocks.createSignedUrls.mockResolvedValue({ data: [], error: null });
  mocks.adminFrom.mockImplementation(() => query([]));
}

const H = { "x-expected-user-id": "officer-1" };
const get = (qs = "", headers: Record<string, string> | undefined = H) =>
  GET(new Request("http://localhost/api/verification/queue" + qs, { headers }));

describe("GET /api/verification/queue", () => {
  beforeEach(() => {
    setup();
  });

  it("returns 401 when unauthenticated", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await get("", { "x-expected-user-id": "officer-1" });
    expect(res.status).toBe(401);
  });

  it("returns 403 for unauthorized role (renter)", async () => {
    mocks.profile.mockResolvedValue({ data: { role: "renter", is_suspended: false }, error: null });
    const res = await get();
    expect(res.status).toBe(403);
  });

  it("returns 400 for invalid query parameters", async () => {
    const res = await get("?status=invalid_status");
    expect(res.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns 200 with queue items and maps query params", async () => {
    const mockItem = {
      id: "prop-1",
      title: "Apartment in Lahug",
      fieldVerificationStatus: "pending_verification",
      fieldVerificationProof: [
        { kind: "photo", object_path: "u1/p1/op1/hash1.jpg" },
      ],
    };
    mocks.rpc.mockResolvedValue({ data: [mockItem], error: null });
    mocks.createSignedUrls.mockResolvedValue({
      data: [{ path: "u1/p1/op1/hash1.jpg", signedUrl: "https://storage.local/signed/hash1.jpg" }],
      error: null,
    });

    const res = await get("?status=pending_verification&search=lahug&limit=10&offset=5");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(mocks.rpc).toHaveBeenCalledWith("verifier_list_queue", {
      p_status: "pending_verification",
      p_search: "lahug",
      p_limit: 10,
      p_offset: 5,
    });
    expect(body.queue).toHaveLength(1);
    expect(body.queue[0].id).toBe("prop-1");
    expect(body.queue[0].fieldVerificationProof[0].signedUrl).toBe("https://storage.local/signed/hash1.jpg");
  });

  it("batch-enriches the selected submissions with listing photos, rent, and landlord details", async () => {
    const landlordId = "10000000-0000-4000-8000-000000000001";
    const draftA = "20000000-0000-4000-8000-000000000001";
    const draftB = "20000000-0000-4000-8000-000000000002";
    const operationId = "30000000-0000-4000-8000-000000000001";
    const path = (draft: string, hash: string, extension = "jpg") =>
      `${landlordId}/${draft}/${operationId}/${hash.repeat(64)}.${extension}`;
    const firstPhoto = path(draftA, "a");
    const secondPhoto = path(draftA, "b");
    const fallbackPhoto = path(draftB, "c");
    const excludedPhoto = path(draftA, "d");
    const avatar = `${landlordId}/avatar.webp`;
    const items = [
      { id: "p1", landlordId, submissionDraftId: draftA, submissionOperationId: "current", proposedUnit: { monthly_rent: "6500" }, landlordPhone: "+639171111111" },
      { id: "p2", landlordId, submissionDraftId: draftB, submissionOperationId: "other" },
      { id: "p3", landlordId, proposedUnits: [{ monthly_rent: 7200 }] },
    ];
    const submissions = query([
      { property_id: "p1", draft_id: draftA, operation_id: "previous", snapshot_media: [{ kind: "photo", object_path: excludedPhoto }] },
      { property_id: "p1", draft_id: draftA, operation_id: "current", snapshot_media: [
        { kind: "photo", object_path: firstPhoto },
        { kind: "photo", object_path: secondPhoto },
        { kind: "photo", object_path: firstPhoto },
        { kind: "permit", object_path: excludedPhoto },
        { kind: "photo", object_path: path(draftA, "e", "pdf") },
        { kind: "photo", object_path: fallbackPhoto },
        { kind: "photo", object_path: "invalid.jpg" },
      ] },
      { property_id: "p2", draft_id: draftB, operation_id: "other", snapshot_media: [] },
    ]);
    const draftMedia = query([
      { draft_id: draftA, object_path: excludedPhoto },
      { draft_id: draftB, object_path: fallbackPhoto },
    ]);
    const units = query([{ property_id: "p2", monthly_rent: 5000 }, { property_id: "p2", monthly_rent: 6000 }]);
    const profiles = query([{ id: landlordId, avatar_url: avatar, bio: "Based in Lahug", phone_number: "+639172222222" }]);
    const tables: Record<string, ReturnType<typeof query>> = {
      property_submissions: submissions, property_draft_media: draftMedia, rental_units: units, profiles,
    };
    mocks.rpc.mockResolvedValue({ data: items, error: null });
    mocks.adminFrom.mockImplementation((table: string) => tables[table]);
    mocks.createSignedUrls.mockImplementation(async (_bucket: string, paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://storage.local/${path}` })),
      error: null,
    }));

    const res = await get();
    expect(res.status).toBe(200);
    const { queue } = await res.json();
    expect(submissions.in).toHaveBeenCalledWith("draft_id", [draftA, draftB]);
    expect(draftMedia.eq).toHaveBeenCalledWith("kind", "photo");
    expect(draftMedia.eq).toHaveBeenCalledWith("confirmed", true);
    expect(draftMedia.is).toHaveBeenCalledWith("released_at", null);
    expect(units.in).toHaveBeenCalledWith("property_id", ["p2"]);
    expect(profiles.in).toHaveBeenCalledWith("id", [landlordId]);
    expect(mocks.createSignedUrls).toHaveBeenCalledWith("property-draft-media", [firstPhoto, secondPhoto, fallbackPhoto], 900);
    expect(mocks.createSignedUrls).toHaveBeenCalledWith("profile-avatars", [avatar], 604800);
    expect(queue[0]).toMatchObject({
      photoUrls: [`https://storage.local/${firstPhoto}`, `https://storage.local/${secondPhoto}`],
      coverPhotoUrl: `https://storage.local/${firstPhoto}`,
      monthlyRent: 6500,
      landlordAvatarUrl: `https://storage.local/${avatar}`,
      landlordBio: "Based in Lahug",
      landlordPhone: "+639171111111",
    });
    expect(queue[1]).toMatchObject({
      photoUrls: [`https://storage.local/${fallbackPhoto}`], monthlyRent: 5000, landlordPhone: "+639172222222",
    });
    expect(queue[2].monthlyRent).toBe(7200);
  });

  it("returns the queue when enrichment queries fail", async () => {
    const item = { id: "p1", submissionDraftId: "draft", submissionOperationId: "op", landlordId: "owner" };
    mocks.rpc.mockResolvedValue({ data: [item], error: null });
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "profiles") throw new Error("Request failed");
      return query(null, { message: "Unavailable" });
    });

    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).queue).toEqual([{
      ...item, photoUrls: [], coverPhotoUrl: null, monthlyRent: null,
      landlordBio: null, landlordAvatarUrl: null, landlordPhone: null,
    }]);
  });

  it("returns 503 on rpc failure", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "db unavailable" } });
    const res = await get();
    expect(res.status).toBe(503);
  });
});
