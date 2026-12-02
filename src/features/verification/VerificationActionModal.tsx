"use client";

import { useRef, useState } from "react";
import { FileCheck, FileText, Upload } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { notify } from "@/components/ui/AppToaster";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { MediaPreviewModal } from "@/components/ui/MediaPreviewModal";
import { Select } from "@/components/ui/Select";
import { newOperationId } from "@/features/admin/admin-api";

export type VerificationQueueItem = {
  id: string;
  title?: string | null;
  description?: string | null;
  propertyType?: string | null;
  streetAddress?: string | null;
  barangay?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  coverPhotoUrl?: string | null;
  photoUrls?: string[];
  monthlyRent?: number | null;
  landlordId?: string | null;
  landlordName?: string | null;
  landlordPhone?: string | null;
  landlordAvatarUrl?: string | null;
  landlordBio?: string | null;
  submissionDraftId: string;
  submissionExpectedRevision: number;
  submissionOperationId: string;
  submissionCreatedAt: string;
  reviewStatus: string;
  fieldVerificationStatus: string;
  fieldVerifiedBy?: string | null;
  fieldVerifiedAt?: string | null;
  fieldVerificationMethod?: string | null;
  fieldVerificationNotes?: string | null;
  fieldVerificationProof?: Array<{ kind: string; object_path: string; signedUrl?: string | null }>;
  fieldVerificationProxyName?: string | null;
  fieldVerificationProxyRelationship?: string | null;
};

type VerificationProof = NonNullable<VerificationQueueItem["fieldVerificationProof"]>[number];
type VerificationStatus = "verified" | "flagged";

export async function submitVerificationDecisionRequest({
  userId,
  item,
  status,
  notes,
  proof,
  visitWith,
  proxyName,
  proxyRelationship,
}: {
  userId: string;
  item: VerificationQueueItem;
  status: VerificationStatus;
  notes: string;
  proof: VerificationProof[];
  visitWith: "owner" | "representative";
  proxyName: string;
  proxyRelationship: string;
}): Promise<void> {
  const res = await fetch(`/api/verification/queue/${item.id}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-expected-user-id": userId,
    },
    body: JSON.stringify({
      contractVersion: 2,
      operationId: newOperationId(),
      submissionDraftId: item.submissionDraftId,
      submissionExpectedRevision: item.submissionExpectedRevision,
      status,
      method: "site_visit",
      notes,
      proof,
      visitWith,
      representativeName: visitWith === "representative" ? proxyName : null,
      representativeRelationship: visitWith === "representative" ? proxyRelationship : null,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || "Failed to submit verification.");
  }
}

export function VerificationActionModal({
  userId,
  item,
  onClose,
  onSuccess,
}: {
  userId: string;
  item: VerificationQueueItem | null;
  onClose: () => void;
  onSuccess?: (status: VerificationStatus) => void;
}) {
  const [previewMedia, setPreviewMedia] = useState<{ url: string; title: string } | null>(null);
  const isHistorical = item?.fieldVerificationMethod === "video_call" || item?.fieldVerificationMethod === "proxy_meeting";
  const [visitWith, setVisitWith] = useState<"owner" | "representative">(
    isHistorical && item?.fieldVerificationProxyName ? "representative" : "owner",
  );
  const [proxyName, setProxyName] = useState(isHistorical ? item?.fieldVerificationProxyName || "" : "");
  const [proxyRelationship, setProxyRelationship] = useState(isHistorical ? item?.fieldVerificationProxyRelationship || "" : "");
  const [notes, setNotes] = useState(item?.fieldVerificationNotes || "");
  const [proofList, setProofList] = useState<VerificationProof[]>(item?.fieldVerificationProof || []);
  const [uploading, setUploading] = useState(false);
  const [actionSaving, setActionSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const activeItemRef = useRef(item);

  function closeActionModal() {
    activeItemRef.current = null;
    setPreviewMedia(null);
    onClose();
  }

  async function handleFileUpload(file: File) {
    if (!item) return;
    const targetId = item.id;
    setUploading(true);
    setActionError(null);
    try {
      const formData = new FormData();
      formData.append("operationId", newOperationId());
      formData.append("kind", "proof");
      formData.append("file", file);

      const res = await fetch(`/api/verification/queue/${targetId}/media`, {
        method: "POST",
        headers: { "x-expected-user-id": userId },
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to upload verification file.");
      }

      const uploaded = await res.json();
      if (!activeItemRef.current || activeItemRef.current.id !== targetId) return;
      setProofList((prev) => [
        ...prev,
        {
          kind: uploaded.kind,
          object_path: uploaded.objectPath,
          signedUrl: uploaded.signedUrl,
        },
      ]);
      notify("success", "verification-upload", "Proof uploaded successfully.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to upload proof.";
      setActionError(msg);
      notify("error", "verification-upload", msg);
    } finally {
      setUploading(false);
    }
  }

  async function submitVerification(status: VerificationStatus) {
    if (!item || actionSaving || uploading) return;
    if (status === "verified" && proofList.length === 0) {
      setActionError("Verification requires at least one proof item (photo or document).");
      return;
    }
    if (notes.trim().length < 5) {
      setActionError("Please provide inspection notes (minimum 5 characters).");
      return;
    }
    if (visitWith === "representative" && (!proxyName.trim() || !proxyRelationship.trim())) {
      setActionError("Representative name and relationship are required.");
      return;
    }

    setActionSaving(true);
    setActionError(null);
    try {
      await submitVerificationDecisionRequest({
        userId,
        item,
        status,
        notes: notes.trim(),
        proof: proofList,
        visitWith,
        proxyName: proxyName.trim(),
        proxyRelationship: proxyRelationship.trim(),
      });

      notify(
        "success",
        "verification-submit",
        status === "verified"
          ? "Property marked as verified & notified admin."
          : "Property flagged with issues."
      );
      closeActionModal();
      onSuccess?.(status);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to submit verification.";
      setActionError(msg);
      notify("error", "verification-submit", msg);
    } finally {
      setActionSaving(false);
    }
  }

  return (
    <>
      <Modal
        open={Boolean(item)}
        onClose={() => {
          if (!actionSaving) closeActionModal();
        }}
        title="Field Verification Inspection"
        description={item?.title || "Verify Property"}
        className="max-h-[calc(100dvh-2rem)] lg:max-h-[85dvh] max-w-xl overflow-y-auto"
      >
        {item && (
          <div className="grid gap-4 text-sm">
            <div className="rounded-xl border border-border bg-card p-3 space-y-1">
              <p className="m-0 font-semibold">{item.title}</p>
              <p className="m-0 text-xs text-muted-foreground">
                {[item.streetAddress, item.barangay, item.city].filter(Boolean).join(", ")}
              </p>
              <p className="m-0 text-xs text-muted-foreground">
                Landlord: {item.landlordName} ({item.landlordPhone || "No phone"})
              </p>
            </div>

            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-foreground">Verification method</span>
              <div className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
                <FileCheck size={16} aria-hidden="true" className="text-action" />
                <span className="font-medium">Site visit</span>
              </div>
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="visit-with" className="text-xs font-medium text-foreground">
                Verified with
              </label>
              <Select
                id="visit-with"
                aria-label="Verified with"
                options={[
                  { value: "owner", label: "Owner" },
                  { value: "representative", label: "Representative" },
                ]}
                value={visitWith}
                onValueChange={(val) => setVisitWith(val as "owner" | "representative")}
              />
            </div>

            {visitWith === "representative" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <label htmlFor="proxy-name" className="text-xs font-medium text-foreground">
                    Representative name
                  </label>
                  <Input
                    id="proxy-name"
                    placeholder="Full name of representative"
                    value={proxyName}
                    onChange={(e) => setProxyName(e.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="proxy-rel" className="text-xs font-medium text-foreground">
                    Relationship
                  </label>
                  <Input
                    id="proxy-rel"
                    placeholder="e.g. Caretaker, Relative"
                    value={proxyRelationship}
                    onChange={(e) => setProxyRelationship(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="grid gap-1.5">
              <label htmlFor="verify-notes" className="text-xs font-medium text-foreground">
                Inspection notes (min 5 chars)
              </label>
              <textarea
                id="verify-notes"
                aria-label="Inspection notes"
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Describe observations, building conditions, met landlord or caretaker..."
                className="w-full rounded-md border border-input bg-card p-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            <div className="grid gap-2 border-t border-border/60 pt-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Proof documents & photos
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Kind: Proof</span>
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium hover:bg-muted">
                  <Upload size={14} aria-hidden="true" />
                  {uploading ? "Uploading…" : "Upload proof file"}
                  <input
                    type="file"
                    className="sr-only"
                    disabled={uploading}
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileUpload(file);
                    }}
                  />
                </label>
              </div>

              {proofList.length > 0 ? (
                <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
                  {proofList.map((proof, i) => (
                    <li key={proof.object_path || i} className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs">
                      <FileText size={14} aria-hidden="true" />
                      <span>Proof {i + 1} ({proof.kind})</span>
                      {proof.signedUrl && (
                        <button
                          type="button"
                          data-media-url={proof.signedUrl}
                          onClick={() => setPreviewMedia({ url: proof.signedUrl!, title: `Proof ${i + 1} (${proof.kind})` })}
                          className="ml-1 cursor-pointer text-action underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          View
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-xs text-muted-foreground">No proof uploaded yet. Verified status requires at least one proof file.</p>
              )}
            </div>

            {actionError && <Alert variant="error">{actionError}</Alert>}

            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-2">
              <Button variant="outline" onClick={closeActionModal} disabled={actionSaving}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => submitVerification("flagged")}
                disabled={actionSaving || uploading || notes.trim().length < 5}
              >
                Flag Issue
              </Button>
              <Button
                variant="primary"
                onClick={() => submitVerification("verified")}
                disabled={actionSaving || uploading || notes.trim().length < 5 || proofList.length === 0}
              >
                Mark Verified & Notify Admin
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <MediaPreviewModal
        open={Boolean(previewMedia)}
        onClose={() => setPreviewMedia(null)}
        url={previewMedia?.url ?? null}
        title={previewMedia?.title ?? "Proof preview"}
      />
    </>
  );
}
