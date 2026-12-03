import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  Clock,
  Home,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { PropertyDetailsSheetLazy } from "@/features/rentals/PropertyDetailsSheetLazy";
import { formatPrice } from "@/features/rentals/search";
import type { RentalResult } from "@/contracts/preview";
import { MESSAGE_MAX } from "./messaging-client";

export function ListingInquiryComposer({
  draft,
  setDraft,
  listing,
  listingLoading,
  listingError,
  loading,
  error,
  onCancel,
  onSubmit,
}: {
  draft: string;
  setDraft: (v: string) => void;
  listing: RentalResult | null;
  listingLoading: boolean;
  listingError: boolean;
  loading: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const photo = listing?.imageUrls?.[0];
  const address = listing ? [...new Set([listing.address, listing.locality].filter(Boolean))].join(", ") : "";
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  return (
    <div className="flex flex-col min-h-0">
      <header className="sticky top-0 z-10 grid gap-2 border-b border-border bg-card p-2.5 sm:p-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Button
              variant="ghost"
              size="sm"
              className="lg:hidden min-h-10 px-2 -ml-1 text-muted-foreground hover:text-foreground"
              onClick={onCancel}
              aria-label="Back to messages"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              <span className="text-xs font-semibold sm:inline hidden">Back to messages</span>
            </Button>
            <div className="flex items-center gap-2.5">
              <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <Home size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">New inquiry</p>
                <p className="text-[0.75rem] text-muted-foreground truncate">Message landlord about this listing</p>
              </div>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onCancel} aria-label="Cancel inquiry" className="size-9 min-h-9 p-0 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6">
        {error && (
          <div role="alert" className="mb-4 rounded-lg bg-destructive/10 border border-destructive/30 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="grid gap-4">
          {listing ? (
            <div className="grid gap-3 rounded-2xl border border-border bg-card p-3 sm:p-4">
              <div className="flex min-w-0 gap-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
                  {photo ? (
                    <Image src={photo} alt="" width={64} height={64} unoptimized className="size-full object-cover" />
                  ) : <Home size={24} aria-hidden="true" />}
                </div>
                <div className="min-w-0 space-y-1">
                  <h2 className="wrap-anywhere font-semibold text-foreground">{listing.title}</h2>
                  <p className="text-sm font-semibold text-action">{formatPrice(listing.price)}/month</p>
                  {address && <p className="wrap-anywhere text-xs text-muted-foreground">{address}</p>}
                  <p className="text-xs text-muted-foreground">
                    <span className="capitalize">{(listing.propertyType ?? listing.type).replaceAll("_", " ")}</span>
                    {listing.totalUnitsCount != null && (
                      <> · {listing.availableUnitsCount ?? 0} of {listing.totalUnitsCount} units available</>
                    )}
                  </p>
                  <Badge variant={listing.available ? "default" : "secondary"}>
                    {listing.available ? "Published · Available" : "Listing no longer available"}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" type="button" onClick={() => setDetailsOpen(true)}>
                  View property details <ChevronRight size={16} aria-hidden="true" />
                </Button>
                <Link href={`/?selected=${encodeURIComponent(listing.id)}`} className="inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-medium text-action hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Map</Link>
              </div>
            </div>
          ) : (
            <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 sm:p-4">
              <p className="text-sm font-semibold">Start your conversation</p>
              {listingLoading ? (
                <div className="flex items-center gap-3" role="status" aria-label="Loading listing">
                  <Skeleton className="size-16 shrink-0" />
                  <div className="grid w-full max-w-48 gap-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {listingError ? "Couldn't load listing details." : "Listing no longer available"}
                </p>
              )}
            </div>
          )}

          <p className="text-xs text-muted-foreground">Send photos after starting the conversation.</p>
          <div className="flex items-end gap-2">
            <div className="relative flex-1 flex items-center rounded-2xl border border-input bg-muted/30 shadow-2xs transition-all focus-within:border-action focus-within:bg-card focus-within:ring-2 focus-within:ring-action/20">
              <label htmlFor="compose-inquiry" className="sr-only">
                Message
              </label>
              <textarea
                ref={textareaRef}
                id="compose-inquiry"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={MESSAGE_MAX}
                rows={1}
                placeholder="Ask about availability, viewing times or house rules..."
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                className="min-h-10 max-h-32 w-full resize-none border-0 bg-transparent py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={loading || listingLoading || listing?.available === false || !draft.trim()}
              aria-label={loading ? "Sending message..." : "Send message"}
              className="size-10 min-h-10 shrink-0 rounded-full p-0 flex items-center justify-center bg-action text-action-foreground hover:bg-action-hover disabled:opacity-40 cursor-pointer"
            >
              {loading ? (
                <Clock size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp size={18} strokeWidth={2.5} aria-hidden="true" />
              )}
            </Button>
          </div>
          <div className="flex items-center justify-between px-1 text-[0.7rem] text-muted-foreground">
            <span>Enter to send · Shift+Enter for new line</span>
            <span>{draft.length} / {MESSAGE_MAX}</span>
          </div>
        </form>
      </div>
      {detailsOpen && listing && (
        <PropertyDetailsSheetLazy open onClose={() => setDetailsOpen(false)} rental={listing} />
      )}
    </div>
  );
}
