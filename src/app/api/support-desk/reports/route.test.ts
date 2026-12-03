import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), profile: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));

import { GET } from "./route";

const H = { "x-expected-user-id": "cs-1" };
const get = (qs = "", headers: Record<string, string> = H) =>
  GET(new Request(`http://localhost/api/support-desk/reports${qs}`, { headers }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "cs-1" } }, error: null });
  mocks.profile.mockResolvedValue({ data: { role: "customer_support", is_suspended: false }, error: null });
  mocks.rpc.mockResolvedValue({ data: [], error: null });
});

describe("GET /api/support-desk/reports", () => {
  it("401 unauthenticated and 403 for non-support roles", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await get()).status).toBe(401);

    mocks.getUser.mockResolvedValue({ data: { user: { id: "cs-1" } }, error: null });
    mocks.profile.mockResolvedValue({ data: { role: "renter", is_suspended: false }, error: null });
    expect((await get()).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("400 for invalid status filter", async () => {
    expect((await get("?status=bogus")).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("200 lists abuse reports via support_desk_list_abuse_reports", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ id: "r1", status: "open" }], error: null });
    const res = await get("?status=open&limit=20&offset=0");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reports: [{ id: "r1", status: "open" }] });
    expect(mocks.rpc).toHaveBeenCalledWith("support_desk_list_abuse_reports", {
      p_status: "open",
      p_limit: 20,
      p_offset: 0,
    });
  });
});
