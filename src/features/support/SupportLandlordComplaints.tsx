import type { Dispatch, SetStateAction } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { SupportTicketRecord } from "@/lib/support/constants";

export function SupportLandlordComplaints({
  awaitingLandlordComplaints,
  landlordComplaintsError,
  landlordResponseError,
  landlordResponseText,
  setLandlordResponseText,
  landlordSubmittingId,
  handleLandlordResponse,
}: {
  awaitingLandlordComplaints: SupportTicketRecord[];
  landlordComplaintsError: string | null;
  landlordResponseError: string | null;
  landlordResponseText: Record<string, string>;
  setLandlordResponseText: Dispatch<SetStateAction<Record<string, string>>>;
  landlordSubmittingId: string | null;
  handleLandlordResponse: (ticketId: string) => Promise<void>;
}) {
  return (
    <section className="rounded-2xl border border-action/30 bg-action/5 p-5 text-card-foreground shadow-sm sm:p-6" aria-labelledby="landlord-complaints-heading">
      <h2 id="landlord-complaints-heading" className="m-0 text-base font-semibold">Complaints Awaiting Your Response</h2>
      <p className="mt-1 text-xs text-muted-foreground">Customer Support requested your response to the following complaints.</p>
      {landlordComplaintsError && <Alert variant="error" className="mt-3">{landlordComplaintsError}</Alert>}
      {landlordResponseError && <Alert variant="error" className="mt-3">{landlordResponseError}</Alert>}
      <div className="mt-4 grid gap-4">
        {awaitingLandlordComplaints.map((complaint) => (
          <div key={complaint.id} className="rounded-xl border border-border bg-card p-4">
            <h3 className="m-0 text-sm font-semibold">{complaint.subject}</h3>
            {complaint.landlordInquiryNote && <p className="mt-2 text-sm"><strong>Support inquiry:</strong> {complaint.landlordInquiryNote}</p>}
            <label htmlFor={`landlord-response-${complaint.id}`} className="mt-3 block text-sm font-medium">Your response</label>
            <textarea
              id={`landlord-response-${complaint.id}`}
              rows={3}
              maxLength={2000}
              value={landlordResponseText[complaint.id] ?? ""}
              onChange={(event) => setLandlordResponseText((previous) => ({ ...previous, [complaint.id]: event.target.value }))}
              disabled={landlordSubmittingId !== null}
              className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            <Button size="sm" onClick={() => void handleLandlordResponse(complaint.id)} disabled={landlordSubmittingId !== null || (landlordResponseText[complaint.id] ?? "").trim().length < 5}>
              {landlordSubmittingId === complaint.id ? "Sending…" : "Submit response"}
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
