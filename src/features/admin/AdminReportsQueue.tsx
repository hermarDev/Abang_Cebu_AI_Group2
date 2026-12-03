"use client";

import { useEffect, useState } from "react";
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
  recommendedAdminAction?: string | null;
  escalationReason?: string | null;
  reportedLandlordId?: string | null;
  relatedListingId?: string | null;
  landlordInquiryNote?: string | null;
  landlordResponse?: string | null;
};
type Decision = "resolved" | "dismissed";
type Dialog = {
  report: AdminReport;
  decision: Decision;
  operationId: string;
  suspendOperationId: string;
  unpublishOperationId: string;
};

const tabs = [{ value: "open", label: "Open" }, { value: "resolved", label: "Resolved" }, { value: "dismissed", label: "Dismissed" }, { value: "all", label: "All" }];
const label = (value: string) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const isClosed = (status: string) => status === "resolved" || status === "dismissed";

export const inspectReport = (userId: string, reportId: string) =>
  adminCall<{ report?: AdminReport }>(`/api/admin/reports/${reportId}?operationId=${newOperationId()}`, userId);

export const submitReportDecision = async (
  userId: string,
  { report, decision, operationId, suspendOperationId, unpublishOperationId }: Dialog,
  note: string,
  suspend: boolean,
  unpublish: boolean,
) => {
  if (report.isEscalatedSupportTicket) {
    if (decision === "resolved") {
      if (suspend && !report.targetUserId) return { ok: false as const, message: "No account is linked to this escalation." };
      if (unpublish && !report.relatedListingId) return { ok: false as const, message: "No listing is linked to this escalation." };
      if (suspend && report.targetUserId) {
        const suspendResult = await adminCall(`/api/admin/accounts`, userId, {
          targetUserId: report.targetUserId,
          operationId: suspendOperationId,
          suspend: true,
          reason: note.trim(),
          unpublishListings: false,
        });
        if (!suspendResult.ok) return suspendResult;
      }
      if (unpublish && report.relatedListingId) {
        const lifecycleResult = await adminCall(`/api/admin/properties/lifecycle`, userId, {
          propertyId: report.relatedListingId,
          operationId: unpublishOperationId,
          action: "unpublish",
          reason: note.trim(),
        });
        if (!lifecycleResult.ok) return lifecycleResult;
      }
    }
    return adminCall<unknown>(`/api/support-desk/tickets/${report.id}`, userId, {
      operationId,
      action: "resolve",
      note: decision === "resolved" ? note.trim() : `Dismissed by admin: ${note.trim()}`,
    });
  }

  return adminCall<unknown>(`/api/admin/reports/${report.id}`, userId, {
    operationId,
    decision,
    resolutionNote: note.trim(),
    suspendTargetUser: decision === "resolved" && suspend,
    unpublishTargetListing: decision === "resolved" && unpublish,
  });
};

export function ReportRow({
  report,
  onInspect,
  onDecide,
}: {
  report: AdminReport;
  onInspect: (report: AdminReport) => void;
  onDecide: (report: AdminReport, decision: Decision) => void;
}) {
  return (
    <li className="grid gap-3 rounded-xl border border-border bg-card p-4 transition hover:border-action/30">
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
        <Badge variant={statusBadgeVariant(report.status)}>{label(report.status)}</Badge>
        {report.recommendedAdminAction && (
          <Badge variant="destructive">Recommended: {label(report.recommendedAdminAction)}</Badge>
        )}
        <span className="text-sm text-muted-foreground">
          {label(report.targetType)} report · {formatAdminDate(report.createdAt)}
        </span>
      </div>
      <p className="m-0 text-sm text-muted-foreground">
        Reporter: <span className="font-medium text-foreground">{report.reporterName?.trim() || "Unknown"}</span>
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
        {!isClosed(report.status) && (
          <>
            <Button size="sm" variant="primary" onClick={() => onDecide(report, "resolved")}>
              Resolve
            </Button>
            <Button size="sm" variant="outline" onClick={() => onDecide(report, "dismissed")}>
              Dismiss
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
          <p className="m-0 font-semibold text-foreground">Escalation Summary</p>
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

export async function loadEscalations(userId: string, signal?: AbortSignal): Promise<AdminReport[]> {
  const tickets: unknown[] = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const res = await fetch(`/api/support-desk/tickets?status=escalated&limit=${limit}&offset=${offset}`, {
      headers: { "x-expected-user-id": userId },
      signal,
    });
    if (!res.ok) throw new Error("Escalated support tickets could not be loaded. Please retry.");
    const json = await res.json();
    if (!Array.isArray(json?.tickets)) throw new Error("Invalid response from support desk tickets.");
    tickets.push(...json.tickets);
    if (json.tickets.length < limit) break;
  }
  return (tickets as {
    id: string;
    requesterName?: string;
    reportedLandlordId?: string;
    reportedLandlordName?: string;
    category?: string;
    subject?: string;
    description?: string;
    escalationReason?: string;
    recommendedAdminAction?: string;
    supportResolutionNote?: string;
    escalatedToAdminAt?: string;
    createdAt?: string;
    relatedListingId?: string;
  }[]).map((t) => ({
    id: t.id,
    reporterName: t.requesterName,
    targetType: "support_escalation",
    targetUserId: t.reportedLandlordId,
    targetUserName: t.reportedLandlordName,
    category: t.category ?? "safety",
    details: `${t.subject ?? ""}\n\n${t.description ?? ""}\n\nEscalation Reason: ${t.escalationReason ?? "None"}${t.recommendedAdminAction ? `\nRecommended action: ${label(t.recommendedAdminAction)}` : ""}`,
    status: "open",
    resolutionNote: t.supportResolutionNote,
    createdAt: t.escalatedToAdminAt || t.createdAt || new Date().toISOString(),
    isEscalatedSupportTicket: true,
    recommendedAdminAction: t.recommendedAdminAction,
    escalationReason: t.escalationReason,
    reportedLandlordId: t.reportedLandlordId,
    relatedListingId: t.relatedListingId,
  }));
}

export function AdminReportsQueue({ userId, initialStatus }: { userId: string; initialStatus?: string }) {
  const [status, setStatus] = useState(tabs.some((t) => t.value === initialStatus) ? initialStatus! : "open");
  const [page, setPage] = useState(1);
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

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      setReports(null);
      setError(null);
      // Active Admin queue only shows reports escalated by Customer Support.
      const apiStatus = status === "open" ? "escalated" : status;
      const result = await adminCall<{ reports?: AdminReport[] }>(`/api/admin/reports?status=${apiStatus}`, userId, undefined, abort.signal);
      if (abort.signal.aborted) return;
      let combined: AdminReport[] = [];
      if (result.ok) {
        combined = Array.isArray(result.data.reports) ? [...result.data.reports] : [];
      } else {
        setError(result.message);
        notify("error", "admin-reports-load", result.message);
        return;
      }

      if (status === "open" || status === "all") {
        try {
          const mappedEscalations = await loadEscalations(userId, abort.signal);
          combined = [...mappedEscalations, ...combined];
        } catch (err) {
          if (abort.signal.aborted) return;
          const msg = err instanceof Error ? err.message : "Escalated complaints could not be loaded.";
          setError(msg);
          notify("error", "admin-reports-load", msg);
          return;
        }
      }
      setReports(combined);
    })();
    return () => abort.abort();
  }, [status, userId, reloadKey]);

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
    const isEscalated = !!report.isEscalatedSupportTicket;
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
    setReports((list) => list?.filter((r) => r.id !== done.report.id) ?? list);
    notify("success", "admin-report-decision", done.decision === "resolved" ? "Report resolved." : "Report dismissed.");
    if (status === "all") setReloadKey((k) => k + 1);
  }

  const resolving = dialog?.decision === "resolved";
  const totalPages = reports ? Math.max(1, Math.ceil(reports.length / pageSize)) : 1;
  const validPage = Math.min(page, totalPages);
  const paginatedReports = reports ? reports.slice((validPage - 1) * pageSize, validPage * pageSize) : [];

  return <section aria-label="Abuse reports" className="grid gap-4">
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
      {tabs.map((t) => <Button key={t.value} size="sm" variant={status === t.value ? "primary" : "outline"} aria-pressed={status === t.value} onClick={() => { setStatus(t.value); setPage(1); }}>{t.label}</Button>)}
    </div>
    {error ? <Alert variant="error">{error} <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button></Alert>
      : reports === null ? <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      : reports.length === 0 ? <Empty>No reports match this filter.</Empty>
      : <>
          <ul className="m-0 grid list-none gap-3 p-0">{paginatedReports.map((r) => <ReportRow key={r.id} report={r} onInspect={inspect} onDecide={decide} />)}</ul>
          <Pagination currentPage={page} totalPages={totalPages} totalItems={reports.length} pageSize={pageSize} onPageChange={setPage} />
        </>}
    <Modal open={!!evidence} onClose={() => setEvidence(null)} title="Report evidence" description="Bounded snapshot captured when the report was filed." className="max-h-[calc(100dvh-2rem)] lg:max-h-[85dvh] overflow-y-auto">
      {evidence && <EvidenceView report={evidence} />}
    </Modal>
    <Modal open={!!dialog} onClose={close} title={resolving ? "Resolve report" : "Dismiss report"} description="Your decision and note are recorded in the audit log." className="max-h-[calc(100dvh-2rem)] lg:max-h-[85dvh] overflow-y-auto">
      <div className="grid gap-4">
        <AdminReasonField id="admin-report-note" label="Resolution note" value={note} min={5} onChange={setNote} disabled={saving} />
        {resolving && <>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={suspend} onChange={(e) => setSuspend(e.target.checked)} disabled={saving} className="size-5" />Suspend reported account</label>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={unpublish} onChange={(e) => setUnpublish(e.target.checked)} disabled={saving} className="size-5" />Unpublish reported listing</label>
        </>}
        {dialogError && <Alert variant="error">{dialogError}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close} disabled={saving}>Cancel</Button>
          <Button variant={resolving && suspend ? "destructive" : "primary"} onClick={confirm} disabled={saving || reasonProblem(note, 5) !== null}>{saving ? "Saving…" : resolving ? "Resolve" : "Dismiss"}</Button>
        </div>
      </div>
    </Modal>
  </section>;
}
