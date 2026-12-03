import Link from "next/link";
import { Clock, Download } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { statusBadgeVariant } from "@/features/admin/status-badge";
import { SUPPORT_STATUS_LABELS, type SupportTicketRecord } from "@/lib/support/constants";
import { SupportTicketReplies } from "./support-ticket-helpers";

export function SupportGuestStatus({
  guestLookupLoading,
  guestLookupError,
  guestLookupTicket,
  handleDownloadAttachment,
}: {
  guestLookupLoading: boolean;
  guestLookupError: string | null;
  guestLookupTicket: SupportTicketRecord | null;
  handleDownloadAttachment: (ticketId: string, storagePath: string) => Promise<void>;
}) {
  return (
    <>
      {(guestLookupLoading || guestLookupError || guestLookupTicket) && (
        <section
          className="rounded-2xl border border-border/70 bg-card p-5 text-card-foreground shadow-sm sm:p-6"
          aria-label="Guest ticket status"
        >
          <h2 className="m-0 text-base font-semibold">Ticket status</h2>
          {guestLookupLoading ? (
            <div className="mt-3 space-y-2" role="status">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-full" />
            </div>
          ) : guestLookupError ? (
            <Alert variant="error" className="mt-3">
              <p className="m-0 text-xs">{guestLookupError}</p>
            </Alert>
          ) : guestLookupTicket ? (
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-foreground">
                  {guestLookupTicket.ticketNumber}
                </span>
                <Badge variant={statusBadgeVariant(guestLookupTicket.status)}>
                  {SUPPORT_STATUS_LABELS[guestLookupTicket.status] ?? guestLookupTicket.status}
                </Badge>
              </div>
              <p className="m-0 text-sm font-semibold text-foreground">{guestLookupTicket.subject}</p>
              <p className="m-0 whitespace-pre-wrap text-foreground/90">{guestLookupTicket.description}</p>
              {guestLookupTicket.attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {guestLookupTicket.attachments.map((att) => (
                    <button
                      key={att.storagePath || att.fileName}
                      type="button"
                      onClick={() => handleDownloadAttachment(guestLookupTicket.id, att.storagePath)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                    >
                      <Download size={11} aria-hidden="true" />
                      <span className="max-w-32 truncate">{att.fileName}</span>
                    </button>
                  ))}
                </div>
              )}
              <SupportTicketReplies
                supportResolutionNote={guestLookupTicket.supportResolutionNote}
                adminResponse={guestLookupTicket.adminResponse}
                emptyMessage="No support or admin reply yet. Check back using this private link."
              />
            </div>
          ) : null}
        </section>
      )}

      {/* Guest Sign-In Guidance Card */}
      <section
        className="rounded-2xl border border-border/70 bg-card p-5 text-card-foreground shadow-sm sm:p-6"
        aria-labelledby="guest-guidance-heading"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
            <Clock size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 id="guest-guidance-heading" className="m-0 text-base font-semibold">
              Track your requests
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Sign in before submitting a request to track tickets in your account and receive notifications. Signing in later does not recover earlier guest requests, so bookmark the private status link shown after submitting as a guest.
            </p>
            <div className="mt-4">
              <Link
                href="/login?next=%2Fsupport"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Sign in to track requests
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
