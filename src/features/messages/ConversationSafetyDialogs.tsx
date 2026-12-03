import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ReportDialog } from "./MessagingMessageItem";
import { type RentalThreadSummary } from "./messaging-client";

export type ReportTarget = { targetType: "conversation" | "message"; messageId?: string };

export function ConversationSafetyDialogs({
  blockOpen,
  onBlockClose,
  busy,
  onBlock,
  reportTarget,
  thread,
  userId,
  onReportClose,
  onReportDone,
}: {
  blockOpen: boolean;
  onBlockClose: () => void;
  busy: boolean;
  onBlock: () => void;
  reportTarget: ReportTarget | null;
  thread: RentalThreadSummary;
  userId: string;
  onReportClose: () => void;
  onReportDone: (blocked: boolean) => void;
}) {
  return (
    <>
      <Modal
        open={blockOpen}
        onClose={onBlockClose}
        title="Block this user?"
        description="You and this user won't be able to send new messages in your shared conversations. Past messages stay readable."
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onBlockClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={onBlock}>
            Block user
          </Button>
        </div>
      </Modal>
      {reportTarget && (
        <ReportDialog
          thread={thread}
          userId={userId}
          targetType={reportTarget.targetType}
          messageId={reportTarget.messageId}
          onClose={onReportClose}
          onDone={onReportDone}
        />
      )}
    </>
  );
}
