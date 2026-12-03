"use client";

import { useState } from "react";
import { notify } from "@/components/ui/AppToaster";
import { Button } from "@/components/ui/Button";
import { MediaPreviewModal } from "@/components/ui/MediaPreviewModal";
import { SupportDeskAbuseReports, loadAbuseReports } from "./SupportDeskAbuseReports";
import { QueuePanel, QueueRow, RecordDialog, useQueueData } from "./QueuePanel";
import { TicketDetails, ticketActions, ticketAttachments, ticketLock } from "./TicketDetails";

export type SupportDeskTicket = {
  id: string;
  ticketNumber?: string | null;
  userId?: string | null;
  requesterName?: string | null;
  requesterEmail?: string | null;
  requesterRole?: string | null;
  category: string;
  subject: string;
  description: string;
  relatedListingTitle?: string | null;
  relatedListingLandlordId?: string | null;
  relatedListingLandlordName?: string | null;
  relatedListingId?: string | null;
  attachments?: unknown[] | null;
  status: string;
  priority: string;
  reportedLandlordId?: string | null;
  reportedLandlordName?: string | null;
  landlordInquiryNote?: string | null;
  landlordInquirySentAt?: string | null;
  landlordResponse?: string | null;
  landlordRespondedAt?: string | null;
  handledBySupportId?: string | null;
  handledBySupportName?: string | null;
  claimedAt?: string | null;
  supportReply?: string | null;
  supportRepliedAt?: string | null;
  adminRespondedAt?: string | null;
  supportResolutionNote?: string | null;
  escalatedToAdminAt?: string | null;
  escalationReason?: string | null;
  recommendedAdminAction?: string | null;
  adminResponse?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt?: string | null;
};

export type SupportActionType = "claim" | "reply" | "dismiss" | "request_landlord_response" | "resolve" | "escalate_to_admin";

export type SupportActionPayload = {
  operationId: string;
  action: SupportActionType;
  note?: string;
  reportedLandlordId?: string | null;
  recommendedAdminAction?: string | null;
};

const tabs = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "awaiting_landlord", label: "Awaiting Landlord" },
  { value: "escalated", label: "Escalated" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Dismissed" },
  { value: "all", label: "All" },
];

export async function submitSupportAction(
  userId: string,
  ticketId: string,
  payload: SupportActionPayload,
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await fetch(`/api/support-desk/tickets/${encodeURIComponent(ticketId)}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-expected-user-id": userId,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: json.error || "Action could not be completed." };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Network error. Please try again." };
  }
}

export async function loadSupportDeskTickets(
  userId: string,
  status: string,
  search: string,
  signal?: AbortSignal,
): Promise<SupportDeskTicket[]> {
  const allTickets: SupportDeskTicket[] = [];
  const seenIds = new Set<string>();
  const batchSize = 100;
  let cursorCreatedAt: string | undefined;
  let cursorId: string | undefined;

  while (true) {
    const query = new URLSearchParams({
      status,
      limit: String(batchSize),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(cursorCreatedAt && cursorId ? { cursorCreatedAt, cursorId } : {}),
    });
    const res = await fetch(`/api/support-desk/tickets?${query.toString()}`, {
      headers: { "x-expected-user-id": userId },
      signal,
    });
    if (signal?.aborted) return allTickets;
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || "Failed to load tickets.");
    }
    const batch: SupportDeskTicket[] = Array.isArray(json.tickets) ? json.tickets : [];
    const previousSize = seenIds.size;
    for (const item of batch) {
      if (item?.id && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        allTickets.push(item);
      }
    }
    if (batch.length < batchSize || seenIds.size === previousSize) break;
    const last = batch[batch.length - 1];
    if (!last?.createdAt || !last?.id) break;
    cursorCreatedAt = last.createdAt;
    cursorId = last.id;
  }

  return allTickets;
}

export function SupportDeskQueue({
  userId,
  initialStatus = "open",
  initialTickets,
  initialLoaded = false,
  initialView = "tickets",
  highlightTicketId = null,
  highlightReportId = null,
}: {
  userId: string;
  initialStatus?: string;
  initialTickets?: SupportDeskTicket[];
  initialLoaded?: boolean;
  initialView?: "tickets" | "reports";
  highlightTicketId?: string | null;
  highlightReportId?: string | null;
}) {
  const [view, setView] = useState(initialView);
  const [preview, setPreview] = useState<{ url: string; title: string; mimeType?: string } | null>(null);
  const tickets = useQueueData(loadAllTickets, userId, initialLoaded ? initialTickets : undefined);
  const reports = useQueueData(loadAbuseReports, userId);
  const openAttachment = async (ticketId: string, storagePath: string, signal: AbortSignal) => {
    try {
      const res = await fetch(
        `/api/support/tickets/${encodeURIComponent(ticketId)}/attachments?path=${encodeURIComponent(storagePath)}`,
        { headers: { "x-expected-user-id": userId }, signal },
      );
      const json = await res.json();
      if (signal.aborted) return;
      if (!res.ok || typeof json.signedUrl !== "string") {
        notify("error", "support-attachment-open", json.error || "Attachment could not be opened.");
        return;
      }
      setPreview({
        url: json.signedUrl,
        title: typeof json.fileName === "string" ? json.fileName : "Attachment",
        mimeType: typeof json.mimeType === "string" ? json.mimeType : undefined,
      });
    } catch {
      if (!signal.aborted) notify("error", "support-attachment-open", "Attachment could not be opened.");
    }
  };

  return (
    <section aria-label="Support desk queue" className="grid gap-5">
      <div role="group" aria-label="Queue type" className="grid w-full grid-cols-2 gap-1 rounded-xl border border-border bg-muted p-1 sm:w-fit">
        {([{ id: "tickets", title: "Support Tickets", data: tickets }, { id: "reports", title: "Abuse Reports", data: reports }] as const).map(({ id, title, data }) => (
          <Button key={id} variant={view === id ? "primary" : "ghost"} aria-pressed={view === id} onClick={() => setView(id)}>
            {title}
            {data.complete && data.items && (
              <span className="rounded-md bg-background/20 px-1.5 py-0.5 text-xs tabular-nums" aria-label={`${data.items.filter((item) => item.status === "open").length} open of ${data.items.length} total`}>
                {data.items.filter((item) => item.status === "open").length}/{data.items.length}
              </span>
            )}
          </Button>
        ))}
      </div>
      <div hidden={view !== "reports"}>
        <SupportDeskAbuseReports userId={userId} data={reports} active={view === "reports"} highlightReportId={highlightReportId} />
      </div>
      <div hidden={view !== "tickets"}>
        <QueuePanel
          active={view === "tickets"}
          data={tickets}
          statuses={tabs}
          initialStatus={initialStatus}
          highlightId={highlightTicketId}
          kind="tickets"
          matches={(ticket, search) => [ticket.ticketNumber, ticket.subject, ticket.description, ticket.requesterName, ticket.requesterEmail, ticket.reportedLandlordName, ticket.relatedListingLandlordName, ticket.relatedListingTitle, ticket.relatedListingId].some((term) => term?.toLowerCase().includes(search))}
          renderRow={(ticket, inspect, highlighted) => (
            <QueueRow item={ticket} key={ticket.id} highlighted={highlighted} inspect={inspect}
              reference={ticket.ticketNumber}
              title={ticket.subject}
              owner={ticket.requesterName || "Anonymous requester"}
              role={ticket.requesterRole}
              context={ticket.relatedListingTitle || ticket.relatedListingId}
              priority={ticket.priority}
              attachmentCount={ticketAttachments(ticket).length}
            />
          )}
          renderDetails={(ticket, close, updated) => (
            <RecordDialog
              title={ticket.subject}
              reference={ticket.ticketNumber || "Support ticket"}
              id={ticket.id}
              actions={ticketActions(ticket)}
              lockedMessage={ticketLock(ticket.status)}
              close={close}
              updated={updated}
              submit={(action, fields) => submitSupportAction(userId, ticket.id, {
                ...fields,
                action,
                ...(action === "request_landlord_response" && {
                  reportedLandlordId: ticket.reportedLandlordId || ticket.relatedListingLandlordId,
                }),
              })}
            >
              <TicketDetails ticket={ticket} openAttachment={openAttachment} />
            </RecordDialog>
          )}
        />
      </div>
      <MediaPreviewModal open={!!preview} onClose={() => setPreview(null)} url={preview?.url ?? null} title={preview?.title ?? "Attachment"} mimeType={preview?.mimeType} />
    </section>
  );
}

function loadAllTickets(userId: string, signal: AbortSignal) {
  return loadSupportDeskTickets(userId, "all", "", signal);
}
