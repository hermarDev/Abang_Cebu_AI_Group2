"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { notify } from "@/components/ui/AppToaster";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Empty } from "@/components/ui/Empty";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { statusBadgeVariant } from "@/features/admin/status-badge";

export type SupportDeskAbuseReport = {
  id: string;
  reporterName?: string | null;
  targetType: string;
  targetUserId?: string | null;
  targetUserName?: string | null;
  listingId?: string | null;
  category: string;
  details: string;
  status: string;
  handledBySupportName?: string | null;
  escalatedToAdminAt?: string | null;
  escalationReason?: string | null;
  recommendedAdminAction?: string | null;
  resolutionNote?: string | null;
  createdAt: string;
};

type AbuseActionType = "start_review" | "resolve" | "dismiss" | "escalate_to_admin";

const statusTabs = [
  { value: "open", label: "Open" },
  { value: "in_review", label: "In Review" },
  { value: "escalated", label: "Escalated" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
];

const label = (value: string) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export async function submitAbuseReportAction(
  userId: string,
  reportId: string,
  payload: {
    operationId: string;
    action: AbuseActionType;
    note?: string;
    recommendedAdminAction?: string | null;
  },
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await fetch(`/api/support-desk/reports/${reportId}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-expected-user-id": userId,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, message: json.error || "Action could not be completed." };
    return { ok: true };
  } catch {
    return { ok: false, message: "Network error. Please try again." };
  }
}

export function SupportDeskAbuseReports({
  userId,
  highlightReportId,
}: {
  userId: string;
  highlightReportId?: string | null;
}) {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [reports, setReports] = useState<SupportDeskAbuseReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [dialogReport, setDialogReport] = useState<SupportDeskAbuseReport | null>(null);
  const [dialogAction, setDialogAction] = useState<Exclude<AbuseActionType, "start_review"> | null>(null);
  const [note, setNote] = useState("");
  const [recommendedAdminAction, setRecommendedAdminAction] = useState("review");
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      setReports(null);
      setError(null);
      try {
        const res = await fetch(`/api/support-desk/reports?status=${status}&limit=100&offset=0`, {
          headers: { "x-expected-user-id": userId },
          signal: abort.signal,
        });
        const json = await res.json().catch(() => ({}));
        if (abort.signal.aborted) return;
        if (!res.ok) throw new Error(json.error || "Failed to load abuse reports.");
        setReports(Array.isArray(json.reports) ? json.reports : []);
      } catch (err) {
        if (!abort.signal.aborted) {
          const message = err instanceof Error ? err.message : "Network error while loading abuse reports.";
          setError(message);
          notify("error", "support-reports-load", message);
        }
      }
    })();
    return () => abort.abort();
  }, [status, userId, reloadKey]);

  const startReview = async (report: SupportDeskAbuseReport) => {
    setSaving(true);
    const res = await submitAbuseReportAction(userId, report.id, {
      operationId: crypto.randomUUID(),
      action: "start_review",
    });
    setSaving(false);
    if (!res.ok) {
      notify("error", "support-report-review-fail", res.message || "Could not start review.");
      return;
    }
    notify("success", "support-report-review-ok", "Report moved to In Review.");
    setReloadKey((k) => k + 1);
  };

  const openModal = (report: SupportDeskAbuseReport, action: Exclude<AbuseActionType, "start_review">) => {
    setDialogReport(report);
    setDialogAction(action);
    setNote("");
    setRecommendedAdminAction("review");
    setDialogError(null);
  };

  const closeModal = () => {
    if (!saving) {
      setDialogReport(null);
      setDialogAction(null);
    }
  };

  const handleConfirm = async () => {
    if (!dialogReport || !dialogAction || saving || note.trim().length < 5) return;
    setSaving(true);
    setDialogError(null);
    const res = await submitAbuseReportAction(userId, dialogReport.id, {
      operationId: crypto.randomUUID(),
      action: dialogAction,
      note: note.trim(),
      recommendedAdminAction: dialogAction === "escalate_to_admin" ? recommendedAdminAction : null,
    });
    setSaving(false);
    if (!res.ok) {
      setDialogError(res.message || "Failed to update report.");
      notify("error", "support-report-action-fail", res.message || "Failed to update report.");
      return;
    }
    notify(
      "success",
      "support-report-action-ok",
      dialogAction === "escalate_to_admin" ? "Report escalated to Admin." : "Report updated.",
    );
    closeModal();
    setReloadKey((k) => k + 1);
  };

  const totalPages = reports ? Math.max(1, Math.ceil(reports.length / pageSize)) : 1;
  const validPage = Math.min(page, totalPages);
  const paginated = reports ? reports.slice((validPage - 1) * pageSize, validPage * pageSize) : [];

  return (
    <div className="grid gap-4">
      <div role="group" aria-label="Filter abuse reports by status" className="flex flex-wrap gap-2">
        {statusTabs.map((t) => (
          <Button
            key={t.value}
            size="sm"
            variant={status === t.value ? "primary" : "outline"}
            aria-pressed={status === t.value}
            onClick={() => {
              setStatus(t.value);
              setPage(1);
            }}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {error ? (
        <Alert variant="error">
          {error}{" "}
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </Alert>
      ) : reports === null ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <Empty>No abuse reports match this filter.</Empty>
      ) : (
        <>
          <ul className="m-0 grid list-none gap-3 p-0">
            {paginated.map((report) => {
              const canAct = report.status === "open" || report.status === "in_review";
              const isHighlighted = highlightReportId === report.id;
              return (
                <li
                  key={report.id}
                  className={`grid gap-3 rounded-xl border bg-card p-4 transition ${
                    isHighlighted ? "border-action ring-2 ring-action/20" : "border-border hover:border-action/30"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={statusBadgeVariant(report.status)}>{label(report.status)}</Badge>
                      <Badge variant="outline">{label(report.category)}</Badge>
                      <Badge variant="outline">{label(report.targetType)} report</Badge>
                    </div>
                    <time dateTime={report.createdAt} className="text-xs text-muted-foreground">
                      {new Date(report.createdAt).toLocaleString()}
                    </time>
                  </div>

                  <p className="m-0 text-sm text-muted-foreground">
                    Reporter: <span className="font-medium text-foreground">{report.reporterName || "Unknown"}</span>
                    {" · "}Reported:{" "}
                    <span className="font-medium text-foreground">{report.targetUserName || "Unknown"}</span>
                  </p>

                  <p className="m-0 whitespace-pre-wrap break-words text-sm">{report.details}</p>

                  {report.escalationReason && (
                    <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                      <span className="font-semibold">Escalated to Admin:</span> {report.escalationReason}
                      {report.recommendedAdminAction && ` (${label(report.recommendedAdminAction)})`}
                    </div>
                  )}

                  {report.resolutionNote && (
                    <div className="rounded-lg border border-border/80 bg-muted/40 p-3 text-xs">
                      <span className="font-semibold text-foreground">Resolution note:</span> {report.resolutionNote}
                    </div>
                  )}

                  {canAct && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {report.status === "open" && (
                        <Button size="sm" variant="outline" disabled={saving} onClick={() => void startReview(report)}>
                          Start Review
                        </Button>
                      )}
                      <Button size="sm" variant="primary" disabled={saving} onClick={() => openModal(report, "resolve")}>
                        Resolve
                      </Button>
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => openModal(report, "dismiss")}>
                        Dismiss
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={saving}
                        onClick={() => openModal(report, "escalate_to_admin")}
                      >
                        Escalate to Admin
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={reports.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </>
      )}

      <Modal
        open={!!dialogReport && !!dialogAction}
        onClose={closeModal}
        title={
          dialogAction === "escalate_to_admin"
            ? "Escalate Abuse Report to Admin"
            : dialogAction === "dismiss"
              ? "Dismiss Abuse Report"
              : "Resolve Abuse Report"
        }
        description="Provide triage details below. Escalated reports are routed to Admin for enforcement."
      >
        <div className="grid gap-4">
          {dialogAction === "escalate_to_admin" && (
            <div className="grid gap-1">
              <label htmlFor="abuse-recommended-action" className="text-sm font-medium">
                Recommended Admin Action
              </label>
              <Select
                id="abuse-recommended-action"
                value={recommendedAdminAction}
                onValueChange={setRecommendedAdminAction}
                disabled={saving}
              >
                <option value="review">Review Only</option>
                <option value="suspend_account">Suspend Account</option>
                <option value="unpublish_listing">Unpublish Listing</option>
                <option value="both">Both (Suspend &amp; Unpublish)</option>
              </Select>
            </div>
          )}

          <div className="grid gap-1">
            <label htmlFor="abuse-action-note" className="text-sm font-medium">
              {dialogAction === "escalate_to_admin" ? "Escalation Reason" : "Resolution / Triage Note"}
            </label>
            <textarea
              id="abuse-action-note"
              rows={4}
              className="w-full rounded-lg border border-border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="Enter at least 5 characters..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={saving}
            />
          </div>

          {dialogError && <Alert variant="error">{dialogError}</Alert>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeModal} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant={dialogAction === "escalate_to_admin" ? "destructive" : "primary"}
              onClick={() => void handleConfirm()}
              disabled={saving || note.trim().length < 5}
            >
              {saving ? "Saving…" : "Submit"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
