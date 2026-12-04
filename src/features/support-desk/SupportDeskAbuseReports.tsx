"use client";

import { Badge } from "@/components/ui/Badge";
import { statusBadgeVariant } from "@/features/admin/status-badge";
import { QueuePanel, QueueRow, RecordDialog, QueueDate, formatLabel, type QueueAction, type useQueueData } from "./QueuePanel";

export type SupportDeskAbuseReport = {
  id: string;
  reporterRole?: string | null;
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
  adminReturnNote?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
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
    const res = await fetch(`/api/support-desk/reports/${encodeURIComponent(reportId)}`, {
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

export async function loadAbuseReports(userId: string, signal: AbortSignal): Promise<SupportDeskAbuseReport[]> {
  const reports = new Map<string, SupportDeskAbuseReport>();
  const limit = 100;
  for (let offset = 0; !signal.aborted; offset += limit) {
    const response = await fetch(`/api/support-desk/reports?status=all&limit=${limit}&offset=${offset}`, {
      headers: { "x-expected-user-id": userId },
      signal,
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.error || "Abuse reports could not be loaded.");
    const batch: SupportDeskAbuseReport[] = Array.isArray(json.reports) ? json.reports : [];
    const previousSize = reports.size;
    for (const report of batch) reports.set(report.id, report);
    if (batch.length < limit || reports.size === previousSize) break;
  }
  return [...reports.values()];
}

function reportActions(status: string): QueueAction<AbuseActionType>[] {
  if (status !== "open" && status !== "in_review") return [];
  return [
    ...(status === "open" ? [{ id: "start_review", label: "Start Review", primary: true } as const] : []),
    { id: "resolve", label: "Resolve", noteLabel: "Resolution note", primary: status === "in_review" },
    { id: "dismiss", label: "Dismiss", noteLabel: "Reason for dismissal", warning: "This closes the report as dismissed and ends support review." },
    { id: "escalate_to_admin", label: "Escalate to Admin", noteLabel: "Escalation reason", warning: "This transfers the report to Admin and locks support actions." },
  ];
}

function reportTitle(report: SupportDeskAbuseReport) {
  return report.targetUserName || `${formatLabel(report.targetType)} report`;
}

export function SupportDeskAbuseReports({
  userId, highlightReportId, active, data,
}: {
  userId: string;
  highlightReportId?: string | null;
  active: boolean;
  data: ReturnType<typeof useQueueData<SupportDeskAbuseReport>>;
}) {
  return (
    <QueuePanel active={active} data={data} statuses={statusTabs} initialStatus="open"
      highlightId={highlightReportId} kind="reports"
      matches={(report, search) => [report.id, reportTitle(report), report.reporterName, report.listingId, report.details].some((term) => term?.toLowerCase().includes(search))}
      renderRow={(report, inspect, highlighted) => (
        <QueueRow key={report.id} item={report} title={reportTitle(report)} reference={`#${report.id.slice(0, 8)}`}
          owner={report.reporterName || "Anonymous reporter"} role={report.reporterRole}
          context={report.listingId ? `Listing ${report.listingId}` : formatLabel(report.targetType)}
          inspect={inspect} highlighted={highlighted} />
      )}
      renderDetails={(report, close, updated) => {
        const actions = reportActions(report.status);
        return (
          <RecordDialog title={reportTitle(report)} reference={`Abuse report #${report.id.slice(0, 8)}`} id={report.id}
            actions={actions}
            lockedMessage={actions.length ? undefined : report.status === "escalated"
              ? "Admin is reviewing this report. Support actions are locked."
              : `Report status: ${formatLabel(report.status)}. Support actions are locked.`}
            close={close} updated={updated}
            submit={(action, fields) => submitAbuseReportAction(userId, report.id, { ...fields, action })}>
            <div className="grid gap-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant={statusBadgeVariant(report.status)}>{formatLabel(report.status)}</Badge>
                <Badge variant="outline">{formatLabel(report.category)}</Badge>
                <Badge variant="outline">{formatLabel(report.targetType)}</Badge>
              </div>
              {report.adminReturnNote && (
                <section className="rounded-lg border border-action/30 bg-action/10 p-3 text-sm text-foreground">
                  <h3 className="m-0 font-semibold">Returned by Admin</h3>
                  <p className="m-0 mt-1 whitespace-pre-wrap">{report.adminReturnNote}</p>
                </section>
              )}
              <dl className="m-0 grid gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Reporter</dt>
                  <dd className="m-0 font-medium">{report.reporterName || "Anonymous"} {report.reporterRole && <Badge variant="outline">{formatLabel(report.reporterRole)}</Badge>}</dd>
                </div>
                <div><dt className="text-muted-foreground">Handler</dt><dd className="m-0 font-medium">{report.handledBySupportName || "Unassigned"}</dd></div>
                <div><dt className="text-muted-foreground">Submitted</dt><dd className="m-0 font-medium"><QueueDate date={report.createdAt} /></dd></div>
                {report.listingId && <div><dt className="text-muted-foreground">Listing</dt><dd className="m-0 font-medium">{report.listingId}</dd></div>}
              </dl>
              <section>
                <h3 className="m-0 font-semibold">Report details</h3>
                <p className="m-0 mt-1 whitespace-pre-wrap text-sm">{report.details}</p>
              </section>
              {report.escalationReason && <section><h3 className="m-0 font-semibold">Escalation</h3><p className="m-0 mt-1 whitespace-pre-wrap text-sm">{report.escalationReason}</p>{report.recommendedAdminAction && <p className="m-0 text-sm text-muted-foreground">Recommended: {formatLabel(report.recommendedAdminAction)}</p>}</section>}
              {report.resolutionNote && <section><h3 className="m-0 font-semibold">Outcome</h3><p className="m-0 mt-1 whitespace-pre-wrap text-sm">{report.resolutionNote}</p></section>}
            </div>
          </RecordDialog>
        );
      }}
    />
  );
}
