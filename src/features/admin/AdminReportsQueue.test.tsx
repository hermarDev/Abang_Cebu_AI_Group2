import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/AppToaster", () => ({ notify: vi.fn() }));
import { AdminReportsQueue, EvidenceView, inspectReport, loadEscalations, ReportRow, submitReportDecision, type AdminReport } from "./AdminReportsQueue";

const report: AdminReport = { id: "r1", reporterName: "Renter One", targetType: "message", targetUserId: "u3", targetUserName: "Landlord Three", category: "harassment", details: "Threatening messages about the deposit", status: "open", createdAt: "2026-11-09T01:00:00Z" };
const escalatedAt = "2026-11-14T02:00:00Z";
const respond = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body }));
const row = (r: AdminReport) => renderToStaticMarkup(<ul><ReportRow report={r} onInspect={() => {}} onDecide={() => {}} /></ul>);

afterEach(() => vi.unstubAllGlobals());

describe("AdminReportsQueue", () => {
  it("renders status tabs with the initial tab pressed, and a loading skeleton", () => {
    const html = renderToStaticMarkup(<AdminReportsQueue userId="admin-a" initialStatus="resolved" />);
    for (const text of ["Escalated", "Resolved", "Dismissed", "All"]) expect(html).toContain(text);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Resolved/);
    expect(html).toContain("animate-pulse");
  });
  it.each(["open", "escalated"])("selects Escalated for the %s link filter", (initialStatus) => {
    const html = renderToStaticMarkup(<AdminReportsQueue userId="admin-a" initialStatus={initialStatus} />);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Escalated/);
  });
  it("rejects failed and malformed escalation responses rather than returning an empty queue", async () => {
    respond(503, { error: "Unavailable" });
    await expect(loadEscalations("admin-a", "open", new AbortController().signal)).rejects.toThrow();
    respond(200, {});
    await expect(loadEscalations("admin-a", "open", new AbortController().signal)).rejects.toThrow();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(loadEscalations("admin-a", "open", new AbortController().signal)).rejects.toThrow();
  });
  it("loads every escalation page and rejects a later page failure", async () => {
    const batch = Array.from({ length: 100 }, (_, i) => ({ id: `ticket-${i}`, status: "escalated", escalatedToAdminAt: escalatedAt }));
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ tickets: batch }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ tickets: [{ id: "last", status: "escalated", escalatedToAdminAt: escalatedAt }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect((await loadEscalations("admin-a", "open")).map(item => item.id)).toEqual([...batch.map(item => item.id), "last"]);
    expect(String(fetchMock.mock.calls[1][0])).toContain("offset=100");
    fetchMock.mockReset().mockResolvedValueOnce({ ok: true, json: async () => ({ tickets: batch }) }).mockResolvedValueOnce({ ok: false });
    await expect(loadEscalations("admin-a", "open")).rejects.toThrow();
  });
  it.each([
    ["open", "escalated", "escalated"],
    ["resolved", "resolved", "resolved"],
    ["dismissed", "closed", "dismissed"],
    ["all", "all", "in_progress"],
  ] as const)("loads only previously escalated support tickets on the %s tab", async (tab, apiStatus, rowStatus) => {
    respond(200, { tickets: [
      { id: "routine", escalatedToAdminAt: null },
      { id: "missing-timestamp" },
      { id: "escalated", status: apiStatus === "all" ? "in_progress" : apiStatus, escalatedToAdminAt: escalatedAt, ticketNumber: "ST-42", subject: "Deposit dispute", requesterRole: "renter" },
    ] });
    const items = await loadEscalations("admin-a", tab);
    expect(items).toMatchObject([{ id: "escalated", status: rowStatus, isEscalatedSupportTicket: true, ticketNumber: "ST-42", subject: "Deposit dispute", requesterRole: "renter" }]);
    expect(fetch).toHaveBeenCalledWith(`/api/admin/support?status=${apiStatus}&limit=100&offset=0`, expect.objectContaining({ headers: { "x-expected-user-id": "admin-a" } }));
  });
  it("shows report summary and actions for open reports only", () => {
    const open = row(report);
    for (const text of ["Harassment", "Open", "Renter One", "Landlord Three", "Message report", "Threatening messages about the deposit", "Inspect evidence", "Resolve", "Dismiss", "Return to CS"]) expect(open).toContain(text);
    const closed = row({ ...report, status: "resolved", resolutionNote: "Confirmed" });
    expect(closed).toContain("Inspect evidence");
    expect(closed).toContain("Resolution note: Confirmed");
    expect(closed).not.toContain(">Resolve<");
    expect(closed).not.toContain(">Dismiss<");
    expect(closed).not.toContain(">Return to CS<");
    expect(row({ ...report, isEscalatedSupportTicket: true, status: "escalated" })).toContain(">Return to CS<");
    expect(row({ ...report, isEscalatedSupportTicket: true, status: "in_progress" })).not.toContain(">Return to CS<");
    expect(row({ ...report, status: "in_review" })).not.toContain(">Return to CS<");
  });
  it("evidence view carries the audit notice and marks the reported message", () => {
    const html = renderToStaticMarkup(<EvidenceView report={{ ...report, evidenceSnapshot: { messages: [
      { id: "m1", senderId: "u1", body: "Hello", createdAt: "2026-11-09T00:59:00Z" },
      { id: "m2", senderId: "u3", body: "Pay me outside the app", createdAt: "2026-11-09T01:00:00Z", reported: true }] } }} />);
    for (const text of ["recorded in the admin audit log", "Hello", "Pay me outside the app", "Reported message", "Reporter ·", "Reported user ·"]) expect(html).toContain(text);
    expect(renderToStaticMarkup(<EvidenceView report={report} />)).toContain("No message evidence was captured");
  });
  it("inspects evidence through the audited GET with a fresh operation id", async () => {
    respond(200, { report: { ...report, evidenceSnapshot: { messages: [] } } });
    expect(await inspectReport("admin-a", "r1")).toMatchObject({ ok: true });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toMatch(/^\/api\/admin\/reports\/r1\?operationId=[0-9a-f-]{36}$/);
    expect((init as RequestInit).headers).toMatchObject({ "x-expected-user-id": "admin-a" });
  });
  it("posts the decision with trimmed note; enforcement flags only apply when resolving", async () => {
    respond(200, { report: {} });
    await submitReportDecision("admin-a", { report, decision: "resolved", operationId: "op-1", suspendOperationId: "sop-1", unpublishOperationId: "uop-1" }, " Confirmed scam ", true, true);
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string)).toEqual({ operationId: "op-1", decision: "resolved", resolutionNote: "Confirmed scam", suspendTargetUser: true, unpublishTargetListing: true });
    await submitReportDecision("admin-a", { report, decision: "dismissed", operationId: "op-2", suspendOperationId: "sop-2", unpublishOperationId: "uop-2" }, "No violation", true, true);
    expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string)).toMatchObject({ decision: "dismissed", suspendTargetUser: false, unpublishTargetListing: false });
    respond(409, { error: "This report changed." });
    expect(await submitReportDecision("admin-a", { report, decision: "resolved", operationId: "op-3", suspendOperationId: "sop-3", unpublishOperationId: "uop-3" }, "Valid note", false, false)).toEqual({ ok: false, message: "This report changed." });
  });

  it("returns an abuse report to Customer Support through the admin reports endpoint", async () => {
    respond(200, { report: {} });
    expect(await submitReportDecision("admin-a", { report, decision: "return_to_cs", operationId: "op", suspendOperationId: "sop", unpublishOperationId: "uop" }, "  Review with requester  ", true, true)).toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/admin/reports/r1");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ operationId: "op", decision: "return_to_cs", resolutionNote: "Review with requester", suspendTargetUser: false, unpublishTargetListing: false });
  });

  it.each([
    ["resolved", "resolved"],
    ["dismissed", "closed"],
    ["return_to_cs", "in_progress"],
  ] as const)("updates an escalated support ticket with %s via admin support", async (decision, status) => {
    respond(200, { ticket: {} });
    const escalation = { ...report, id: "ticket-1", isEscalatedSupportTicket: true, relatedListingId: "property-1" };
    const enforce = decision !== "resolved";
    expect(await submitReportDecision("admin-a", { report: escalation, decision, operationId: "op", suspendOperationId: "sop", unpublishOperationId: "uop" }, "  Staff decision  ", enforce, enforce)).toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/admin/support/ticket-1");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ operationId: "op", status, adminResponse: "Staff decision", reason: "Staff decision" });
  });

  it("enforces only the reported property before resolving an escalation", async () => {
    respond(200, {});
    const escalation = { ...report, isEscalatedSupportTicket: true, relatedListingId: "property-1" };
    await submitReportDecision("admin-a", { report: escalation, decision: "resolved", operationId: "op", suspendOperationId: "sop", unpublishOperationId: "uop" }, "Reason", true, true);
    const calls = vi.mocked(fetch).mock.calls;
    expect(calls.map(([url]) => String(url))).toEqual(["/api/admin/accounts", "/api/admin/properties/lifecycle", "/api/admin/support/r1"]);
    expect(JSON.parse(calls[0][1]!.body as string)).toMatchObject({ unpublishListings: false });
    expect(JSON.parse(calls[1][1]!.body as string)).toMatchObject({ propertyId: "property-1", action: "unpublish" });
  });

  it("rejects missing enforcement targets before making any requests", async () => {
    respond(200, {});
    const escalation = { ...report, isEscalatedSupportTicket: true, relatedListingId: null, targetUserId: null };
    expect(await submitReportDecision("admin-a", { report: escalation, decision: "resolved", operationId: "op", suspendOperationId: "sop", unpublishOperationId: "uop" }, "Reason", false, true)).toMatchObject({ ok: false });
    expect(await submitReportDecision("admin-a", { report: escalation, decision: "resolved", operationId: "op", suspendOperationId: "sop", unpublishOperationId: "uop" }, "Reason", true, false)).toMatchObject({ ok: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not resolve an escalation if enforcement fails", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) }).mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: "Unavailable" }) });
    vi.stubGlobal("fetch", fetchMock);
    const escalation = { ...report, isEscalatedSupportTicket: true, relatedListingId: "property-1" };
    expect(await submitReportDecision("admin-a", { report: escalation, decision: "resolved", operationId: "op", suspendOperationId: "sop", unpublishOperationId: "uop" }, "Reason", true, true)).toEqual({ ok: false, message: "Unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("handles escalated support tickets with recommended suspension and resolution", async () => {
    const escalatedTicketReport: AdminReport = {
      id: "ticket-esc-1",
      reporterName: "Renter Requester",
      targetType: "support_escalation",
      targetUserId: "landlord-reported-1",
      targetUserName: "Bad Landlord",
      category: "messaging_safety",
      details: "Threatened eviction without due process\n\nEscalation Reason: Extreme harassment\nRecommended action: Suspend account",
      status: "open",
      createdAt: "2026-11-14T02:00:00Z",
      isEscalatedSupportTicket: true,
      recommendedAdminAction: "suspend_account",
      reportedLandlordId: "landlord-reported-1",
    };

    const rendered = row(escalatedTicketReport);
    expect(rendered).toContain("Support Escalation");
    expect(rendered).toContain("Recommended: Suspend account");

    respond(200, { success: true });
    await submitReportDecision(
      "admin-a",
      { report: escalatedTicketReport, decision: "resolved", operationId: "op-esc-1", suspendOperationId: "sop-esc-1", unpublishOperationId: "uop-esc-1" },
      "Confirmed harassment violation",
      true,
      false,
    );

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(2);
    // Suspends account:
    expect(String(calls[0][0])).toBe("/api/admin/accounts");
    expect(JSON.parse(calls[0][1]!.body as string)).toMatchObject({
      targetUserId: "landlord-reported-1",
      suspend: true,
      reason: "Confirmed harassment violation",
    });
    // Resolves support ticket:
    expect(String(calls[1][0])).toBe("/api/admin/support/ticket-esc-1");
    expect(JSON.parse(calls[1][1]!.body as string)).toMatchObject({
      operationId: "op-esc-1",
      status: "resolved",
      adminResponse: "Confirmed harassment violation",
      reason: "Confirmed harassment violation",
    });
  });
});
