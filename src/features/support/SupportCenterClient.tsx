"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, HelpCircle } from "lucide-react";
import { MediaPreviewModal } from "@/components/ui/MediaPreviewModal";
import { BrandLogo } from "@/components/brand";
import { notify } from "@/components/ui/AppToaster";
import { cn } from "@/lib/utils";
import type { SupportTicketRecord } from "@/lib/support/constants";
import type { SupportFieldErrors } from "@/lib/support/validation";
import { SupportGuestStatus } from "./SupportGuestStatus";
import { SupportLandlordComplaints } from "./SupportLandlordComplaints";
import { SupportRequestForm } from "./SupportRequestForm";
import { SupportTicketHistory } from "./SupportTicketHistory";
import { generateUuid } from "./support-ticket-helpers";

const LandlordMobileNav = dynamic(
  () => import("@/features/landlord/LandlordMobileNav").then((module) => module.LandlordMobileNav),
  { ssr: false },
);

export interface SupportCenterClientProps {
  authenticated: boolean;
  userId?: string | null;
  initialName?: string;
  initialEmail?: string;
  userRole?: string | null;
  backHref: string;
  backLabel: string;
  highlightTicketId?: string | null;
  guestToken?: string | null;
  initialTickets?: SupportTicketRecord[];
  initialGuestTicket?: SupportTicketRecord | null;
  initialErrors?: SupportFieldErrors;
}

export function SupportCenterClient({
  authenticated,
  userId = null,
  initialName = "",
  initialEmail = "",
  userRole = null,
  backHref,
  backLabel,
  highlightTicketId = null,
  guestToken = null,
  initialTickets = [],
  initialGuestTicket = null,
  initialErrors = {},
}: SupportCenterClientProps) {
  // Guest status lookup state (via ?ticket=<id>#token=<token>)
  const [hashGuestToken, setHashGuestToken] = useState<string | null>(guestToken);
  const activeGuestToken = guestToken ?? hashGuestToken;
  const [guestLookupTicket, setGuestLookupTicket] = useState<SupportTicketRecord | null>(initialGuestTicket);
  const [guestLookupLoading, setGuestLookupLoading] = useState(
    Boolean(!authenticated && highlightTicketId && activeGuestToken && !initialGuestTicket),
  );
  const [guestLookupError, setGuestLookupError] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; title: string; mimeType?: string | null } | null>(null);

  useEffect(() => {
    if (authenticated || guestToken || typeof window === "undefined") return;
    const hashToken = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token")?.trim() || null;
    if (hashToken) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate guest token from URL fragment on mount
      setHashGuestToken(hashToken);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, [authenticated, guestToken]);

  // Request History State (Authenticated users)
  const [tickets, setTickets] = useState<SupportTicketRecord[]>(initialTickets);
  const [awaitingLandlordComplaints, setAwaitingLandlordComplaints] = useState<SupportTicketRecord[]>([]);
  const [landlordComplaintsError, setLandlordComplaintsError] = useState<string | null>(null);
  const [landlordResponseText, setLandlordResponseText] = useState<Record<string, string>>({});
  const [landlordSubmittingId, setLandlordSubmittingId] = useState<string | null>(null);
  const [landlordResponseError, setLandlordResponseError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(authenticated && initialTickets.length === 0);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [expandedTicketIds, setExpandedTicketIds] = useState<Set<string>>(() =>
    highlightTicketId ? new Set([highlightTicketId]) : new Set(),
  );
  const [localHighlightId, setLocalHighlightId] = useState<string | null>(highlightTicketId);

  const historyAbortRef = useRef<AbortController | null>(null);

  const fetchTickets = useCallback(
    async (signal?: AbortSignal) => {
      if (!authenticated || !userId) return;
      setHistoryLoading(true);
      setHistoryError(null);
      setLandlordComplaintsError(null);

      try {
        const response = await fetch("/api/support/tickets", {
          signal,
          headers: {
            "x-expected-user-id": userId,
          },
        });
        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          const message =
            payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Failed to load support requests. Please try again.";
          throw new Error(message);
        }

        if (signal?.aborted) return;
        const ticketList: SupportTicketRecord[] = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.tickets)
            ? payload.tickets
            : [];
        setTickets(ticketList);
        setAwaitingLandlordComplaints(Array.isArray(payload?.awaitingLandlordComplaints) ? payload.awaitingLandlordComplaints : []);
        setLandlordComplaintsError(typeof payload?.landlordComplaintsError === "string" ? payload.landlordComplaintsError : null);
      } catch (err) {
        if (signal?.aborted) return;
        setHistoryError(
          err instanceof Error ? err.message : "Failed to load support requests."
        );
      } finally {
        if (!signal?.aborted) {
          setHistoryLoading(false);
        }
      }
    },
    [authenticated, userId]
  );

  const handleLandlordResponse = async (ticketId: string) => {
    if (!userId || landlordSubmittingId) return;
    const responseText = (landlordResponseText[ticketId] ?? "").trim();
    if (responseText.length < 5) {
      setLandlordResponseError("Please provide a response of at least 5 characters.");
      return;
    }
    setLandlordSubmittingId(ticketId);
    setLandlordResponseError(null);
    try {
      const response = await fetch(`/api/support/tickets/${encodeURIComponent(ticketId)}/respond`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-expected-user-id": userId },
        body: JSON.stringify({ operationId: generateUuid(), response: responseText }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || "Could not submit your response.");
      }
      notify("success", "support-landlord-response", "Your response has been sent to Customer Support.");
      setLandlordResponseText((previous) => ({ ...previous, [ticketId]: "" }));
      await fetchTickets();
    } catch (err) {
      setLandlordResponseError(err instanceof Error ? err.message : "Could not submit your response.");
    } finally {
      setLandlordSubmittingId(null);
    }
  };

  useEffect(() => {
    if (!authenticated || !userId) return;
    const controller = new AbortController();
    historyAbortRef.current = controller;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch triggers async state update with abort handling
    void fetchTickets(controller.signal);

    return () => {
      controller.abort();
    };
  }, [authenticated, userId, fetchTickets]);

  useEffect(() => {
    if (authenticated || !highlightTicketId || !activeGuestToken) return;
    const controller = new AbortController();
    (async () => {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      setGuestLookupLoading(true);
      setGuestLookupError(null);
      try {
        const res = await fetch(
          `/api/support/tickets/${encodeURIComponent(highlightTicketId)}`,
          {
            headers: { "x-support-token": activeGuestToken },
            signal: controller.signal,
          },
        );
        const payload = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!res.ok || !payload?.ticket) {
          setGuestLookupError(payload?.error ?? "Could not load ticket status.");
          setGuestLookupTicket(null);
        } else {
          setGuestLookupTicket(payload.ticket as SupportTicketRecord);
        }
      } catch {
        if (!controller.signal.aborted) {
          setGuestLookupError("Could not load ticket status.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setGuestLookupLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [authenticated, highlightTicketId, activeGuestToken]);

  useEffect(() => {
    if (highlightTicketId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync external highlightTicketId prop change
      setLocalHighlightId(highlightTicketId);
      setExpandedTicketIds((prev) => new Set([...prev, highlightTicketId]));
    }
  }, [highlightTicketId]);

  function toggleTicketExpanded(id: string) {
    setExpandedTicketIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDownloadAttachment(ticketId: string, storagePath: string) {
    try {
      const query = new URLSearchParams({ path: storagePath });
      const headers: Record<string, string> = {};
      if (userId) headers["x-expected-user-id"] = userId;
      if (!authenticated && activeGuestToken) {
        headers["x-support-token"] = activeGuestToken;
      }
      const response = await fetch(
        `/api/support/tickets/${encodeURIComponent(ticketId)}/attachments?${query.toString()}`,
        {
          headers: Object.keys(headers).length > 0 ? headers : undefined,
        }
      );
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.url) {
        notify("error", "support-download-error", data?.error ?? "Attachment could not be opened.");
        return;
      }
      setPreviewAttachment({
        url: data.url,
        title: typeof data.fileName === "string" && data.fileName ? data.fileName : "Attachment",
        mimeType: typeof data.mimeType === "string" ? data.mimeType : null,
      });
    } catch {
      notify("error", "support-download-error", "Attachment could not be opened.");
    }
  }

  function handleTicketCreated(ticket: SupportTicketRecord) {
    setTickets((prev) => [ticket, ...prev]);
    setLocalHighlightId(ticket.id);
    setExpandedTicketIds((prev) => new Set([...prev, ticket.id]));
  }

  const isLandlordMobile = userRole === "landlord" && authenticated;

  return (
    <main className="relative isolate min-h-[100dvh] overflow-x-clip bg-background text-foreground">
      <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <header className="sticky top-3 z-20 flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-white/90 p-3 shadow-sm backdrop-blur-sm dark:bg-slate-950/90 sm:px-5">
          <Link
            href={backHref}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/help"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <HelpCircle size={15} aria-hidden="true" />
              <span>Help Center</span>
            </Link>
            <BrandLogo className="h-auto w-28 sm:w-32" />
          </div>
        </header>

        <div
          className={cn(
            "relative z-10 mt-6 space-y-8 sm:mt-8",
            isLandlordMobile ? "pb-[calc(5rem+env(safe-area-inset-bottom))]" : "pb-16"
          )}
        >
          {/* Header Card */}
          <section className="rounded-2xl border border-border/70 bg-white/90 p-5 shadow-sm backdrop-blur-sm dark:bg-slate-950/90 sm:p-6">
            <p className="m-0 text-xs font-bold uppercase tracking-[.14em] text-action">
              Support &amp; Inquiries
            </p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="m-0 text-3xl font-bold tracking-tight sm:text-4xl">
                  Contact support
                </h1>
                <p className="mb-0 mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Have a question, technical issue, or safety report? Submit your request below and our team will get back to you within one business day.
                </p>
              </div>
              <Link
                href="/help"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <HelpCircle size={18} aria-hidden="true" />
                <span>Browse FAQ</span>
              </Link>
            </div>
          </section>

          {/* Main Grid: Form + History/Info */}
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,.65fr)]">
            {/* Left Column: Contact Support Form */}
            <SupportRequestForm
              authenticated={authenticated}
              userId={userId}
              userRole={userRole}
              initialName={initialName}
              initialEmail={initialEmail}
              initialErrors={initialErrors}
              onTicketCreated={handleTicketCreated}
            />

            {/* Right Column: Request History (Authenticated) or Sign-in Guidance (Guest) */}
            <aside className="space-y-6">
              {authenticated && userRole === "landlord" && (awaitingLandlordComplaints.length > 0 || landlordComplaintsError) && (
                <SupportLandlordComplaints
                  awaitingLandlordComplaints={awaitingLandlordComplaints}
                  landlordComplaintsError={landlordComplaintsError}
                  landlordResponseError={landlordResponseError}
                  landlordResponseText={landlordResponseText}
                  setLandlordResponseText={setLandlordResponseText}
                  landlordSubmittingId={landlordSubmittingId}
                  handleLandlordResponse={handleLandlordResponse}
                />
              )}
              {authenticated ? (
                <SupportTicketHistory
                  tickets={tickets}
                  historyLoading={historyLoading}
                  historyError={historyError}
                  expandedTicketIds={expandedTicketIds}
                  localHighlightId={localHighlightId}
                  fetchTickets={fetchTickets}
                  toggleTicketExpanded={toggleTicketExpanded}
                  handleDownloadAttachment={handleDownloadAttachment}
                />
              ) : (
                <SupportGuestStatus
                  guestLookupLoading={guestLookupLoading}
                  guestLookupError={guestLookupError}
                  guestLookupTicket={guestLookupTicket}
                  handleDownloadAttachment={handleDownloadAttachment}
                />
              )}

              {/* Self-Service Help Callout */}
              <section className="rounded-2xl border border-border/70 bg-card/60 p-5 text-card-foreground shadow-xs">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-action/10 text-action">
                    <HelpCircle size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="m-0 text-sm font-semibold text-foreground">
                      Need answers faster?
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Check our Help Center for instant answers about map search, rental shortlists, landlord permit verification, and payment safety.
                    </p>
                    <Link
                      href="/help"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-action hover:underline"
                    >
                      <span>Explore Help Center</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
      {isLandlordMobile && userId && <LandlordMobileNav userId={userId} />}
      <MediaPreviewModal
        open={Boolean(previewAttachment)}
        onClose={() => setPreviewAttachment(null)}
        url={previewAttachment?.url ?? null}
        title={previewAttachment?.title ?? "Attachment"}
        mimeType={previewAttachment?.mimeType}
      />
    </main>
  );
}
