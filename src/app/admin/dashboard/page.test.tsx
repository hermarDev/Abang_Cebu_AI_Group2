import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sign: vi.fn(), getUser: vi.fn(), profile: vi.fn(), rpc: vi.fn(), redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getUser: mocks.getUser },
  rpc: mocks.rpc,
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
}) }));
vi.mock("@/lib/profile-avatar", () => ({ signProfileAvatar: mocks.sign }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: mocks.notFound, usePathname: () => "/admin/dashboard" }));
import AdminDashboardPage from "./page";

const overview = { pendingReviewCount: 7, approvedLiveCount: 12, changesRequestedCount: 3, archivedListingCount: 2, activeRenterCount: 40, activeLandlordCount: 9, suspendedAccountCount: 1, openReportCount: 5,
  recentAuditEntries: [{ id: "a1", actionType: "property_approved", adminName: "Ada Admin", targetType: "property", targetId: "p1", reason: "Looks good", createdAt: "2026-11-09T01:00:00Z", previousState: { status: "pending" }, newState: { status: "approved" } }] };

describe("admin dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redirect.mockImplementation(() => { throw new Error("redirect"); });
    mocks.notFound.mockImplementation(() => { throw new Error("not found"); });
    mocks.getUser.mockResolvedValue({ data: { user: { id: "admin-a" } }, error: null });
    mocks.profile.mockResolvedValue({ data: { role: "admin", is_suspended: false, full_name: "Alex" }, error: null });
    mocks.rpc.mockResolvedValue({ data: overview, error: null });
    mocks.sign.mockResolvedValue("https://example.test/admin.png");
  });
  it("signs the admin avatar and passes it to the layout", async () => {
    mocks.profile.mockResolvedValueOnce({ data: { role: "admin", is_suspended: false, full_name: "Ada Admin", avatar_url: "admin-a/a.png" }, error: null });
    const jsx = await AdminDashboardPage();
    expect(mocks.sign).toHaveBeenCalledWith("admin-a", "admin-a/a.png");
    expect(jsx.props.avatarUrl).toBe("https://example.test/admin.png");
  });
  it("redirects guests and denies other roles and suspended administrators", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(AdminDashboardPage()).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?next=%2Fadmin%2Fdashboard");
    for (const profile of [{ role: "renter", is_suspended: false }, { role: "landlord", is_suspended: false }, { role: "admin", is_suspended: true }, null]) {
      mocks.profile.mockResolvedValueOnce({ data: profile, error: null });
      await expect(AdminDashboardPage()).rejects.toThrow("not found");
    }
  });
  it("renders real overview counts as filter links, plus recent audit activity", async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage());
    expect(mocks.rpc).toHaveBeenCalledWith("admin_dashboard_overview");
    expect(html).toContain("Welcome back, Alex");
    expect(html).toContain("<h1 class=\"m-0 text-3xl font-bold tracking-tight\">Welcome back, Alex</h1>");
    expect(html).toContain("Platform management and moderation overview.");
    expect(html).toContain("Admin overview");
    for (const [label, count, href] of [
      ["Pending review", 7, "/admin/reviews?status=pending"], ["Approved / Live", 12, "/admin/reviews?status=approved"],
      ["Changes requested", 3, "/admin/reviews?status=rejected"], ["Archived listings", 2, "/admin/reviews?status=archived"],
      ["Active renters", 40, "/admin/accounts?role=renter&amp;status=active"], ["Active landlords", 9, "/admin/accounts?role=landlord&amp;status=active"],
      ["Suspended accounts", 1, "/admin/accounts?status=suspended"],
    ] as const) expect(html).toMatch(new RegExp(`href="${href.replace("?", "\\?")}"[^>]*>\\s*<span[^>]*>${label}</span><span[^>]*>${count}</span>`));
    expect(html).toContain("Approved");
    expect(html).toContain("Ada Admin");
    expect(html).toContain('href="/admin/audit"');
    for (const href of ["/admin/reviews", "/admin/accounts", "/admin/reports"]) expect(html).toContain(`href="${href}`);
    for (const [label, count, href] of [
      ["Pending reviews", 7, "/admin/reviews?status=pending"],
      ["Live listings", 12, "/admin/reviews?status=approved"],
      ["Active accounts", 49, "/admin/accounts?role=&amp;status=active"],
    ] as const) {
      expect(html).toMatch(
        new RegExp(`href="${href.replace("?", "\\?")}"[^>]*>[\\s\\S]*?tabular-nums[^>]*>${count}<[\\s\\S]*?${label}`),
      );
    }
  });
  it.each([
    { data: { ...overview, openSupportTicketCount: 4 }, count: 9 },
    { data: { ...overview, openSupportTicketCount: 0 }, count: 5 },
    { data: overview, count: 5 },
    { data: { ...overview, openReportCount: 0 }, count: 0 },
  ])("shows $count active escalations across dashboard queue links", async ({ data, count }) => {
    mocks.rpc.mockResolvedValueOnce({ data, error: null });
    const html = renderToStaticMarkup(await AdminDashboardPage());
    const links = html.match(/<a\b[^>]*href="\/admin\/reports\?status=open"[^>]*>.*?<\/a>/g) ?? [];
    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(link).toContain("Escalated reports &amp; tickets");
      expect(link).toContain(`>${count}<`);
    }
  });
  it("keeps recent activity compact and links to the full audit log", async () => {
    const entries = Array.from({ length: 10 }, (_, i) => ({
      id: `entry-${i}`, actionType: "property_approved", adminName: `Admin ${i}`,
      targetType: "property", targetId: `property-${i}`,
      createdAt: "2026-11-09T01:00:00Z", newState: { detailedPayload: "large audit details" },
    }));
    mocks.rpc.mockResolvedValueOnce({ data: { ...overview, recentAuditEntries: entries }, error: null });
    const html = renderToStaticMarkup(await AdminDashboardPage());
    expect(html).toContain("Admin 0");
    expect(html).toContain("Admin 4");
    expect(html).not.toContain("Admin 5");
    expect(html).not.toContain("large audit details");
    expect(html).toContain('href="/admin/audit"');
  });
  it.each([
    { data: null, error: { message: "timeout" } },
    { data: { ...overview, pendingReviewCount: null }, error: null },
    { data: { ...overview, openSupportTicketCount: "4" }, error: null },
    { data: { ...overview, recentAuditEntries: null }, error: null },
  ])("shows an error for a resolved RPC failure or malformed overview", async (result) => {
    mocks.rpc.mockResolvedValueOnce(result);
    const html = renderToStaticMarkup(await AdminDashboardPage());
    expect(html).toContain("Could not load the admin overview");
    expect(html).not.toContain("No moderation activity yet.");
  });
  it("renders genuine zero counts and an empty audit list", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { pendingReviewCount: 0, approvedLiveCount: 0, changesRequestedCount: 0, archivedListingCount: 0, activeRenterCount: 0, activeLandlordCount: 0, suspendedAccountCount: 0, openReportCount: 0, recentAuditEntries: [] }, error: null });
    const html = renderToStaticMarkup(await AdminDashboardPage());
    expect(html).toMatch(/Pending review<\/span><span[^>]*>0</);
    expect(html).toContain("No moderation activity yet.");
    expect(html).not.toContain("Could not load the admin overview");
  });
  it("renders neutral 'Welcome back' fallback when admin name is empty or whitespace", async () => {
    for (const emptyName of ["", "   ", null]) {
      mocks.profile.mockResolvedValueOnce({
        data: { role: "admin", is_suspended: false, full_name: emptyName },
        error: null,
      });
      const html = renderToStaticMarkup(await AdminDashboardPage());
      expect(html).toContain("<h1 class=\"m-0 text-3xl font-bold tracking-tight\">Welcome back</h1>");
      expect(html).not.toContain("Welcome back,");
    }
  });
  it("shows a retryable error instead of false counts when the overview RPC fails", async () => {
    mocks.rpc.mockRejectedValueOnce(new Error("boom"));
    const html = renderToStaticMarkup(await AdminDashboardPage());
    expect(html).toContain("Could not load the admin overview");
    expect(html).toContain('href="/admin/dashboard"');
    expect(html).not.toContain("No moderation activity yet.");
    expect(html).not.toMatch(/Pending review<\/span><span[^>]*>0</);
  });
  it("runs avatar signing and dashboard overview RPC in parallel", async () => {
    let releaseSign!: (url: string | null) => void;
    mocks.sign.mockImplementationOnce(() => new Promise<string | null>((resolve) => { releaseSign = resolve; }));

    const pending = AdminDashboardPage();
    await vi.waitFor(() => {
      expect(mocks.sign).toHaveBeenCalledTimes(1);
      expect(mocks.rpc).toHaveBeenCalledWith("admin_dashboard_overview");
    });

    releaseSign("https://example.test/admin.png");
    await pending;
  });
});
