import { beforeEach, describe, expect, it, vi } from "vitest";
import { landlordSubmissionsLimiter } from "@/server/api-limiters";
import { PATCH, POST } from "./route";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(async (): Promise<{ data: { user: { id: string } | null }; error: unknown }> => ({ data: { user: { id: "landlord-1" } }, error: null })),
  profile: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: { role: "landlord", is_suspended: false }, error: null })),
  rpc: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: { property_id: "prop-1" }, error: null })),
  submission: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: { property_id: "prop-1", status: "pending", draft_id: "22222222-2222-4222-8222-222222222222", expected_revision: 1 }, error: null })),
  revalidatePath: vi.fn(),
  adminPropSelect: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: { id: "33333333-3333-4333-8333-333333333333", status: "approved" }, error: null })),
  adminPropUpdate: vi.fn(async (): Promise<{ error: unknown }> => ({ error: null })),
  adminListingSelect: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: null, error: null })),
  adminListingUpdate: vi.fn(async (): Promise<{ error: unknown }> => ({ error: null })),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser }, from: (table: string) => table === "profiles" ? { select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) } : { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.submission }) }) }) }, rpc: mocks.rpc }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => table === "properties"
      ? {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.adminPropSelect }) }) }),
          update: () => ({ eq: () => ({ eq: mocks.adminPropUpdate }) }),
        }
      : {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.adminListingSelect }) }) }),
          update: () => ({ eq: () => ({ eq: mocks.adminListingUpdate }) }),
        },
  }),
}));

function request(body: unknown, user = "landlord-1") {
  return new Request("http://localhost/api/landlord/properties", { method: "POST", headers: { "content-type": "application/json", "x-expected-user-id": user }, body: JSON.stringify(body) });
}
const valid = () => ({ operationId: "11111111-1111-4111-8111-111111111111", draftId: "22222222-2222-4222-8222-222222222222", expectedRevision: 1 });

beforeEach(() => {
  vi.clearAllMocks();
  landlordSubmissionsLimiter.reset();
});

describe("landlord property submission", () => {
  it("submits property draft to RPC and returns propertyId with pending status", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { property_id: "prop-new-123" }, error: null });
    const response = await POST(request(valid()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ propertyId: "prop-new-123", status: "pending" });
    expect(mocks.rpc).toHaveBeenCalledWith("submit_property_from_draft", {
      p_operation_id: "11111111-1111-4111-8111-111111111111",
      p_draft_id: "22222222-2222-4222-8222-222222222222",
      p_expected_revision: 1,
    });
    for (const path of ["/landlord/dashboard", "/landlord/properties", "/landlord/map"]) {
      expect(mocks.revalidatePath).toHaveBeenCalledWith(path);
    }
  });
  it("rejects non-landlord or suspended users", async () => {
    mocks.profile.mockResolvedValueOnce({ data: { role: "renter", is_suspended: false }, error: null });
    expect((await POST(request(valid()))).status).toBe(403);
    mocks.profile.mockResolvedValueOnce({ data: { role: "landlord", is_suspended: true }, error: null });
    expect((await POST(request(valid()))).status).toBe(403);
  });
  it("rejects account mismatch and malformed requests without submitting", async () => {
    expect((await POST(request(valid(), "other"))).status).toBe(409);
    expect((await POST(request({ ...valid(), expectedRevision: 0 }))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("maps stale and conflicting operations to 409 with distinct codes", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23505", message: "this draft revision was already submitted" } });
    const res1 = await POST(request(valid()));
    expect(res1.status).toBe(409);
    expect(await res1.json()).toEqual({ error: "This draft revision was already submitted.", code: "already_submitted" });

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "40001", message: "draft changed or unavailable" } });
    const res2 = await POST(request(valid()));
    expect(res2.status).toBe(409);
    expect(await res2.json()).toEqual({ error: "This draft changed or was already submitted. Reload the draft before submitting.", code: "draft_conflict" });
  });

  it("maps duplicate active properties to a clear 409 response", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23505", message: "duplicate active property at this location" } });
    const response = await POST(request(valid()));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "You already have a pending or approved listing at this location. Edit that listing instead of creating a duplicate.",
      code: "duplicate_property",
    });
  });

  it("enforces rate limits on excessive property submissions and returns 429", async () => {
    mocks.rpc.mockResolvedValue({ data: { property_id: "prop-new-123" }, error: null });
    for (let i = 0; i < 15; i++) {
      const res = await POST(request(valid()));
      expect(res.status).toBe(200);
    }
    const limited = await POST(request(valid()));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(await limited.json()).toEqual({
      error: "Too many property submission attempts. Please wait a moment before trying again.",
    });
  });

  it("archives an owned property via PATCH and rejects invalid or unowned requests", async () => {
    const patchReq = (body: unknown) =>
      new Request("http://localhost/api/landlord/properties", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-expected-user-id": "landlord-1" },
        body: JSON.stringify(body),
      });

    const ok = await PATCH(patchReq({ propertyId: "33333333-3333-4333-8333-333333333333", action: "archive" }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ propertyId: "33333333-3333-4333-8333-333333333333", status: "archived" });
    expect(mocks.adminPropUpdate).toHaveBeenCalledTimes(1);

    mocks.adminPropSelect.mockResolvedValueOnce({ data: null, error: null });
    mocks.adminListingSelect.mockResolvedValueOnce({ data: null, error: null });
    const missing = await PATCH(patchReq({ propertyId: "44444444-4444-4444-8444-444444444444", action: "archive" }));
    expect(missing.status).toBe(404);

    const bad = await PATCH(patchReq({ propertyId: "not-a-uuid", action: "archive" }));
    expect(bad.status).toBe(400);
  });
});
