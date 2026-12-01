"use client";

import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import { Image as ImageIcon, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

export type StagedAttachment = {
  id: string;
  file: File;
  previewUrl: string;
  status: "uploading" | "ready" | "error";
  storagePath?: string;
  mimeType?: string;
  errorMessage?: string;
};

export function StagedAttachmentsTray({
  attachments,
  onRetry,
  onRemove,
}: {
  attachments: StagedAttachment[];
  onRetry: (attachment: StagedAttachment) => void;
  onRemove: (attachmentId: string) => void;
}) {
  return (
    <>
      {attachments.length > 0 && (
        <div className="flex gap-2 overflow-x-auto py-1 scrollbar-thin">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="relative flex items-center gap-2 rounded-xl border border-border bg-card p-1.5 pr-2 shadow-2xs shrink-0 max-w-48 text-xs"
            >
              <div className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                {attachment.previewUrl ? (
                  <Image src={attachment.previewUrl} alt="" fill unoptimized className="object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-muted-foreground">
                    <ImageIcon size={16} aria-hidden="true" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="m-0 font-medium truncate">{attachment.file.name}</p>
                <span className="text-[0.68rem] text-muted-foreground">
                  {attachment.status === "uploading" ? (
                    <span className="text-action font-semibold">Uploading…</span>
                  ) : attachment.status === "error" ? (
                    <span className="text-destructive font-semibold">Failed</span>
                  ) : (
                    (attachment.file.size / (1024 * 1024)).toFixed(1) + " MB"
                  )}
                </span>
              </div>
              {attachment.status === "error" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Retry upload"
                  onClick={() => void onRetry(attachment)}
                  className="size-6 min-h-6 p-0 text-action hover:text-action-hover"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={"Remove " + attachment.file.name}
                onClick={() => onRemove(attachment.id)}
                className="size-6 min-h-6 p-0 text-muted-foreground hover:text-foreground"
              >
                <X size={13} aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function MessagePhotoLightbox({
  url,
  onClose,
}: {
  url: string | null;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open={Boolean(url)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs transition-opacity" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 outline-none select-none"
          onClick={onClose}
        >
          <Dialog.Title className="sr-only">Photo preview</Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              aria-label="Close photo preview"
              onClick={(event) => {
                event.stopPropagation();
                onClose();
              }}
              className="absolute right-4 top-4 z-50 flex size-10 min-h-10 min-w-10 items-center justify-center rounded-full bg-black/60 text-white/80 hover:bg-black/90 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </Dialog.Close>
          {url && (
            <div
              className="relative max-h-[90dvh] max-w-[90dvw] w-auto h-auto flex items-center justify-center"
              onClick={(event) => event.stopPropagation()}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt="Photo preview"
                className="max-h-[90dvh] max-w-[90dvw] object-contain rounded-lg shadow-2xl select-none"
              />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
