import type { RefObject } from "react";
import { AlertCircle, ArrowDown, Clock } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Bubble,
  BubbleAttachments,
  BubbleContent,
  BubbleGroup,
  BubbleQuote,
  Marker,
  MarkerContent,
  Message,
  MessageAvatar,
  MessageContent,
  MessageScroller,
  attachmentPreviewLabel,
  type MessageScrollerHandle,
} from "@/components/ui/chat";
import { MessageItem, formatDateSeparator, getInitials, isSameDay, shouldShowMarker } from "./MessagingMessageItem";
import type { RentalMessageAttachment, RentalMessageItem, RentalQuotedMessage, RentalThreadSummary } from "./messaging-client";

export type OutboxItem = {
  operationId: string;
  body: string;
  replyTo?: RentalQuotedMessage | null;
  attachments?: RentalMessageAttachment[];
  status: "sending" | "failed";
  createdAt: string;
};

export function MessageTimeline({
  scrollerRef,
  onScrollBottomChange,
  showScrollBottom,
  hasMore,
  loadingOlder,
  loadOlder,
  detailLoading,
  detailError,
  messages,
  outbox,
  userId,
  userName,
  userAvatarUrl,
  sender,
  counterpart,
  handleReportMessage,
  startReply,
  jumpToMessage,
  handlePhotoClick,
  deliver,
  onDismiss,
}: {
  scrollerRef: RefObject<MessageScrollerHandle | null>;
  onScrollBottomChange: (atBottom: boolean) => void;
  showScrollBottom: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  detailLoading: boolean;
  detailError: string | null;
  messages: RentalMessageItem[];
  outbox: OutboxItem[];
  userId: string;
  userName: string | null | undefined;
  userAvatarUrl: string | null | undefined;
  sender: { fullName: string | null; avatarUrl: string | null };
  counterpart: RentalThreadSummary["counterpart"];
  handleReportMessage: (messageId: string) => void;
  startReply: (message: RentalMessageItem) => void;
  jumpToMessage: (messageId: string) => void;
  handlePhotoClick: (url: string) => void;
  deliver: (item: OutboxItem) => void;
  onDismiss: (operationId: string) => void;
}) {
  const messageElements: React.ReactNode[] = [];
  for (let i = 0; i < messages.length; i++) {
    const current = messages[i];
    const prev = i > 0 ? messages[i - 1] : null;
    const next = i < messages.length - 1 ? messages[i + 1] : null;

    if (shouldShowMarker(current, prev)) {
      messageElements.push(
        <Marker key={`marker-${current.id}`}>
          <MarkerContent>{formatDateSeparator(current.createdAt)}</MarkerContent>
        </Marker>
      );
    }

    const isMine = current.senderId === userId;
    const isNextSameSender =
      next &&
      next.senderId === current.senderId &&
      isSameDay(new Date(current.createdAt), new Date(next.createdAt));
    const hasSameDayOutbox =
      isMine && !next && outbox.length > 0 &&
      isSameDay(new Date(current.createdAt), new Date(outbox[0].createdAt));
    const showAvatar = !isNextSameSender && !hasSameDayOutbox;

    messageElements.push(
      <MessageItem
        key={current.id}
        message={current}
        mine={isMine}
        counterpart={counterpart}
        sender={isMine ? sender : undefined}
        showAvatar={showAvatar}
        onReport={handleReportMessage}
        onReply={startReply}
        onJumpToMessage={jumpToMessage}
        onPhotoClick={handlePhotoClick}
      />
    );
  }

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <MessageScroller
        ref={scrollerRef}
        onScrollBottomChange={onScrollBottomChange}
        className="p-3"
      >
        {hasMore && (
          <div className="mb-3 grid">
            <Button variant="outline" size="sm" disabled={loadingOlder} onClick={() => void loadOlder()}>
              {loadingOlder ? "Loading…" : "Load older messages"}
            </Button>
          </div>
        )}
        {detailLoading && !messages.length ? (
          <div className="grid gap-3" role="status" aria-label="Loading messages">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className={`h-14 ${i % 2 ? "ml-auto w-2/3" : "w-3/4"}`} />
            ))}
          </div>
        ) : detailError && !messages.length ? (
          <p role="alert" className="text-sm">
            {detailError}
          </p>
        ) : (
          <ol className="grid gap-2 list-none p-0 m-0">
            {messageElements}
            {outbox.map((o, index) => (
              <Message key={o.operationId} mine>
                <MessageContent mine>
                  <BubbleGroup>
                    <Bubble
                      mine={true}
                      hasAttachmentOnly={Boolean(o.attachments && o.attachments.length > 0 && !o.body && !o.replyTo)}
                      className={
                        o.status === "sending"
                          ? "border border-border bg-card/80 text-muted-foreground animate-pulse"
                          : "border border-destructive/40 bg-destructive/10 text-foreground"
                      }
                    >
                      {o.replyTo && (
                        <BubbleQuote
                          author={o.replyTo.senderName}
                          body={o.replyTo.body}
                          attachments={o.replyTo.attachments}
                          mine={true}
                          isUnavailable={o.replyTo.isUnavailable}
                        />
                      )}
                      {o.attachments && o.attachments.length > 0 && (
                        <BubbleAttachments
                          attachments={o.attachments}
                          onPhotoClick={(idx) => {
                            const url = o.attachments?.[idx]?.url;
                            if (url) handlePhotoClick(url);
                          }}
                        />
                      )}
                      {o.body && <BubbleContent>{o.body}</BubbleContent>}
                      {o.status === "sending" ? (
                        <div className="mt-1 flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
                          <Clock size={12} className="animate-spin" aria-hidden="true" />
                          <span>Sending…</span>
                        </div>
                      ) : (
                        <div
                          role="alert"
                          className="mt-1.5 flex items-center justify-between gap-3 text-xs text-destructive"
                        >
                          <span className="flex items-center gap-1">
                            <AlertCircle size={13} aria-hidden="true" />
                            <span>Message wasn&apos;t sent</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="min-h-8 h-8 px-2 text-xs border-destructive/30 hover:bg-destructive/10"
                              onClick={() => void deliver(o)}
                            >
                              Retry
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label="Dismiss unsent message"
                              className="min-h-8 h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                              onClick={() => onDismiss(o.operationId)}
                            >
                              Dismiss
                            </Button>
                          </div>
                        </div>
                      )}
                    </Bubble>
                  </BubbleGroup>
                </MessageContent>
                {index === outbox.length - 1 ? (
                  <MessageAvatar>
                    <Avatar className="size-7">
                      <AvatarImage src={userAvatarUrl ?? undefined} alt={userName ?? ""} />
                      <AvatarFallback className="text-[0.65rem]">{getInitials(userName ?? "You")}</AvatarFallback>
                    </Avatar>
                  </MessageAvatar>
                ) : (
                  <div className="size-7 shrink-0" aria-hidden="true" />
                )}
              </Message>
            ))}
          </ol>
        )}
      </MessageScroller>

      {showScrollBottom && (
        <button
          type="button"
          aria-label="Scroll to latest messages"
          onClick={() => scrollerRef.current?.scrollToBottom(true)}
          className="absolute bottom-4 right-4 z-20 flex size-9 items-center justify-center rounded-full bg-card/95 text-foreground border border-border shadow-lg backdrop-blur-xs transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          <ArrowDown size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
