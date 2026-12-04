import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/AppToaster", () => ({ notify: vi.fn() }));
// Render the modal contents inline because the browser portal is unavailable during static rendering.
vi.mock("@/components/ui/Modal", () => ({
  Modal: ({ open, children }: { open: boolean; children: ReactNode }) => open ? <div role="dialog">{children}</div> : null,
}));

import {
  SupportDeskQueue,
  loadSupportDeskTickets,
  submitSupportAction,
  type SupportDeskTicket,
} from "./SupportDeskQueue";

const ticket: SupportDeskTicket = {
  id: "t-1",
  requesterName: "Juan Dela",
  requesterEmail: "juan@example.local",
  requesterRole: "renter",
  category: "messaging_safety",
  subject: "Threatening message from landlord",
  description: "Landlord threatened to lock me out without notice.",
  status: "open",
  priority: "high",
  reportedLandlordId: "l-1",
  reportedLandlordName: "Pedro Landlord",
  createdAt: "2026-11-14T01:00:00Z",
};


import { TicketDetails, ticketActions, ticketLock } from "./TicketDetails";
import { SupportDeskAbuseReports, loadAbuseReports, submitAbuseReportAction } from "./SupportDeskAbuseReports";

afterEach(() => vi.unstubAllGlobals());

describe("SupportDeskQueue", () => {
  it("renders status filter tabs with initial status active", () => {
    const html = renderToStaticMarkup(
      <SupportDeskQueue userId="supp-1" initialStatus="awaiting_landlord" />,
    );
    for (const tab of ["Open", "In Progress", "Awaiting Landlord", "Escalated", "Resolved", "Dismissed", "All"]) {
      expect(html).toContain(tab);
    }
    expect(html).toMatch(/aria-pressed="true"[^>]*>Awaiting Landlord/);
    expect(html).toContain('aria-label="Search tickets"');
    expect(html).toContain('placeholder="Search tickets…"');
    expect(html).toContain("animate-pulse");
  });

  it("renders initial tickets immediately without skeleton when initialLoaded is true", () => {
    const html = renderToStaticMarkup(
      <SupportDeskQueue
        userId="supp-1"
        initialStatus="open"
        initialTickets={[{ ...ticket, ticketNumber: "SUP-01042" }]}
        initialLoaded
      />,
    );
    expect(html).toContain("SUP-01042");
    expect(html).toContain("Threatening message from landlord");
    expect(html).not.toContain('aria-label="Loading tickets"');
  });

  it("keeps claim one-click and distinguishes dismissal, reply, and resolution", () => {
    const actions = ticketActions(ticket);
    expect(actions.map(({ id }) => id)).toEqual(["claim", "reply", "request_landlord_response", "resolve", "dismiss", "escalate_to_admin"]);
    expect(actions.find(({ id }) => id === "claim")?.noteLabel).toBeUndefined();
    expect(actions.find(({ id }) => id === "reply")?.noteLabel).toBe("Reply to requester");
    expect(actions.find(({ id }) => id === "resolve")?.warning).toBeUndefined();
    expect(actions.find(({ id }) => id === "dismiss")?.warning).toContain("dismissed");
  });

  it("limits landlord inquiries to a known landlord and eligible statuses", () => {
    const landlordless = { ...ticket, reportedLandlordId: null };
    expect(ticketActions(landlordless).map(({ id }) => id)).not.toContain("request_landlord_response");
    expect(ticketActions({ ...landlordless, relatedListingLandlordId: "listing-owner" }).map(({ id }) => id)).toContain("request_landlord_response");
    expect(ticketActions({ ...ticket, status: "awaiting_landlord" }).map(({ id }) => id)).toEqual(["reply", "resolve", "dismiss", "escalate_to_admin"]);
    const html = renderToStaticMarkup(<TicketDetails ticket={landlordless} openAttachment={vi.fn()} />);
    expect(html).not.toMatch(/<input|UUID/);
  });

  it.each(["escalated", "resolved", "closed"])("locks actions when %s", (status) => {
    expect(ticketActions({ ...ticket, status })).toEqual([]);
    expect(ticketLock(status)).toMatch(/actions are locked/);
  });

  it("sorts activity by event time and renders notes without fabricated dates", () => {
    const html = renderToStaticMarkup(<TicketDetails ticket={{
      ...ticket,
      status: "closed",
      relatedListingTitle: "Garden flat",
      claimedAt: "2026-11-14T02:00:00Z",
      supportReply: "We are reviewing your ticket.",
      supportRepliedAt: "2026-11-14T05:00:00Z",
      landlordInquiryNote: "Please confirm the timeline.",
      landlordInquirySentAt: "2026-11-14T03:00:00Z",
      landlordResponse: "Change is scheduled for Monday.",
      landlordRespondedAt: "2026-11-14T04:00:00Z",
      escalationReason: "Review requested for account action.",
      escalatedToAdminAt: "2026-11-14T06:00:00Z",
      adminResponse: "Reviewed by Admin.",
      resolvedAt: "2026-11-14T07:00:00Z",
      supportResolutionNote: "Duplicate ticket.",
    }} openAttachment={vi.fn()} />);
    expect(html).toContain("Garden flat");
    expect(html).toContain("Activity timeline");
    expect(html).toMatch(/Submitted.*Claimed.*Landlord inquiry sent.*Landlord reply.*Support reply.*Escalated to Admin.*Reviewed by Admin.*Duplicate ticket/);
    expect(html).toContain("Please confirm the timeline.");
  });

  it("selects the reports view and uses the linked ticket's actual status", () => {
    const reports = renderToStaticMarkup(<SupportDeskQueue userId="supp-1" initialView="reports" highlightReportId="report-1" />);
    expect(reports).toMatch(/aria-pressed="true"[^>]*>Abuse Reports/);
    const tickets = renderToStaticMarkup(<SupportDeskQueue userId="supp-1" initialStatus="open" initialLoaded
      initialTickets={[{ ...ticket, status: "closed" }]} highlightTicketId={ticket.id} />);
    expect(tickets).toMatch(/aria-pressed="true"[^>]*>Dismissed/);
    expect(tickets).toMatch(/id="queue-record-t-1"[^>]*border-l-action/);
    expect(tickets).toContain("Inspect");
  });

  it("shows the Admin return note in the returned abuse report detail", () => {
    const report = {
      id: "report-1",
      targetType: "listing",
      category: "other",
      details: "The listing needs review.",
      status: "in_review",
      adminReturnNote: "Please verify the <listing> details with the reporter.",
      createdAt: "2026-11-14T01:00:00Z",
    };
    const html = renderToStaticMarkup(
      <SupportDeskAbuseReports userId="supp-1" active highlightReportId={report.id}
        data={{ items: [report], error: null, complete: true, reload: vi.fn() }} />,
    );
    expect(html).toMatch(/role="dialog".*<h3[^>]*>Returned by Admin<\/h3>/);
    expect(html).toContain("Please verify the &lt;listing&gt; details with the reporter.");
  });

  it("sends one-click claim and review without a note and keeps reply and dismissal distinct", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    const operationId = "88100000-0000-4000-8000-000000000001";
    await submitSupportAction("supp-1", "t-1", { operationId, action: "claim" });
    await submitAbuseReportAction("supp-1", "r-1", { operationId, action: "start_review" });
    await submitSupportAction("supp-1", "t-1", { operationId, action: "reply", note: "Support reply" });
    await submitSupportAction("supp-1", "t-1", { operationId, action: "dismiss", note: "Duplicate case" });
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body))).toEqual([
      { operationId, action: "claim" },
      { operationId, action: "start_review" },
      { operationId, action: "reply", note: "Support reply" },
      { operationId, action: "dismiss", note: "Duplicate case" },
    ]);
  });

  it("loads abuse reports across pages for counts and deep links", async () => {
    const batch = Array.from({ length: 100 }, (_, index) => ({ id: `r-${index}` }));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ reports: batch }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ reports: [{ id: "r-100" }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await loadAbuseReports("supp-1", new AbortController().signal)).toHaveLength(101);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/support-desk/reports?status=all&limit=100&offset=0",
      "/api/support-desk/reports?status=all&limit=100&offset=100",
    ]);
  });

  it("submits action with operationId and payload to api", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ result: { success: true } }),
      }),
    );

    const res = await submitSupportAction("supp-1", ticket.id, {
      operationId: "88100000-0000-4000-8000-000000000001",
      action: "request_landlord_response",
      note: "Please provide your side of the story",
      reportedLandlordId: "l-1",
    });

    expect(res.ok).toBe(true);
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "/api/support-desk/tickets/t-1",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-expected-user-id": "supp-1" }),
      }),
    );
  });

  it("uses keyset cursor pagination across batches instead of mutable offset", async () => {
    const batch = Array.from({ length: 100 }, (_, i) => ({
      ...ticket,
      id: `t-${i}`,
      createdAt: `2026-11-14T01:${String(59 - Math.floor(i / 2)).padStart(2, "0")}:00Z`,
    }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ tickets: batch }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ tickets: [{ ...ticket, id: "t-100", createdAt: "2026-11-14T00:00:00Z" }] }) });
    vi.stubGlobal("fetch", fetchMock);

    const loaded = await loadSupportDeskTickets("supp-1", "open", "");
    expect(loaded).toHaveLength(101);
    const secondUrl = String(fetchMock.mock.calls[1][0]);
    expect(secondUrl).toContain("cursorId=t-99");
    expect(secondUrl).toContain("cursorCreatedAt=");
    expect(secondUrl).not.toContain("offset=");
  });
});
