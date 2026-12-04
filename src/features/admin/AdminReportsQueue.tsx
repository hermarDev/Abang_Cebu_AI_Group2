"use client";

import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import { Alert } from "@/components/ui/Alert";
import { notify } from "@/components/ui/AppToaster";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Empty } from "@/components/ui/Empty";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { AdminReasonField } from "./AdminReasonField";
import { adminCall, formatAdminDate, newOperationId, reasonProblem } from "./admin-api";
import { statusBadgeVariant } from "./status-badge";

export type EvidenceMessage = { id: string; senderId: string; body: string; createdAt: string; reported?: boolean };
export type AdminReport = {
  id: string;
  reporterName?: string | null;
  targetType: string;
  targetUserId?: string | null;
  targetUserName?: string | null;
  category: string;
  details: string;
  status: string;
  resolutionNote?: string | null;
  createdAt: string;
  evidenceSnapshot?: { messages?: EvidenceMessage[]; listing?: { title?: string; status?: string } } | null;
  isEscalatedSupportTicket?: boolean;
  ticketNumber?: string | null;
  subject?: string | null;
  requesterRole?: string | null;
  recommendedAdminAction?: string | null;
  escalationReason?: string | null;
  reportedLandlordId?: string | null;
  relatedListingId?: string | null;
  landlordInquiryNote?: string | null;
  landlordResponse?: string | null;
};
type Decision = "resolved" | "dismissed" | "return_to_cs";
const ticketDecisionStatuses = { resolved: "resolved", dismissed: "closed", return_to_cs: "in_progress" } satisfies Record<Decision, string>;
type Dialog = {
  report: AdminReport;
  decision: Decision;
  operationId: string;
  suspendOperationId: string;
  unpublishOperationId: string;
};

const tabs = [{ value: "open", label: "Escalated" }, { value: "resolved", label: "Resolved" }, { value: "dismissed", label: "Dismissed" }, { value: "all", label: "All" }] as const;
type QueueStatus = typeof tabs[number]["value"];
const ticketStatuses = { open: "escalated", resolved: "resolved", dismissed: "closed", all: "all" } satisfies Record<QueueStatus, string>;
const decisionLabels = { resolved: "Resolve", dismissed: "Dismiss", return_to_cs: "Return to CS" } satisfies Record<Decision, string>;
const label = (value: string) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const canDecide = (status: string) => status === "open" || status === "escalated";
const reportKey = (report: AdminReport) => `${report.isEscalatedSupportTicket ? "ticket" : "report"}-${report.id}`;

export const inspectReport = (userId: string, reportId: string) =>
  adminCall<{ report?: AdminReport }>(`/api/admin/reports/${reportId}?operationId=${newOperationId()}`, userId);

export const submitReportDecision = async (
  userId: string,
  { report, decision, operationId, suspendOperationId, unpublishOperationId }: Dialog,
  note: string,
  suspend: boolean,
  unpublish: boolean,
) => {
  const trimmedNote = note.trim();
  if (report.isEscalatedSupportTicket) {
    if (decision === "resolved") {
      if (suspend && !report.targetUserId) return { ok: false as const, message: "No account is linked to this escalation." };
      if (unpublish && !report.relatedListingId) return { ok: false as const, message: "No listing is linked to this escalation." };
      if (suspend && report.targetUserId) {
        const suspendResult = await adminCall(`/api/admin/accounts`, userId, {
          targetUserId: report.targetUserId,
          operationId: suspendOperationId,
          suspend: true,
          reason: trimmedNote,
          unpublishListings: false,
        });
        if (!suspendResult.ok) return suspendResult;
      }
      if (unpublish && report.relatedListingId) {
        const lifecycleResult = await adminCall(`/api/admin/properties/lifecycle`, userId, {
          propertyId: report.relatedListingId,
          operationId: unpublishOperationId,
          action: "unpublish",
          reason: trimmedNote,
        });
        if (!lifecycleResult.ok) return lifecycleResult;
      }
    }
    return adminCall<unknown>(`/api/admin/support/${report.id}`, userId, {
      operationId,
      status: ticketDecisionStatuses[decision],
      adminResponse: trimmedNote,
      reason: trimmedNote,
    });
  }

  return adminCall<unknown>(`/api/admin/reports/${report.id}`, userId, {
    operationId,
    decision,
    resolutionNote: trimmedNote,
    suspendTargetUser: decision === "resolved" && suspend,
    unpublishTargetListing: decision === "resolved" && unpublish,
  });
};

export function ReportRow({
  report,
  onInspect,
  onDecide,
  highlighted,
  rowRef,
}: {
  report: AdminReport;
  onInspect: (report: AdminReport) => void;
  onDecide: (report: AdminReport, decision: Decision) => void;
  highlighted?: boolean;
  rowRef?: Ref<HTMLLIElement>;
}) {
  return (
    <li ref={rowRef} className={`grid gap-3 rounded-xl border bg-card p-4 transition ${highlighted ? "border-action ring-2 ring-action/20" : "border-border hover:border-action/30"}`}>
      <div className="flex flex-wrap items-center gap-2">
        {report.isEscalatedSupportTicket ? (
          <Badge variant="destructive">Support Escalation</Badge>
        ) : (
          <Badge
            variant={
              report.category === "harassment" || report.category === "scam" || report.category === "safety"
                ? "destructive"
                : "outline"
            }
          >
            {label(report.category)}
          </Badge>
        )}
        <Badge variant={statusBadgeVariant(report.status === "escalated" ? "open" : report.status)}>{label(report.status)}</Badge>
        {report.recommendedAdminAction && (
          <Badge variant="destructive">Recommended: {label(report.recommendedAdminAction)}</Badge>
        )}
        <span className="text-sm text-muted-foreground">
          {report.isEscalatedSupportTicket ? report.ticketNumber ?? "Support ticket" : `${label(report.targetType)} report`} · {formatAdminDate(report.createdAt)}
        </span>
      </div>
      {report.subject && <h2 className="m-0 break-words text-base font-semibold">{report.subject}</h2>}
      <p className="m-0 text-sm text-muted-foreground">
        {report.isEscalatedSupportTicket ? "Requester" : "Reporter"}: <span className="font-medium text-foreground">{report.reporterName?.trim() || "Unknown"}</span>
        {report.requesterRole && ` (${label(report.requesterRole)})`}
        {" · "}Reported:{" "}
        <span className="font-medium text-foreground">{report.targetUserName?.trim() || "Unknown"}</span>
      </p>
      <p className="m-0 whitespace-pre-wrap break-words">{report.details}</p>
      {report.escalationReason && !report.isEscalatedSupportTicket && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          <span className="font-semibold">Escalated by Customer Support:</span> {report.escalationReason}
        </div>
      )}
      {report.resolutionNote && (
        <p className="m-0 text-sm text-muted-foreground">Resolution note: {report.resolutionNote}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => onInspect(report)}>
          Inspect evidence
        </Button>
        {canDecide(report.status) && (
          <>
            <Button size="sm" variant="primary" onClick={() => onDecide(report, "resolved")}>
              Resolve
            </Button>
            <Button size="sm" variant="outline" onClick={() => onDecide(report, "dismissed")}>
              Dismiss
            </Button>
            <Button size="sm" variant="outline" onClick={() => onDecide(report, "return_to_cs")}>
              Return to CS
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export function EvidenceView({ report }: { report: AdminReport }) {
  const messages = report.evidenceSnapshot?.messages ?? [];
  const listing = report.evidenceSnapshot?.listing;
  return (
    <div className="grid gap-3">
      {report.isEscalatedSupportTicket ? (
        <div className="grid gap-2 text-sm">
          <Alert variant="info">This complaint was escalated by Customer Support for administrative review and enforcement.</Alert>
          <p className="m-0 font-semibold text-foreground">{report.subject ?? "Escalation Summary"}</p>
          <p className="m-0 whitespace-pre-wrap break-words rounded-lg border border-border p-3 text-muted-foreground">
            {report.details}
          </p>
          {report.recommendedAdminAction && (
            <p className="m-0 text-xs font-semibold text-destructive">
              Recommended action: {label(report.recommendedAdminAction)}
            </p>
          )}
        </div>
      ) : (
        <>
          <Alert variant="info">
            Viewing this evidence is recorded in the admin audit log. Only the messages captured at report time are shown.
          </Alert>
          {listing && (
            <p className="m-0 text-sm">
              Listing: <span className="font-medium">{listing.title ?? "Untitled"}</span> ({listing.status ?? "unknown"})
            </p>
          )}
          {messages.length === 0 ? (
            !listing && <Empty>No message evidence was captured for this report.</Empty>
          ) : (
            <ol className="m-0 grid list-none gap-2 p-0">
              {messages.map((m) => (
                <li
                  key={m.id}
                  className={`rounded-lg border p-3 text-sm ${m.reported ? "border-destructive" : "border-border"}`}
                >
                  <p className="m-0 text-xs text-muted-foreground">
                    {m.senderId === report.targetUserId ? "Reported user" : "Reporter"} · {formatAdminDate(m.createdAt)}
                    {m.reported ? " · Reported message" : ""}
                  </p>
                  <p className="m-0 mt-1 whitespace-pre-wrap break-words">{m.body}</p>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

type AdminSupportTicket = {
  id: string;
  ticketNumber?: string | null;
  requesterName?: string | null;
  requesterRole?: string | null;
  reportedLandlordId?: string | null;
  reportedLandlordName?: string | null;
  category?: string | null;
  subject?: string | null;
  description?: string | null;
  status: string;
  escalationReason?: string | null;
  recommendedAdminAction?: string | null;
  adminResponse?: string | null;
  supportResolutionNote?: string | null;
  escalatedToAdminAt?: string | null;
  createdAt?: string;
  relatedListingId?: string | null;
};

export async function loadEscalations(userId: string, status: QueueStatus, signal?: AbortSignal): Promise<AdminReport[]> {
  const tickets: AdminSupportTicket[] = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const res = await fetch(`/api/admin/support?status=${ticketStatuses[status]}&limit=${limit}&offset=${offset}`, {
      cache: "no-store",
      headers: { "x-expected-user-id": userId },
      signal,
    });
    if (!res.ok) throw new Error("Escalated support tickets could not be loaded. Please retry.");
    const json = await res.json();
    if (!Array.isArray(json?.tickets)) throw new Error("Invalid response from admin support tickets.");
    tickets.push(...json.tickets);
    if (json.tickets.length < limit) break;
  }
  return tickets.filter((t) => Boolean(t?.escalatedToAdminAt)).map((t) => ({
    id: t.id,
    ticketNumber: t.ticketNumber,
    subject: t.subject,
    reporterName: t.requesterName,
    requesterRole: t.requesterRole,
    targetType: "support_escalation",
    targetUserId: t.reportedLandlordId,
    targetUserName: t.reportedLandlordName,
    category: t.category ?? "safety",
    details: `${t.description ?? ""}${t.escalationReason ? `\n\nEscalation reason: ${t.escalationReason}` : ""}`,
    status: t.status === "closed" ? "dismissed" : t.status,
    resolutionNote: t.adminResponse ?? t.supportResolutionNote,
    createdAt: t.escalatedToAdminAt || t.createdAt || new Date().toISOString(),
    isEscalatedSupportTicket: true,
    recommendedAdminAction: t.recommendedAdminAction,
    escalationReason: t.escalationReason,
    reportedLandlordId: t.reportedLandlordId,
    relatedListingId: t.relatedListingId,
  }));
}

async function loadReports(userId: string, status: QueueStatus, signal: AbortSignal): Promise<AdminReport[]> {
  const reports: AdminReport[] = [];
  const apiStatus = status === "open" ? "escalated" : status;
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const result = await adminCall<{ reports?: AdminReport[] }>(`/api/admin/reports?status=${apiStatus}&limit=${limit}&offset=${offset}`, userId, undefined, signal);
    if (!result.ok) throw new Error(result.message);
    if (!Array.isArray(result.data?.reports)) throw new Error("Invalid response from admin reports.");
    reports.push(...result.data.reports);
    if (result.data.reports.length < limit) return reports;
  }
}

export function AdminReportsQueue({ userId, initialStatus, highlightTicketId, highlightReportId }: {
  userId: string;
  initialStatus?: string;
  highlightTicketId?: string | null;
  highlightReportId?: string | null;
}) {
  const [status, setStatus] = useState(() => tabs.find((t) => t.value === (initialStatus === "closed" ? "dismissed" : initialStatus))?.value ?? "open");
  const [page, setPage] = useState<number | null>(null);
  const pageSize = 10;
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [evidence, setEvidence] = useState<AdminReport | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [note, setNote] = useState("");
  const [suspend, setSuspend] = useState(false);
  const [unpublish, setUnpublish] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const highlightedRow = useRef<HTMLLIElement>(null);
  const scrolledTo = useRef<string | null>(null);
  const followsDeepLink = useRef(true);
  const isHighlighted = useCallback((report: AdminReport) => (
    report.id === (report.isEscalatedSupportTicket ? highlightTicketId : highlightReportId)
  ), [highlightReportId, highlightTicketId]);

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      setReports(null);
      setError(null);
      try {
        // Active Admin queue only shows reports escalated by Customer Support.
        const [tickets, abuseReports] = await Promise.all([
          loadEscalations(userId, status, abort.signal),
          loadReports(userId, status, abort.signal),
        ]);
        if (abort.signal.aborted) return;
        const combined = [...tickets, ...abuseReports];
        if (followsDeepLink.current && !initialStatus && (highlightTicketId || highlightReportId) && status === "open" && !combined.some(isHighlighted)) {
          setStatus("all");
          return;
        }
        setReports(combined);
      } catch (err) {
        if (abort.signal.aborted) return;
        abort.abort();
        const msg = err instanceof Error ? err.message : "Escalations could not be loaded.";
        setError(msg);
        notify("error", "admin-reports-load", msg);
      }
    })();
    return () => abort.abort();
  }, [status, userId, reloadKey, initialStatus, highlightTicketId, highlightReportId, isHighlighted]);

  async function inspect(report: AdminReport) {
    if (report.isEscalatedSupportTicket) {
      setEvidence(report);
      return;
    }
    const result = await inspectReport(userId, report.id);
    if (result.ok && result.data.report) setEvidence(result.data.report);
    else notify("error", "admin-report-evidence", result.ok ? "Evidence could not be loaded." : result.message);
  }
  const decide = (report: AdminReport, decision: Decision) => {
    setDialog({ report, decision, operationId: newOperationId(), suspendOperationId: newOperationId(), unpublishOperationId: newOperationId() });
    setNote("");
    const isEscalated = decision === "resolved" && report.isEscalatedSupportTicket === true;
    const shouldSuspend = isEscalated && (report.recommendedAdminAction === "suspend_account" || report.recommendedAdminAction === "both");
    const shouldUnpublish = isEscalated && (report.recommendedAdminAction === "unpublish_listing" || report.recommendedAdminAction === "both");
    setSuspend(shouldSuspend);
    setUnpublish(shouldUnpublish);
    setDialogError(null);
  };
  const close = () => { if (!saving) setDialog(null); };

  async function confirm() {
    if (!dialog || saving || reasonProblem(note, 5)) return;
    setSaving(true);
    setDialogError(null);
    const result = await submitReportDecision(userId, dialog, note, suspend, unpublish);
    setSaving(false);
    if (!result.ok) { setDialogError(result.message); notify("error", "admin-report-decision", result.message); return; }
    const done = dialog;
    setDialog(null);
    setReports((list) => list?.filter((r) => reportKey(r) !== reportKey(done.report)) ?? list);
    const item = done.report.isEscalatedSupportTicket ? "Support ticket" : "Report";
    const outcome = done.decision === "return_to_cs" ? "returned to Customer Support" : done.decision;
    notify("success", "admin-report-decision", `${item} ${outcome}.`);
    if (status === "all") setReloadKey((k) => k + 1);
  }

  const resolving = dialog?.decision === "resolved";
  const returning = dialog?.decision === "return_to_cs";
  const actionLabel = dialog ? decisionLabels[dialog.decision] : "";
  const dialogItem = dialog?.report.isEscalatedSupportTicket ? "ticket" : "report";
  const totalPages = reports ? Math.max(1, Math.ceil(reports.length / pageSize)) : 1;
  const linkedIndex = reports?.findIndex(isHighlighted) ?? -1;
  const linkedPage = linkedIndex < 0 ? 1 : Math.floor(linkedIndex / pageSize) + 1;
  const validPage = Math.min(page ?? linkedPage, totalPages);
  const paginatedReports = reports ? reports.slice((validPage - 1) * pageSize, validPage * pageSize) : [];
  const linkedRow = paginatedReports.find(isHighlighted);
  const linkedRowKey = linkedRow ? reportKey(linkedRow) : null;

  useEffect(() => {
    if (!linkedRowKey || scrolledTo.current === linkedRowKey || !highlightedRow.current) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    highlightedRow.current.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "center" });
    scrolledTo.current = linkedRowKey;
  }, [linkedRowKey]);

  return <section aria-label="Escalation queue" className="grid gap-4">
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
      {tabs.map((t) => <Button key={t.value} size="sm" variant={status === t.value ? "primary" : "outline"} aria-pressed={status === t.value} onClick={() => { followsDeepLink.current = false; setStatus(t.value); setPage(1); }}>{t.label}</Button>)}
    </div>
    {error ? <Alert variant="error">{error} <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button></Alert>
      : reports === null ? <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      : reports.length === 0 ? <Empty>No escalations match this filter.</Empty>
      : <>
          <ul className="m-0 grid list-none gap-3 p-0">{paginatedReports.map((r) => <ReportRow key={reportKey(r)} report={r} onInspect={inspect} onDecide={decide} highlighted={isHighlighted(r)} rowRef={r === linkedRow ? highlightedRow : undefined} />)}</ul>
          <Pagination currentPage={validPage} totalPages={totalPages} totalItems={reports.length} pageSize={pageSize} onPageChange={setPage} />
        </>}
    <Modal open={!!evidence} onClose={() => setEvidence(null)} title="Report evidence" description="Bounded snapshot captured when the report was filed." className="max-h-[calc(100dvh-2rem)] lg:max-h-[85dvh] overflow-y-auto">
      {evidence && <EvidenceView report={evidence} />}
    </Modal>
    <Modal open={!!dialog} onClose={close} title={returning ? actionLabel : `${actionLabel} ${dialogItem}`} description={returning ? "Returns this item to Customer Support for follow-up without notifying the requester." : "Your decision and note are recorded in the audit log."} className="max-h-[calc(100dvh-2rem)] lg:max-h-[85dvh] overflow-y-auto">
      <div className="grid gap-4">
        <AdminReasonField id="admin-report-note" label="Resolution note" value={note} min={5} onChange={setNote} disabled={saving} />
        {resolving && <>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={suspend} onChange={(e) => setSuspend(e.target.checked)} disabled={saving} className="size-5" />Suspend reported account</label>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={unpublish} onChange={(e) => setUnpublish(e.target.checked)} disabled={saving} className="size-5" />Unpublish reported listing</label>
        </>}
        {dialogError && <Alert variant="error">{dialogError}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close} disabled={saving}>Cancel</Button>
          <Button variant={resolving && suspend ? "destructive" : "primary"} onClick={confirm} disabled={saving || reasonProblem(note, 5) !== null}>{saving ? "Saving…" : actionLabel}</Button>
        </div>
      </div>
    </Modal>
  </section>;
}
