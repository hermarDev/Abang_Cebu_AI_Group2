import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/Avatar";
import { MessagePreviewContent } from "@/components/ui/chat";
import { getInitials } from "./MessagingMessageItem";
import { formatMessageTime, listingBadgeLabel, type RentalThreadSummary } from "./messaging-client";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function ConversationList({
  conversationOpen,
  userRole,
  tab,
  threads,
  searchQuery,
  setSearchQuery,
  listLoading,
  listError,
  selectedId,
  select,
  onTabChange,
  onRetry,
}: {
  conversationOpen: boolean;
  userRole: "renter" | "landlord";
  tab: "active" | "archived";
  threads: RentalThreadSummary[];
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  listLoading: boolean;
  listError: string | null;
  selectedId: string | null;
  select: (id: string) => void;
  onTabChange: (tab: "active" | "archived") => void;
  onRetry: () => void;
}) {
  const filteredThreads = threads.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const title = (t.listingTitle ?? "").toLowerCase();
    const name = (t.counterpart.fullName ?? "").toLowerCase();
    return title.includes(q) || name.includes(q);
  });

  return (
    <aside
      aria-label="Conversations"
      className={`${conversationOpen ? "hidden lg:flex" : "flex"} min-h-0 flex-col border-border lg:border-r`}
    >
      {userRole === "renter" && (
        <div className="flex sm:hidden items-center justify-between border-b border-border px-3.5 py-3 bg-card">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to map</span>
          </Link>
          <h1 className="text-sm font-semibold text-foreground">Messages</h1>
          <div className="w-16" aria-hidden="true" />
        </div>
      )}
      <div role="tablist" aria-label="Conversation filter" className="grid grid-cols-2 gap-1 border-b border-border p-2">
        {(["active", "archived"] as const).map((value) => {
          const isSelected = tab === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onTabChange(value)}
              className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition-colors ${focusRing} ${
                isSelected ? "bg-action/10 text-action" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {value === "active" ? "Active" : "Archived"}
              {value === tab && threads.length > 0 && (
                <span className="ml-1 text-xs opacity-75">({threads.length})</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="border-b border-border p-2">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations…"
            aria-label="Search conversations"
            className="h-10 pl-8.5 pr-8 text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {listLoading ? (
          <ul className="grid gap-1 p-2" role="status" aria-label="Loading conversations">
            {[0, 1, 2, 3].map((i) => (
              <li key={i}>
                <Skeleton className="h-20 w-full rounded-xl" />
              </li>
            ))}
          </ul>
        ) : listError ? (
          <div role="alert" className="grid gap-3 p-4 text-sm">
            <p>{listError}</p>
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : filteredThreads.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {searchQuery
              ? `No conversations match "${searchQuery}".`
              : tab === "active"
              ? "No conversations yet. Message a landlord from any listing to start one."
              : "No archived conversations."}
          </p>
        ) : (
          <ul className="grid gap-1 p-2 list-none m-0">
            {filteredThreads.map((t) => {
              const thumbUrl = t.listingThumbnailUrl ?? t.listingPhotoUrl ?? null;
              const isSelected = t.id === selectedId;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => select(t.id)}
                    aria-current={isSelected ? "true" : undefined}
                    className={`grid w-full grid-cols-[2.75rem_minmax(0,1fr)] gap-3 rounded-xl p-2.5 text-left transition-colors ${focusRing} ${
                      isSelected ? "border-l-2 border-action bg-action/10 pl-2" : "hover:bg-muted"
                    }`}
                  >
                    <div className="relative flex items-center justify-center">
                      <Avatar className="size-11 shrink-0">
                        <AvatarImage src={t.counterpart.avatarUrl ?? undefined} alt={t.counterpart.fullName ?? ""} />
                        <AvatarFallback>{getInitials(t.counterpart.fullName)}</AvatarFallback>
                      </Avatar>
                      {thumbUrl && (
                        <span className="absolute -bottom-1 -right-1 size-5 overflow-hidden rounded-full border-2 border-card bg-muted shadow-xs">
                          <Image src={thumbUrl} alt="" width={20} height={20} unoptimized className="size-full object-cover" />
                        </span>
                      )}
                    </div>
                    <span className="grid min-w-0 gap-0.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold">{t.listingTitle}</span>
                        {t.unreadCount > 0 && (
                          <>
                            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-action" />
                            <span
                              aria-label={`${t.unreadCount} unread`}
                              className="ml-auto shrink-0 rounded-full bg-action px-1.5 text-xs font-bold leading-5 text-action-foreground"
                            >
                              {t.unreadCount > 99 ? "99+" : t.unreadCount}
                            </span>
                          </>
                        )}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="truncate">{t.counterpart.fullName ?? "AbangCebu user"}</span>
                        <Badge variant="outline" className="px-1.5 py-0 text-[0.65rem] capitalize">
                          {t.counterpart.role}
                        </Badge>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <MessagePreviewContent text={t.lastMessagePreview} />
                      </span>
                      <span className="flex items-center justify-between gap-2 text-xs">
                        <Badge
                          variant={listingBadgeLabel(t) === "Published · Available" ? "default" : "secondary"}
                          className="truncate px-1.5 py-0 text-[0.65rem]"
                        >
                          {listingBadgeLabel(t)}
                        </Badge>
                        <time dateTime={t.lastMessageAt ?? undefined} className="shrink-0 text-muted-foreground text-[0.7rem]">
                          {formatMessageTime(t.lastMessageAt)}
                        </time>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
