import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, FileText, Headset, Paperclip, Send, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { notify } from "@/components/ui/AppToaster";
import { Button } from "@/components/ui/Button";
import { Field, FieldError } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { SUPPORT_CATEGORIES, type SupportCategory, type SupportTicketRecord } from "@/lib/support/constants";
import { validateSupportAttachmentFiles, validateSupportSubmission, type SupportFieldErrors } from "@/lib/support/validation";
import { formatFileSize, generateUuid } from "./support-ticket-helpers";

export function SupportRequestForm({
  authenticated,
  userId,
  userRole,
  initialName,
  initialEmail,
  initialErrors,
  onTicketCreated,
}: {
  authenticated: boolean;
  userId: string | null;
  userRole: string | null;
  initialName: string;
  initialEmail: string;
  initialErrors: SupportFieldErrors;
  onTicketCreated: (ticket: SupportTicketRecord) => void;
}) {
  // Form State
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [category, setCategory] = useState<string>("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [listingId, setListingId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [website, setWebsite] = useState(""); // Honeypot

  // Status & Validation
  const [errors, setErrors] = useState<SupportFieldErrors>(initialErrors);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<{
    ticketNumber: string;
    id: string;
    guestStatusUrl?: string | null;
  } | null>(null);
  const [operationId, setOperationId] = useState(() => generateUuid());

  const fileInputRef = useRef<HTMLInputElement>(null);

  function focusFirstError(fieldErrors: SupportFieldErrors) {
    const order: (keyof SupportFieldErrors)[] = [
      "requesterName",
      "requesterEmail",
      "category",
      "subject",
      "relatedListingId",
      "description",
      "attachments",
    ];
    const fieldIdMap: Record<keyof SupportFieldErrors, string> = {
      requesterName: "support-name",
      requesterEmail: "support-email",
      category: "support-category",
      subject: "support-subject",
      relatedListingId: "support-listing-id",
      description: "support-description",
      attachments: "support-add-attachment-btn",
    };
    for (const key of order) {
      if (fieldErrors[key]) {
        if (key === "attachments") {
          const addBtn = document.getElementById("support-add-attachment-btn");
          if (addBtn instanceof HTMLButtonElement && !addBtn.disabled) {
            addBtn.focus();
            return;
          }
          const removeBtn = document.querySelector<HTMLButtonElement>('#support-attachments-list button[aria-label^="Remove "]:not(:disabled)');
          if (removeBtn) {
            removeBtn.focus();
            return;
          }
          const errorEl = document.getElementById("support-attachments-error");
          if (errorEl) {
            errorEl.focus();
            return;
          }
        }
        const el = document.getElementById(fieldIdMap[key]);
        if (el) {
          el.focus();
          return;
        }
      }
    }
  }

  function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    if (selected.length === 0) return;

    if (files.length + selected.length > 3) {
      const overflowMsg = `You can attach up to 3 files total. ${selected[0].name} and any extra selections were not added.`;
      setErrors((prev) => ({ ...prev, attachments: overflowMsg }));
      event.currentTarget.value = "";
      return;
    }

    const merged = [...files, ...selected];
    const attachmentError = validateSupportAttachmentFiles(merged);
    if (attachmentError) {
      setErrors((prev) => ({ ...prev, attachments: attachmentError }));
      event.currentTarget.value = "";
      return;
    }

    setErrors((prev) => ({ ...prev, attachments: undefined }));
    setFiles(merged);
    event.currentTarget.value = "";
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setErrors((prev) => ({ ...prev, attachments: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    // Honeypot check: silently accept to thwart spam bots
    if (website.trim().length > 0) {
      setSubmitting(true);
      await new Promise((r) => setTimeout(r, 600));
      setSubmitting(false);
      setSubmittedTicket({
        ticketNumber: "SUP-01001",
        id: generateUuid(),
      });
      notify("success", "support-ticket-submitted", "Support request submitted successfully.");
      return;
    }

    // Attachment validation
    const attachmentError = validateSupportAttachmentFiles(files);
    if (attachmentError) {
      const attachmentErrors = { attachments: attachmentError };
      setErrors(attachmentErrors);
      setFormError(attachmentError);
      requestAnimationFrame(() => focusFirstError(attachmentErrors));
      return;
    }

    const opId = operationId || generateUuid();
    const validation = validateSupportSubmission({
      operationId: opId,
      requesterName: name,
      requesterEmail: email,
      category,
      subject,
      description,
      relatedListingId: listingId.trim() || undefined,
      website,
    });

    if (!validation.ok) {
      setErrors(validation.errors);
      setFormError(validation.message);
      focusFirstError(validation.errors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setErrors({});

    try {
      const formData = new FormData();
      formData.set("operationId", validation.value.operationId);
      formData.set("requesterName", validation.value.requesterName);
      formData.set("requesterEmail", validation.value.requesterEmail);
      formData.set("category", validation.value.category);
      formData.set("subject", validation.value.subject);
      formData.set("description", validation.value.description);
      if (validation.value.relatedListingId) {
        formData.set("relatedListingId", validation.value.relatedListingId);
      }
      formData.set("website", website);

      for (const file of files) {
        formData.append("attachments", file);
      }

      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: userId ? { "x-expected-user-id": userId } : undefined,
        body: formData,
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const errorMsg =
          payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Failed to submit your support request. Please try again.";
        const rawServerErrors =
          payload && typeof payload === "object" && "errors" in payload && payload.errors && typeof payload.errors === "object"
            ? (payload.errors as Record<string, unknown>)
            : null;
        const serverFieldErrors: SupportFieldErrors = {};
        if (rawServerErrors) {
          const fieldKeys: (keyof SupportFieldErrors)[] = [
            "requesterName",
            "requesterEmail",
            "category",
            "subject",
            "description",
            "relatedListingId",
            "attachments",
          ];
          for (const key of fieldKeys) {
            if (typeof rawServerErrors[key] === "string" && rawServerErrors[key]) {
              serverFieldErrors[key] = rawServerErrors[key];
            }
          }
        }
        const hasFieldErrors = Object.keys(serverFieldErrors).length > 0;
        if (hasFieldErrors) {
          setErrors(serverFieldErrors);
          setSubmitting(false);
          requestAnimationFrame(() => focusFirstError(serverFieldErrors));
        } else {
          notify("error", "support-ticket-error", errorMsg);
        }
        setFormError(errorMsg);
        return;
      }

      const createdTicketNumber: string =
        payload?.ticketNumber ?? payload?.ticket?.ticketNumber ?? "SUP-RECEIVED";
      const createdId: string = payload?.id ?? payload?.ticket?.id ?? opId;
      const returnedToken =
        typeof payload?.guestToken === "string" && payload.guestToken ? payload.guestToken : null;
      const guestStatusUrl =
        !authenticated && returnedToken
          ? `/support?ticket=${encodeURIComponent(createdId)}#token=${encodeURIComponent(returnedToken)}`
          : null;
      const returnedAttachments = Array.isArray(payload?.ticket?.attachments)
        ? (payload.ticket.attachments as SupportTicketRecord["attachments"])
        : files.map((f) => ({
            fileName: f.name,
            fileSize: f.size,
            mimeType: f.type,
            storagePath: "",
          }));

      notify("success", "support-ticket-submitted", "Support request submitted successfully.");
      setSubmittedTicket({
        ticketNumber: createdTicketNumber,
        id: createdId,
        guestStatusUrl,
      });

      if (authenticated) {
        const newRecord: SupportTicketRecord = {
          id: createdId,
          ticketNumber: createdTicketNumber,
          userId: userId ?? null,
          requesterName: validation.value.requesterName,
          requesterEmail: validation.value.requesterEmail,
          requesterRole: userRole ?? "guest",
          category: validation.value.category as SupportCategory,
          subject: validation.value.subject,
          description: validation.value.description,
          relatedListingId: validation.value.relatedListingId,
          attachments: returnedAttachments,
          status: "open",
          priority: "normal",
          supportResolutionNote: null,
          adminResponse: null,
          assignedAdminId: null,
          assignedAdminName: null,
          resolvedAt: null,
          createdAt: payload?.ticket?.createdAt ?? payload?.createdAt ?? new Date().toISOString(),
          updatedAt: payload?.ticket?.createdAt ?? payload?.createdAt ?? new Date().toISOString(),
        };

        onTicketCreated(newRecord);
      }

      // Reset fields for another request
      setSubject("");
      setDescription("");
      setListingId("");
      setFiles([]);
      setOperationId(generateUuid());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error. Please try again.";
      setFormError(msg);
      notify("error", "support-ticket-error", msg);
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForAnother() {
    setSubmittedTicket(null);
    setFormError(null);
    setErrors({});
  }

  return (
    <section
      className="rounded-2xl border border-border/70 bg-card p-5 text-card-foreground shadow-sm sm:p-6"
      aria-labelledby="contact-form-heading"
    >
      <header className="mb-5 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
          <Headset size={20} aria-hidden="true" />
        </span>
        <div>
          <h2 id="contact-form-heading" className="m-0 text-lg font-semibold">
            Submit a support request
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Provide the details below so we can route your ticket to the right specialist.
          </p>
        </div>
      </header>

      {/* Persistent Emerald Confirmation Alert */}
      {submittedTicket && (
        <Alert
          variant="success"
          className="mb-6 border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 size={20} className="shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <p className="m-0 font-semibold text-base">
                Support request received ({submittedTicket.ticketNumber})
              </p>
              <p className="m-0 text-sm opacity-90 leading-relaxed">
                Your request has been logged and assigned to our support queue. We review inquiries in order of urgency and aim to respond within one business day.
              </p>
              {submittedTicket.guestStatusUrl && (
                <div className="rounded-lg border border-emerald-500/30 bg-background/70 p-2.5 text-xs">
                  <p className="m-0 font-semibold">Save your private ticket status link</p>
                  <p className="m-0 mt-1 opacity-85">
                    Bookmark this link to check status updates and admin replies without signing in:
                  </p>
                  <Link
                    href={submittedTicket.guestStatusUrl}
                    className="mt-1.5 inline-block break-all font-mono font-semibold text-action underline"
                  >
                    {submittedTicket.guestStatusUrl}
                  </Link>
                </div>
              )}
              <div className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetForAnother}
                  className="text-xs bg-card"
                >
                  Submit another request
                </Button>
              </div>
            </div>
          </div>
        </Alert>
      )}

      {formError && (
        <Alert variant="error" className="mb-5">
          <p className="m-0">{formError}</p>
        </Alert>
      )}

      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        {/* Honeypot field for anti-spam */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          aria-hidden="true"
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          className="sr-only"
        />

        {/* Requester Name & Email */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <label htmlFor="support-name" className="text-sm font-medium">
              Full name <span className="text-destructive">*</span>
            </label>
            <Input
              id="support-name"
              name="requesterName"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.requesterName) setErrors((prev) => ({ ...prev, requesterName: undefined }));
              }}
              placeholder="Your full name"
              required
              minLength={2}
              maxLength={100}
              disabled={submitting}
              aria-invalid={Boolean(errors.requesterName)}
              aria-describedby={errors.requesterName ? "support-name-error" : undefined}
            />
            {errors.requesterName && (
              <FieldError id="support-name-error">{errors.requesterName}</FieldError>
            )}
          </Field>

          <Field>
            <label htmlFor="support-email" className="text-sm font-medium">
              Email address <span className="text-destructive">*</span>
            </label>
            <Input
              id="support-email"
              name="requesterEmail"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.requesterEmail) setErrors((prev) => ({ ...prev, requesterEmail: undefined }));
              }}
              placeholder="you@example.com"
              required
              maxLength={254}
              disabled={submitting}
              aria-invalid={Boolean(errors.requesterEmail)}
              aria-describedby={errors.requesterEmail ? "support-email-error" : undefined}
            />
            {errors.requesterEmail && (
              <FieldError id="support-email-error">{errors.requesterEmail}</FieldError>
            )}
          </Field>
        </div>

        {/* Category Selection */}
        <Field>
          <label htmlFor="support-category" className="text-sm font-medium">
            Category <span className="text-destructive">*</span>
          </label>
          <Select
            id="support-category"
            name="category"
            value={category}
            onValueChange={(val) => {
              setCategory(val);
              if (errors.category) setErrors((prev) => ({ ...prev, category: undefined }));
            }}
            options={SUPPORT_CATEGORIES.map((c) => ({
              value: c.value,
              label: c.label,
            }))}
            disabled={submitting}
            aria-invalid={Boolean(errors.category)}
            aria-describedby={errors.category ? "support-category-error" : undefined}
          />
          {errors.category && (
            <FieldError id="support-category-error">{errors.category}</FieldError>
          )}
        </Field>

        {/* Subject */}
        <Field>
          <label htmlFor="support-subject" className="text-sm font-medium">
            Subject <span className="text-destructive">*</span>
          </label>
          <Input
            id="support-subject"
            name="subject"
            type="text"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              if (errors.subject) setErrors((prev) => ({ ...prev, subject: undefined }));
            }}
            placeholder="Brief summary of your issue"
            required
            minLength={5}
            maxLength={140}
            disabled={submitting}
            aria-invalid={Boolean(errors.subject)}
            aria-describedby={errors.subject ? "support-subject-error" : undefined}
          />
          {errors.subject && (
            <FieldError id="support-subject-error">{errors.subject}</FieldError>
          )}
        </Field>

        {/* Optional Related Listing ID */}
        <Field>
          <label htmlFor="support-listing-id" className="text-sm font-medium">
            Related Listing ID <span className="text-xs font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input
            id="support-listing-id"
            name="relatedListingId"
            type="text"
            value={listingId}
            onChange={(e) => {
              setListingId(e.target.value);
              if (errors.relatedListingId) setErrors((prev) => ({ ...prev, relatedListingId: undefined }));
            }}
            placeholder="e.g. 123e4567-e89b-12d3-a456-426614174000 (optional)"
            disabled={submitting}
            aria-invalid={Boolean(errors.relatedListingId)}
            aria-describedby={errors.relatedListingId ? "support-listing-error" : undefined}
          />
          {errors.relatedListingId && (
            <FieldError id="support-listing-error">{errors.relatedListingId}</FieldError>
          )}
        </Field>

        {/* Description */}
        <Field>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="support-description" className="text-sm font-medium">
              Description <span className="text-destructive">*</span>
            </label>
            <span
              className={cn(
                "text-xs",
                description.length > 0 && (description.length < 20 || description.length > 3000)
                  ? "text-destructive font-medium"
                  : "text-muted-foreground"
              )}
            >
              {description.length} / 3,000 characters (min. 20)
            </span>
          </div>
          <textarea
            id="support-description"
            name="description"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
            }}
            placeholder="Describe what happened and how we can help..."
            rows={5}
            minLength={20}
            maxLength={3000}
            required
            disabled={submitting}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "support-description-error" : undefined}
            className="min-h-32 w-full rounded-[var(--radius)] border border-input bg-card px-3 py-2 text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive text-sm"
          />
          {errors.description && (
            <FieldError id="support-description-error">{errors.description}</FieldError>
          )}
        </Field>

        {/* Attachments Section */}
        <Field>
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm font-medium">
              Attachments <span className="text-xs font-normal text-muted-foreground">(optional, up to 3 files)</span>
            </label>
            <span className="text-xs text-muted-foreground">
              JPG, PNG, WebP, PDF &le; 5 MB each
            </span>
          </div>

          <input
            ref={fileInputRef}
            id="support-file-input"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            onChange={handleFilesChange}
            disabled={submitting || files.length >= 3}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="support-add-attachment-btn"
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitting || files.length >= 3}
              aria-invalid={Boolean(errors.attachments)}
              aria-describedby={errors.attachments ? "support-attachments-error" : undefined}
              className="text-xs"
            >
              <Paperclip size={14} aria-hidden="true" />
              <span>{files.length === 0 ? "Add attachment" : `Add more (${files.length}/3)`}</span>
            </Button>
          </div>

          {/* Removable file chips */}
          {files.length > 0 && (
            <div id="support-attachments-list" className="mt-2 flex flex-wrap gap-2" aria-label="Attached files">
              {files.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-xs text-foreground"
                >
                  <FileText size={13} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="max-w-40 truncate font-medium">{file.name}</span>
                  <span className="text-muted-foreground">({formatFileSize(file.size)})</span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => removeFile(idx)}
                    disabled={submitting}
                    className="ml-1 rounded-sm p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {errors.attachments && (
            <FieldError id="support-attachments-error" tabIndex={-1}>{errors.attachments}</FieldError>
          )}
        </Field>

        {/* Submit Action */}
        <div className="flex items-center justify-end pt-3">
          <Button
            type="submit"
            disabled={submitting}
            className="min-w-32"
          >
            <Send size={16} aria-hidden="true" />
            <span>{submitting ? "Submitting…" : "Submit request"}</span>
          </Button>
        </div>
      </form>
    </section>
  );
}
