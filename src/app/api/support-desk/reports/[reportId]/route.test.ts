import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), profile: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));

import { supportDeskActionsLimiter } from "@/server/support-desk-access";
import { POST } from "./route";

const REPORT_ID = "11111111-1111-4111-8111-111111111111";
const OP_ID = "22222222-2222-4222-8222-222222222222";
const H = { "content-type": "application/json", "x-expected-user-id": "cs-1" };
const post = (body: unknown, reportId = REPORT_ID) =>
  POST(
    new Request(`http://localhost/api/support-desk/reports/${reportId}`, {
      method: "POST",
      headers: H,
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ reportId }) },
  );

beforeEach(() => {
  vi.resetAllMocks();
  supportDeskActionsLimiter.reset();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "cs-1" } }, error: null });
  mocks.profile.mockResolvedValue({ data: { role: "customer_support", is_suspended: false }, error: null });
  mocks.rpc.mockResolvedValue({ data: { reportId: REPORT_ID, action: "escalate_to_admin", success: true }, error: null });
});

describe("POST /api/support-desk/reports/[reportId]", () => {
  it("allows start_review without a note", async () => {
    const res = await post({ operationId: OP_ID, action: "start_review" });
    expect(res.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("support_desk_act_on_abuse_report", {
      p_report_id: REPORT_ID,
      p_operation_id: OP_ID,
      p_action: "start_review",
      p_note: null,
      p_recommended_admin_action: null,
    });
  });

  it("requires a 5+ character note for escalate_to_admin and forwards recommended action", async () => {
    expect((await post({ operationId: OP_ID, action: "escalate_to_admin", note: "no" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();

    const res = await post({
      operationId: OP_ID,
      action: "escalate_to_admin",
      note: "Confirmed harassment in chat",
      recommendedAdminAction: "suspend_account",
    });
    expect(res.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("support_desk_act_on_abuse_report", {
      p_report_id: REPORT_ID,
      p_operation_id: OP_ID,
      p_action: "escalate_to_admin",
      p_note: "Confirmed harassment in chat",
      p_recommended_admin_action: "suspend_account",
    });
  });

  it.each([
    ["42501", 403],
    ["23505", 409],
    ["P0002", 404],
    ["22023", 400],
    ["XX000", 503],
  ])("maps RPC error %s to HTTP %i", async (code, status) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code, message: "err" } });
    const res = await post({ operationId: OP_ID, action: "resolve", note: "Resolved after review" });
    expect(res.status).toBe(status);
  });
});
