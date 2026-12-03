import type { FormEvent } from "react";
import {
  ArrowUp,
  Clock,
  CornerUpLeft,
  Plus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MessagePreviewContent } from "@/components/ui/chat";
import { StagedAttachmentsTray, type StagedAttachment } from "./MessageAttachmentPreviews";
import { MESSAGE_MAX, type RentalQuotedMessage } from "./messaging-client";

export function ThreadComposer({
  send,
  handleDrop,
  blockedReason,
  replyingTo,
  userId,
  onCancelReply,
  stagedAttachments,
  retryUpload,
  removeAttachment,
  canSend,
  fileInputRef,
  handleFileInputChange,
  textareaRef,
  draft,
  setDraft,
  handlePaste,
  sending,
}: {
  send: (event: FormEvent) => void;
  handleDrop: (event: React.DragEvent<HTMLFormElement>) => void;
  blockedReason: string | null;
  replyingTo: RentalQuotedMessage | null;
  userId: string;
  onCancelReply: () => void;
  stagedAttachments: StagedAttachment[];
  retryUpload: (item: StagedAttachment) => void;
  removeAttachment: (id: string) => void;
  canSend: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileInputChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  draft: string;
  setDraft: (value: string) => void;
  handlePaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  sending: boolean;
}) {
  return (
    <form
      onSubmit={send}
      className="grid gap-2 border-t border-border bg-card p-2 sm:p-3 pb-[calc(.6rem+env(safe-area-inset-bottom))]"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {blockedReason && (
        <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          {blockedReason}
        </p>
      )}

      {/* Reply Header / Preview Bar */}
      {replyingTo && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-border/80 bg-muted/60 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <CornerUpLeft size={14} className="shrink-0 text-action" aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-semibold text-foreground">
                Replying to {replyingTo.senderId === userId ? "yourself" : replyingTo.senderName}
              </span>
              <p className="m-0 flex min-w-0 items-center gap-1.5 text-muted-foreground max-w-xs sm:max-w-md">
                <MessagePreviewContent
                  text={replyingTo.body}
                  attachments={replyingTo.attachments}
                  fallbackToAttachment
                />
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Cancel reply"
            onClick={onCancelReply}
            className="size-7 min-h-7 p-0 text-muted-foreground hover:text-foreground"
          >
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      )}

      <StagedAttachmentsTray
        attachments={stagedAttachments}
        onRetry={retryUpload}
        onRemove={removeAttachment}
      />

      <div className="flex items-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Attach photos"
          title="Attach photos"
          disabled={!canSend || stagedAttachments.length >= 5}
          onClick={() => fileInputRef.current?.click()}
          className="size-10 min-h-10 shrink-0 rounded-full bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground p-0 flex items-center justify-center cursor-pointer"
        >
          <Plus size={20} aria-hidden="true" />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={handleFileInputChange}
          className="sr-only"
        />
        <div className="relative flex-1 flex items-center rounded-2xl border border-input bg-muted/30 shadow-2xs transition-all focus-within:border-action focus-within:bg-card focus-within:ring-2 focus-within:ring-action/20">
          <label htmlFor="message-composer" className="sr-only">
            Message
          </label>
          <textarea
            ref={textareaRef}
            id="message-composer"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={handlePaste}
            disabled={!canSend}
            maxLength={MESSAGE_MAX}
            rows={1}
            placeholder={canSend ? "Message…" : "Messaging is not available"}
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
          disabled={
            !canSend ||
            sending ||
            (!draft.trim() && !stagedAttachments.some((a) => a.status === "ready")) ||
            stagedAttachments.some((a) => a.status === "uploading")
          }
          aria-label={sending ? "Sending message…" : "Send message"}
          className="size-10 min-h-10 shrink-0 rounded-full p-0 flex items-center justify-center bg-action text-action-foreground hover:bg-action-hover disabled:opacity-40 cursor-pointer"
        >
          {sending ? (
            <Clock size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <ArrowUp size={18} strokeWidth={2.5} aria-hidden="true" />
          )}
        </Button>
      </div>
      <div className="hidden sm:flex items-center justify-between px-1 text-[0.7rem] text-muted-foreground">
        <span>Enter to send · Shift+Enter for new line</span>
        <span>
          {draft.length} / {MESSAGE_MAX}
        </span>
      </div>
    </form>
  );
}
