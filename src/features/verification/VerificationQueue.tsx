"use client";

import { useEffect, useRef, useState } from "react";
import { FileCheck, MapPin, Phone, User } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { notify } from "@/components/ui/AppToaster";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Empty } from "@/components/ui/Empty";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { VerificationActionModal, type VerificationQueueItem } from "./VerificationActionModal";
export type { VerificationQueueItem } from "./VerificationActionModal";

const filterTabs = [
  { value: "pending_verification", label: "Pending verification" },
  { value: "verified", label: "Verified" },
  { value: "flagged", label: "Flagged" },
  { value: "all", label: "All" },
];

export function VerificationQueue({
  userId,
  initialQueue,
  initialOffset = 0,
  initialStatus,
  initialPropertyId,
  initialSearch,
}: {
  userId: string;
  initialQueue?: VerificationQueueItem[];
  initialOffset?: number;
  initialStatus?: "pending_verification" | "verified" | "flagged" | "all";
  initialPropertyId?: string;
  initialSearch?: string;
}) {
  const [filter, setFilter] = useState<"pending_verification" | "verified" | "flagged" | "all">(
    initialStatus ?? "pending_verification"
  );
  const [search, setSearch] = useState(initialSearch ?? "");
  const [offset, setOffset] = useState(initialOffset);
  const pageSize = 50;
  const [queue, setQueue] = useState<VerificationQueueItem[] | null>(initialQueue ?? null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const skipInitialFetchRef = useRef(Boolean(initialQueue) && initialOffset === 0);
  const handledPropertyIdRef = useRef<string | null>(null);

  const [activeItem, setActiveItem] = useState<VerificationQueueItem | null>(null);

  // Handle deep-linking: when initialPropertyId is provided, highlight and open modal once per propertyId
  useEffect(() => {
    if (!initialPropertyId || !queue || handledPropertyIdRef.current === initialPropertyId) return;
    const matchingItem = queue.find((item) => item.id === initialPropertyId);
    if (matchingItem) {
      handledPropertyIdRef.current = initialPropertyId;
      queueMicrotask(() => setActiveItem(matchingItem));
      return;
    }

    const abort = new AbortController();
    fetch(`/api/verification/queue/${encodeURIComponent(initialPropertyId)}`, {
      headers: { "x-expected-user-id": userId },
      signal: abort.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        const item = (data?.property ?? data) as VerificationQueueItem | undefined;
        if (item?.id && handledPropertyIdRef.current !== initialPropertyId && !abort.signal.aborted) {
          handledPropertyIdRef.current = initialPropertyId;
          setActiveItem(item);
        }
      })
      .catch(() => {
        // Ignore fetch errors for deep-link
      });
    return () => abort.abort();
  }, [initialPropertyId, queue, userId]);

  useEffect(() => {
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
      return;
    }
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      setQueue(null);
      setError(null);
      const query = new URLSearchParams({
        status: filter,
        limit: String(pageSize),
        offset: String(offset),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      try {
        const res = await fetch(`/api/verification/queue?${query}`, {
          headers: { "x-expected-user-id": userId },
          signal: abort.signal,
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "Failed to load verification queue.");
        }
        const data = await res.json();
        setQueue(Array.isArray(data.queue) ? data.queue : []);
      } catch (err: unknown) {
        if (abort.signal.aborted) return;
        const msg = err instanceof Error ? err.message : "Failed to load verification queue.";
        setError(msg);
        notify("error", "verification-queue-load", msg);
      }
    }, search ? 300 : 0);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [filter, search, offset, userId, reloadKey, initialQueue]);

  // Render method label for historical records
  function renderMethodLabel(method: string | null | undefined): string {
    switch (method) {
      case "site_visit":
        return "Site visit";
      case "video_call":
        return "Video call";
      case "proxy_meeting":
        return "Proxy meeting";
      default:
        return "—";
    }
  }

  return (
    <section aria-label="Verification queue" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Queue filter">
          {filterTabs.map((tab) => (
            <Button
              key={tab.value}
              size="sm"
              variant={filter === tab.value ? "primary" : "outline"}
              aria-pressed={filter === tab.value}
              onClick={() => {
                setFilter(tab.value as "pending_verification" | "verified" | "flagged" | "all");
                setOffset(0);
              }}
            >
              {tab.label}
            </Button>
          ))}
        </div>
        <div className="w-full sm:w-72">
          <Input
            type="search"
            aria-label="Search verification queue"
            placeholder="Search title, address, or landlord…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
          />
        </div>
      </div>

      {error ? (
        <Alert variant="error">
          {error}{" "}
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </Alert>
      ) : queue === null ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : queue.length === 0 ? (
        <Empty>No submissions currently match this filter.</Empty>
      ) : (
        <div className="grid gap-3">
          {queue.map((item) => (
            <article
              key={item.id}
              className={`grid gap-3 rounded-xl border bg-card p-4 transition hover:border-action/30 ${
                initialPropertyId === item.id ? "border-action ring-2 ring-action/25" : "border-border"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 break-words text-base font-semibold">
                      {item.title || "Untitled Property"}
                    </h3>
                    <Badge
                      variant={
                        item.fieldVerificationStatus === "verified"
                          ? "default"
                          : item.fieldVerificationStatus === "flagged"
                          ? "destructive"
                          : "warning"
                      }
                    >
                      {item.fieldVerificationStatus === "verified"
                        ? "Verified"
                        : item.fieldVerificationStatus === "flagged"
                        ? "Flagged"
                        : "Pending verification"}
                    </Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <User size={14} aria-hidden="true" />
                      Landlord: {item.landlordName || "Unnamed"}
                    </span>
                    {item.landlordPhone && (
                      <span className="flex items-center gap-1 font-mono">
                        <Phone size={14} aria-hidden="true" />
                        {item.landlordPhone}
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <MapPin size={14} aria-hidden="true" />
                      {[item.streetAddress, item.barangay, item.city].filter(Boolean).join(", ")}
                    </span>
                    {typeof item.latitude === "number" && typeof item.longitude === "number" && (
                      <span className="font-mono">
                        ({item.latitude.toFixed(4)}, {item.longitude.toFixed(4)})
                      </span>
                    )}
                    {/* Display historical verification method */}
                    {item.fieldVerificationMethod && (
                      <span className="flex items-center gap-1">
                        <FileCheck size={14} aria-hidden="true" />
                        Method: {renderMethodLabel(item.fieldVerificationMethod)}
                      </span>
                    )}
                    {item.fieldVerificationProxyName && (
                      <span className="flex items-center gap-1">
                        <User size={14} aria-hidden="true" />
                        Representative: {item.fieldVerificationProxyName} ({item.fieldVerificationProxyRelationship})
                      </span>
                    )}
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setActiveItem(item)}
                  className="shrink-0 gap-1.5"
                >
                  <FileCheck size={16} aria-hidden="true" />
                  Verify submission
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {queue && (queue.length > 0 || offset > 0) && (
        <div className="flex items-center justify-between pt-2">
          <Button
            size="sm"
            variant="outline"
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.max(0, o - pageSize))}
          >
            Previous
          </Button>
          <span className="text-xs text-muted-foreground">
            {queue.length > 0 ? `Showing ${offset + 1}–${offset + queue.length}` : `Page ${Math.floor(offset / pageSize) + 1} (empty)`}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={queue.length < pageSize}
            onClick={() => setOffset((o) => o + pageSize)}
          >
            Next
          </Button>
        </div>
      )}

      <VerificationActionModal
        key={activeItem?.id ?? "closed"}
        userId={userId}
        item={activeItem}
        onClose={() => setActiveItem(null)}
        onSuccess={() => setReloadKey((k) => k + 1)}
      />
    </section>
  );
}
