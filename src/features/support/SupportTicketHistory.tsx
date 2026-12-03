import { ChevronDown, Clock, Headset, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Empty } from "@/components/ui/Empty";
import { Skeleton } from "@/components/ui/Skeleton";
import { statusBadgeVariant } from "@/features/admin/status-badge";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_LABELS, type SupportTicketRecord } from "@/lib/support/constants";
import { cn } from "@/lib/utils";
import { SupportTicketDetail } from "./SupportTicketDetail";
import { formatTicketDate } from "./support-ticket-helpers";

export function SupportTicketHistory({
  tickets,
  historyLoading,
  historyError,
  expandedTicketIds,
  localHighlightId,
  fetchTickets,
  toggleTicketExpanded,
  handleDownloadAttachment,
}: {
  tickets: SupportTicketRecord[];
  historyLoading: boolean;
  historyError: string | null;
  expandedTicketIds: ReadonlySet<string>;
  localHighlightId: string | null;
  fetchTickets: () => Promise<void>;
  toggleTicketExpanded: (id: string) => void;
  handleDownloadAttachment: (ticketId: string, storagePath: string) => Promise<void>;
}) {
  return (
    <section
      className="rounded-2xl border border-border/70 bg-card p-5 text-card-foreground shadow-sm sm:p-6"
      aria-labelledby="ticket-history-heading"
      aria-label="Your support requests"
    >
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock size={18} className="text-action" aria-hidden="true" />
          <h2 id="ticket-history-heading" className="m-0 text-base font-semibold">
            Your support requests
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void fetchTickets()}
          disabled={historyLoading}
          aria-label="Refresh support requests"
          className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={14} className={historyLoading ? "animate-spin" : ""} />
        </button>
      </header>

      {historyError && (
        <Alert variant="error" className="mb-4">
          <p className="m-0 text-xs">{historyError}</p>
          <button
            type="button"
            onClick={() => void fetchTickets()}
            className="mt-2 text-xs font-semibold underline"
          >
            Try again
          </button>
        </Alert>
      )}

      {historyLoading && tickets.length === 0 ? (
        <div className="space-y-3" role="status" aria-label="Loading support tickets">
          <span className="sr-only">Loading your support tickets…</span>
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-xl border border-border/70 bg-card p-3 space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <Empty className="p-6">
          <Headset size={24} className="text-muted-foreground" aria-hidden="true" />
          <p className="m-0 text-sm font-semibold">No support requests yet</p>
          <p className="m-0 text-xs text-muted-foreground">
            When you submit a request, you can monitor status updates and admin replies here.
          </p>
        </Empty>
      ) : (
        <ul className="list-none space-y-3 p-0 m-0">
          {tickets.map((t) => {
            const isExpanded = expandedTicketIds.has(t.id);
            const isHighlighted = localHighlightId === t.id;

            return (
              <li
                key={t.id}
                className={cn(
                  "rounded-xl border bg-card p-3.5 transition-all text-xs",
                  isHighlighted
                    ? "border-action ring-2 ring-action/20"
                    : "border-border/80 hover:border-action/40"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-foreground">
                    {t.ticketNumber}
                  </span>
                  <Badge variant={statusBadgeVariant(t.status)}>
                    {SUPPORT_STATUS_LABELS[t.status] ?? t.status}
                  </Badge>
                </div>

                <p className="mt-1 font-semibold text-sm text-foreground leading-snug">
                  {t.subject}
                </p>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground">
                  <span>{SUPPORT_CATEGORY_LABELS[t.category] ?? t.category}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={t.createdAt}>{formatTicketDate(t.createdAt)}</time>
                </div>

                {/* Expandable toggle */}
                <div className="mt-2 flex items-center justify-between border-t border-border/50 pt-2">
                  <button
                    type="button"
                    onClick={() => toggleTicketExpanded(t.id)}
                    aria-expanded={isExpanded}
                    className="inline-flex items-center gap-1 font-medium text-action hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
                  >
                    <span>{isExpanded ? "Hide details" : "View details"}</span>
                    <ChevronDown
                      size={13}
                      className={cn("transition-transform duration-200", isExpanded && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {isExpanded && (
                  <SupportTicketDetail
                    ticket={t}
                    onDownloadAttachment={handleDownloadAttachment}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
