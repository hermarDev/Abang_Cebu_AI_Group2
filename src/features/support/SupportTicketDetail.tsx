"use client";

import { Download } from "lucide-react";
import type { SupportTicketRecord } from "@/lib/support/constants";
import { SupportTicketReplies } from "./support-ticket-helpers";

export function SupportTicketDetail({
  ticket,
  onDownloadAttachment,
}: {
  ticket: SupportTicketRecord;
  onDownloadAttachment: (ticketId: string, storagePath: string) => void;
}) {
  return (
    <div className="mt-3 space-y-2.5 border-t border-border/60 pt-2.5">
      <div>
        <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Your description
        </p>
        <p className="m-0 mt-1 whitespace-pre-wrap text-foreground/90 leading-relaxed">
          {ticket.description}
        </p>
      </div>

      {ticket.relatedListingId && (
        <div>
          <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Related listing
          </p>
          <p className="m-0 mt-0.5 font-mono text-[11px] text-muted-foreground break-all">
            {ticket.relatedListingId}
          </p>
        </div>
      )}

      {ticket.attachments && ticket.attachments.length > 0 && (
        <div>
          <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Attachments
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {ticket.attachments.map((attachment) => (
              <button
                key={attachment.storagePath || attachment.fileName}
                type="button"
                onClick={() => onDownloadAttachment(ticket.id, attachment.storagePath)}
                disabled={!attachment.storagePath}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer disabled:cursor-default disabled:opacity-75"
              >
                <Download size={11} aria-hidden="true" />
                <span className="max-w-32 truncate">{attachment.fileName}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Support Resolution & Admin Response Banners */}
      <SupportTicketReplies
        supportResolutionNote={ticket.supportResolutionNote}
        adminResponse={ticket.adminResponse}
      />
    </div>
  );
}
