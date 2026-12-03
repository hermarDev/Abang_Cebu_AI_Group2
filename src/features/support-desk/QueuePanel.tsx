"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Paperclip } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { notify } from "@/components/ui/AppToaster";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Empty } from "@/components/ui/Empty";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { statusBadgeVariant } from "@/features/admin/status-badge";

type QueueItem = { id: string; status: string; category: string; createdAt: string };

type QueueData<T> = {
  items: T[] | null;
  error: string | null;
  complete: boolean;
  reload: () => void;
};

export function useQueueData<T>(
  load: (userId: string, signal: AbortSignal) => Promise<T[]>,
  userId: string,
  initialItems?: T[],
): QueueData<T> {
  const [result, setResult] = useState<{ items: T[] | null; error: string | null; revision: number }>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(userId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setResult({ items, error: null, revision });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({
          items: null,
          error: error instanceof Error ? error.message : "The queue could not be loaded.",
          revision,
        });
      },
    );
    return () => controller.abort();
  }, [load, userId, revision]);

  const current = result?.revision === revision ? result : undefined;
  return {
    items: current?.items ?? (revision === 0 ? initialItems ?? null : null),
    error: current?.error ?? null,
    complete: Boolean(current?.items),
    reload: () => setRevision((value) => value + 1),
  };
}

export function formatLabel(value: string) {
  return value === "closed" ? "Dismissed" : value.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
}

const formatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export function QueueDate({ date }: { date: string }) {
  const parsed = new Date(date);
  return Number.isNaN(parsed.valueOf()) ? null : <time dateTime={date}>{formatter.format(parsed)}</time>;
}

export function QueueRow({
  item, highlighted, inspect, reference, title, owner, role, context, priority, attachmentCount,
}: {
  item: QueueItem;
  highlighted: boolean;
  inspect: () => void;
  reference?: string | null;
  title: string;
  owner: string;
  role?: string | null;
  context?: string | null;
  priority?: string;
  attachmentCount?: number;
}) {
  return (
    <li id={`queue-record-${item.id}`} className={`scroll-mt-24 grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5 ${highlighted ? "border-l-4 border-l-action bg-action/5" : ""}`}>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {reference && <span className="font-mono text-xs font-medium text-muted-foreground">{reference}</span>}
          <Badge variant={statusBadgeVariant(item.status)}>{formatLabel(item.status)}</Badge>
          <Badge variant="outline">{formatLabel(item.category)}</Badge>
          {priority && <Badge variant={priority === "urgent" || priority === "high" ? "destructive" : "outline"}>{formatLabel(priority)} priority</Badge>}
        </div>
        <h3 className="m-0 text-base font-semibold text-foreground [overflow-wrap:anywhere]">{title}</h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          <span className="font-medium text-foreground">{owner}</span>
          {role && <Badge variant="outline">{formatLabel(role)}</Badge>}
          {context && <span>{context}</span>}
          {typeof attachmentCount === "number" && attachmentCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
              <Paperclip size={13} aria-hidden="true" /> {attachmentCount} {attachmentCount === 1 ? "attachment" : "attachments"}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
        <span className="text-xs text-muted-foreground"><QueueDate date={item.createdAt} /></span>
        <Button id={`inspect-${item.id}`} size="sm" variant="outline" onClick={inspect}>Inspect <ArrowUpRight size={14} aria-hidden="true" /></Button>
      </div>
    </li>
  );
}

export function QueuePanel<T extends QueueItem>({
  active, data, statuses, initialStatus, highlightId, kind, matches, renderRow, renderDetails,
}: {
  active: boolean;
  data: QueueData<T>;
  statuses: readonly { value: string; label: string }[];
  initialStatus: string;
  highlightId?: string | null;
  kind: string;
  matches: (item: T, search: string) => boolean;
  renderRow: (item: T, inspect: () => void, highlighted: boolean) => ReactNode;
  renderDetails: (item: T, close: () => void, updated: () => void) => ReactNode;
}) {
  const [statusOverride, setStatus] = useState<string>();
  const [category, setCategory] = useState("");
  const [input, setInput] = useState("");
  const [debounced, setDebounced] = useState("");
  const [pageOverride, setPage] = useState<number>();
  const [selection, setSelection] = useState<string | null>();
  const scrolledId = useRef<string | null>(null);
  const target = data.items?.find((item) => item.id === highlightId);
  const status = statusOverride ?? (target?.status ?? initialStatus);
  const selectedId = selection === undefined ? highlightId : selection;
  const selected = active ? data.items?.find((item) => item.id === selectedId) : undefined;
  const search = input ? debounced.trim().toLowerCase() : "";
  const categories = [...new Set(data.items?.map((item) => item.category))].sort();
  const filtered = (data.items ?? []).filter((item) =>
    (status === "all" || item.status === status)
    && (!category || item.category === category)
    && (!search || matches(item, search)),
  );
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const targetIndex = filtered.findIndex((item) => item.id === highlightId);
  const page = Math.min(pageOverride ?? Math.max(1, Math.floor(targetIndex / pageSize) + 1), totalPages);
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const visibleTarget = rows.find((item) => item.id === highlightId)?.id;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(input), 250);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    if (active && visibleTarget && scrolledId.current !== visibleTarget) {
      document.getElementById(`queue-record-${visibleTarget}`)?.scrollIntoView?.({ block: "nearest" });
      scrolledId.current = visibleTarget;
    }
  }, [active, visibleTarget]);

  function resetFilters() {
    setInput("");
    setDebounced("");
    setCategory("");
    setStatus(initialStatus);
    setPage(1);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="grid gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div role="group" aria-label={`Filter ${kind} by status`} className="flex flex-wrap gap-1">
          {statuses.map((tab) => (
            <Button key={tab.value} aria-pressed={status === tab.value} variant={status === tab.value ? "secondary" : "ghost"}
              size="sm" onClick={() => { setStatus(tab.value); setPage(1); }}>
              {tab.label}
              {data.complete && <span className="text-xs tabular-nums opacity-80">{tab.value === "all" ? data.items?.length : data.items?.filter((item) => item.status === tab.value).length}</span>}
            </Button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,15rem)_auto] sm:items-center">
          <Input type="search" aria-label={`Search ${kind}`} placeholder={`Search ${kind}…`} value={input}
            onChange={(event) => { setInput(event.target.value); setPage(1); }} />
          <Select aria-label={`Filter ${kind} by category`} value={category} onValueChange={(value) => { setCategory(value); setPage(1); }}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item} value={item}>{formatLabel(item)}</option>)}
          </Select>
          <Button size="sm" variant="ghost" onClick={resetFilters} disabled={!input && !category && status === initialStatus}>Clear filters</Button>
        </div>
      </div>
      {data.error ? (
        <div className="p-4"><Alert variant="error">{data.error} <Button size="sm" variant="outline" onClick={data.reload}>Retry</Button></Alert></div>
      ) : !data.items ? (
        <div className="grid gap-3 p-4" aria-label={`Loading ${kind}`} aria-busy="true">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-20" />)}
        </div>
      ) : (
        <>
          {highlightId && !target && data.complete && <p role="status" className="m-0 border-b border-border px-4 py-3 text-sm text-muted-foreground">The linked record could not be found in this queue.</p>}
          {rows.length ? (
            <ul className="m-0 list-none divide-y divide-border p-0">
              {rows.map((item) => renderRow(item, () => setSelection(item.id), item.id === highlightId))}
            </ul>
          ) : <Empty>No {kind} match these filters.</Empty>}
          {totalPages > 1 && (
            <div className="border-t border-border px-4 py-3">
              <Pagination currentPage={page} totalPages={totalPages} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />
            </div>
          )}
        </>
      )}
      {selected && renderDetails(selected, () => setSelection(null), () => {
        setSelection(null);
        data.reload();
      })}
    </div>
  );
}

export type QueueAction<T extends string> = { id: T; label: string; noteLabel?: string; warning?: string; primary?: boolean; maxLength?: number };

export function RecordDialog<T extends string>({
  title, reference, id, actions, lockedMessage, close, updated, submit, children,
}: {
  title: string;
  reference: string;
  id: string;
  actions: QueueAction<T>[];
  lockedMessage?: string;
  close: () => void;
  updated: () => void;
  submit: (action: T, fields: { operationId: string; note?: string; recommendedAdminAction?: string }) => Promise<{ ok: boolean; message?: string }>;
  children: ReactNode;
}) {
  const [pending, setPending] = useState<QueueAction<T> | null>(null);
  const [note, setNote] = useState("");
  const [recommendation, setRecommendation] = useState("review");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const retry = useRef<{ key: string; operationId: string } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const noteId = useId();

  useEffect(() => {
    if (pending) (pending.warning ? cancelRef.current : noteRef.current)?.focus();
  }, [pending]);

  function cancel() {
    setPending(null);
    setError(undefined);
    requestAnimationFrame(() => actionTrigger.current?.focus());
  }

  async function perform(action: QueueAction<T>) {
    if (saving || (action.noteLabel && (note.trim().length < 5 || note.trim().length > (action.maxLength ?? 1000)))) return;
    setSaving(true);
    setError(undefined);
    const fields = {
      ...(action.noteLabel && { note: note.trim() }),
      ...(action.id === "escalate_to_admin" && { recommendedAdminAction: recommendation }),
    };
    const key = JSON.stringify({ action: action.id, ...fields });
    if (retry.current?.key !== key) retry.current = { key, operationId: crypto.randomUUID() };
    const result = await submit(action.id, { ...fields, operationId: retry.current.operationId });
    setSaving(false);
    if (!result.ok) {
      setError(result.message || "The action could not be completed.");
      return;
    }
    notify("success", "support-queue-updated", "Record updated.");
    updated();
  }

  return (
    <Modal open onClose={() => { if (!saving) { if (pending) cancel(); else close(); } }}
      title={title} description={reference}
      restoreTriggerFocus={false}
      onCloseAutoFocus={(event) => {
        const trigger = document.getElementById(`inspect-${id}`);
        if (trigger) { event.preventDefault(); trigger.focus(); }
      }}
      className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto [overflow-wrap:anywhere]"
    >
      <div hidden={Boolean(pending)}>
        {children}
        <div className="mt-5 border-t border-border pt-4">
          {lockedMessage ? <Alert variant="info">{lockedMessage}</Alert> : (
            <div role="group" aria-label="Available actions" className="flex flex-wrap gap-2">
              {actions.map((action) => (
                <Button key={action.id} size="sm" disabled={saving}
                  variant={action.primary ? "primary" : "outline"}
                  className={action.id === "dismiss" ? "text-destructive" : undefined}
                  onClick={(event) => {
                    if (!action.noteLabel) { void perform(action); return; }
                    actionTrigger.current = event.currentTarget;
                    setNote("");
                    setRecommendation("review");
                    setError(undefined);
                    setPending(action);
                  }}>{saving && !action.noteLabel ? "Saving…" : action.label}</Button>
              ))}
            </div>
          )}
          {!pending && error && <Alert variant="error" className="mt-3">{error}</Alert>}
        </div>
      </div>
      {pending && (
        <form aria-labelledby={headingId} className="grid gap-4 border-t border-border pt-4" onSubmit={(event) => { event.preventDefault(); void perform(pending); }}>
          <h3 id={headingId} className="m-0 font-semibold">{pending.label}</h3>
          {pending.warning && <Alert variant="warning">{pending.warning}</Alert>}
          {pending.id === "escalate_to_admin" && (
            <label className="grid gap-1 text-sm font-medium">
              Recommended Admin Action
              <Select value={recommendation} onValueChange={setRecommendation} disabled={saving}>
                <option value="review">Review only</option>
                <option value="suspend_account">Suspend account</option>
                <option value="unpublish_listing">Unpublish listing</option>
                <option value="both">Suspend account and unpublish listing</option>
              </Select>
            </label>
          )}
          <div className="grid gap-1.5 text-sm">
            <label htmlFor={noteId} className="font-medium">{pending.noteLabel}</label>
            <textarea ref={noteRef} id={noteId} aria-describedby={`${noteId}-hint`} required minLength={5}
              maxLength={pending.maxLength ?? 1000} rows={4} value={note} disabled={saving}
              onChange={(event) => setNote(event.target.value)}
              className="w-full rounded-lg border border-border bg-background p-2.5 focus-visible:outline-2 focus-visible:outline-ring" />
            <span id={`${noteId}-hint`} className="text-muted-foreground">Enter at least 5 characters.</span>
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <button ref={cancelRef} type="button" onClick={cancel} disabled={saving}
              className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">Cancel</button>
            <Button type="submit" variant={pending.warning ? "destructive" : "primary"} disabled={saving || note.trim().length < 5}>
              {saving ? "Saving…" : pending.warning ? "Confirm " + (pending.id === "dismiss" ? "dismissal" : "escalation") : "Submit"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
