"use client";

import { useEffect, useRef } from "react";
import { Paperclip } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { statusBadgeVariant } from "@/features/admin/status-badge";
import { QueueDate, formatLabel, type QueueAction } from "./QueuePanel";
import type { SupportActionType, SupportDeskTicket } from "./SupportDeskQueue";

export function ticketActions(ticket: SupportDeskTicket): QueueAction<SupportActionType>[] {
  if (ticketLock(ticket.status)) return [];
  return [
    ...(ticket.status === "open" ? [{ id: "claim", label: "Claim / Start Review", primary: true } as const] : []),
    { id: "reply", label: "Reply to Requester", noteLabel: "Reply to requester", maxLength: 2000 },
    ...(ticket.status !== "awaiting_landlord" && (ticket.reportedLandlordId || ticket.relatedListingLandlordId)
      ? [{ id: "request_landlord_response", label: "Request Landlord Response", noteLabel: "Inquiry to landlord" } as const]
      : []),
    { id: "resolve", label: "Mark Settled & Resolved", noteLabel: "Settlement and resolution note", primary: ticket.status !== "open" },
    { id: "dismiss", label: "Dismiss / Close", noteLabel: "Reason for dismissal", warning: "This closes the ticket as dismissed and ends support review." },
    { id: "escalate_to_admin", label: "Escalate to Admin", noteLabel: "Escalation reason", warning: "This transfers the ticket to Admin and locks support actions." },
  ];
}

export function ticketLock(status: string) {
  switch (status) {
    case "open":
    case "in_progress":
    case "awaiting_landlord":
      return;
    case "escalated":
      return "Admin is reviewing this ticket. Support actions are locked.";
    case "resolved":
      return "This ticket is resolved. Support actions are locked.";
    case "closed":
      return "This ticket was dismissed. Support actions are locked.";
    default:
      return "Support actions are unavailable for this ticket.";
  }
}

export function ticketAttachments(ticket: SupportDeskTicket) {
  return (Array.isArray(ticket.attachments) ? ticket.attachments : []).filter((file): file is { storagePath: string; fileName?: string } =>
    typeof file === "object" && file !== null && "storagePath" in file && typeof file.storagePath === "string" && Boolean(file.storagePath),
  );
}

export function TicketTimeline({ ticket }: { ticket: SupportDeskTicket }) {
  const events = [
    { title: "Submitted", date: ticket.createdAt },
    { title: "Claimed", date: ticket.claimedAt, note: ticket.claimedAt ? ticket.handledBySupportName : null },
    { title: "Support reply", date: ticket.supportRepliedAt, note: ticket.supportReply },
    { title: "Landlord inquiry sent", date: ticket.landlordInquirySentAt, note: ticket.landlordInquiryNote },
    { title: "Landlord reply", date: ticket.landlordRespondedAt, note: ticket.landlordResponse },
    { title: "Escalated to Admin", date: ticket.escalatedToAdminAt, note: ticket.escalationReason, recommendation: ticket.recommendedAdminAction },
    { title: "Admin reply", date: ticket.adminRespondedAt, note: ticket.adminResponse },
    { title: ticket.status === "closed" ? "Dismissed" : "Resolved", date: ticket.resolvedAt, note: ticket.supportResolutionNote },
  ].filter((event) => event.date || event.note)
    .sort((a, b) => {
      const timestamp = (event: typeof a) => {
        const date = event.date ?? (event.title === "Admin reply" ? ticket.resolvedAt : null);
        const milliseconds = date ? Date.parse(date) : NaN;
        return Number.isNaN(milliseconds) ? Infinity : milliseconds;
      };
      return timestamp(a) - timestamp(b);
    });

  return (
    <section className="grid gap-2">
      <h3 className="m-0 font-semibold">Activity timeline</h3>
      <ol className="m-0 list-none border-l border-border pl-4">
        {events.map(({ title, date, note, recommendation }) => (
          <li key={title} className="relative pb-4 last:pb-0 before:absolute before:-left-[21px] before:top-1.5 before:size-2 before:rounded-full before:bg-action">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <strong className="text-sm font-medium">{title}</strong>
              {date && <span className="text-xs text-muted-foreground"><QueueDate date={date} /></span>}
            </div>
            {note && <p className="m-0 mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{note}</p>}
            {recommendation && <p className="m-0 mt-1 text-sm text-muted-foreground">Recommended: {formatLabel(recommendation)}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TicketDetails({
  ticket, openAttachment,
}: {
  ticket: SupportDeskTicket;
  openAttachment: (id: string, path: string, signal: AbortSignal) => Promise<void>;
}) {
  const attachmentRequest = useRef<AbortController | null>(null);
  useEffect(() => () => attachmentRequest.current?.abort(), []);
  const attachments = ticketAttachments(ticket);
  const listing = ticket.relatedListingTitle || ticket.relatedListingId;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap gap-2">
        <Badge variant={statusBadgeVariant(ticket.status)}>{formatLabel(ticket.status)}</Badge>
        <Badge variant="outline">{formatLabel(ticket.category)}</Badge>
        <Badge variant={ticket.priority === "high" || ticket.priority === "urgent" ? "destructive" : "outline"}>{formatLabel(ticket.priority)} priority</Badge>
      </div>
      <dl className="m-0 grid gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Requester</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2 font-medium">
            {ticket.requesterName || "Anonymous"}
            {ticket.requesterRole && <Badge variant="outline">{formatLabel(ticket.requesterRole)}</Badge>}
          </dd>
          {ticket.requesterEmail && <dd className="m-0 text-muted-foreground">{ticket.requesterEmail}</dd>}
        </div>
        <div><dt className="text-muted-foreground">Handler</dt><dd className="m-0 font-medium">{ticket.handledBySupportName || (ticket.handledBySupportId ? "Assigned support agent" : "Unassigned")}</dd></div>
        {listing && <div><dt className="text-muted-foreground">Related listing</dt><dd className="m-0 font-medium">{listing}</dd></div>}
        {(ticket.reportedLandlordId || ticket.relatedListingLandlordId || ticket.reportedLandlordName) && (
          <div><dt className="text-muted-foreground">Landlord</dt><dd className="m-0 font-medium">{ticket.reportedLandlordName || (!ticket.reportedLandlordId && ticket.relatedListingLandlordName) || "Linked landlord"}</dd></div>
        )}
      </dl>
      <section className="grid gap-1">
        <h3 className="m-0 font-semibold">Description</h3>
        <p className="m-0 whitespace-pre-wrap text-sm">{ticket.description}</p>
      </section>
      {attachments.length > 0 && (
        <section className="grid gap-2">
          <h3 className="m-0 font-semibold">Attachments</h3>
          <div className="flex flex-wrap gap-2">
            {attachments.map((file) => (
              <Button key={file.storagePath} size="sm" variant="outline" onClick={() => {
                attachmentRequest.current?.abort();
                const controller = new AbortController();
                attachmentRequest.current = controller;
                void openAttachment(ticket.id, file.storagePath, controller.signal);
              }}>
                <Paperclip size={14} aria-hidden="true" />
                {typeof file.fileName === "string" ? file.fileName : "Attachment"}
              </Button>
            ))}
          </div>
        </section>
      )}
      <TicketTimeline ticket={ticket} />
    </div>
  );
}
