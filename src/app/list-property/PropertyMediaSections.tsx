"use client";

import { FileText, ImagePlus, Upload } from "lucide-react";
import { PermitThumbnail, fileSize, getCityGuidance } from "./list-property-helpers";

export function PropertyPhotosSection({
  sectionClassName,
  photos,
  isDraggingPhotos,
  onIsDraggingPhotosChange,
  onAddPhotos,
  onRemovePhoto,
}: {
  sectionClassName: string;
  photos: File[];
  isDraggingPhotos: boolean;
  onIsDraggingPhotosChange: (isDragging: boolean) => void;
  onAddPhotos: (files: File[]) => void;
  onRemovePhoto: (index: number) => void;
}) {
  return (
    <section className={sectionClassName} aria-labelledby="property-photos-heading">
      <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-action"><ImagePlus size={19} aria-hidden="true" /></span><div><h2 id="property-photos-heading" className="m-0 text-lg font-semibold">Property photos</h2><p className="mb-0 mt-1 text-sm text-muted-foreground">Optional: up to 6 JPG, PNG, or WebP photos, 10 MB each.</p></div></div>
      <div className="grid gap-3">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onIsDraggingPhotosChange(true);
          }}
          onDragEnter={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onIsDraggingPhotosChange(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onIsDraggingPhotosChange(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onIsDraggingPhotosChange(false);
            onAddPhotos(Array.from(event.dataTransfer?.files ?? []));
          }}
          className={
            "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition " +
            (isDraggingPhotos
              ? "border-action bg-action/10 ring-2 ring-action/20"
              : "border-border/80 bg-card/60 hover:border-action/60 hover:bg-muted/30")
          }
          aria-label="Drag and drop photo upload area"
        >
          <label className="flex cursor-pointer flex-col items-center gap-2">
            <div className="grid size-12 place-items-center rounded-xl bg-action/10 text-action">
              <Upload size={22} aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <p className="m-0 text-sm font-semibold text-foreground">
                <span className="text-action underline underline-offset-2">Click to browse</span> or drag and drop photos here
              </p>
              <p className="m-0 text-xs text-muted-foreground">JPG, PNG, or WebP up to 10 MB each (max 6 photos)</p>
            </div>
            <input
              className="sr-only"
              name="propertyPhotos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => {
                const next = Array.from(event.target.files ?? []);
                event.target.value = "";
                onAddPhotos(next);
              }}
            />
          </label>
        </div>
        {photos.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6" aria-label="Selected property photos">
            {photos.map((photo, index) => (
              <div key={photo.name + "-" + index} className="group relative flex flex-col items-center overflow-hidden rounded-xl border border-border bg-card p-2">
                <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-muted">
                  <PermitThumbnail file={photo} className="size-full object-cover" />
                  {index === 0 && <span className="absolute left-1.5 top-1.5 rounded bg-action px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-action-foreground shadow-xs">Cover photo</span>}
                </div>
                <span className="mt-1.5 w-full truncate text-center text-xs text-muted-foreground">{photo.name}</span>
                <span className="text-[11px] text-muted-foreground">{fileSize(photo.size)}</span>
                <button
                  type="button"
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-border/80 px-2 text-xs font-semibold text-destructive hover:bg-destructive/10"
                  aria-label={"Remove " + photo.name}
                  onClick={() => onRemovePhoto(index)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function PermitUploadSection({
  sectionClassName,
  city,
  permitPhotos,
  isDraggingPermits,
  onIsDraggingPermitsChange,
  permitError,
  onSelectPermitPhotos,
  documentCategories,
  onDocumentCategoryChange,
  savedPermits,
  saving,
  onReplacePermit,
  onRemovePermit,
  permitNotRequiredConfirmed,
  onPermitNotRequiredConfirmedChange,
  permitExemptionReason,
  onPermitExemptionReasonChange,
}: {
  sectionClassName: string;
  city: string;
  permitPhotos: File[];
  isDraggingPermits: boolean;
  onIsDraggingPermitsChange: (isDragging: boolean) => void;
  permitError: string;
  onSelectPermitPhotos: (files: File[]) => void;
  documentCategories: Record<string, string>;
  onDocumentCategoryChange: (fileName: string, category: string) => void;
  savedPermits: File[] | null;
  saving: boolean;
  onReplacePermit: (file: File, index: number, replacement: File) => void;
  onRemovePermit: (index: number) => void;
  permitNotRequiredConfirmed: boolean;
  onPermitNotRequiredConfirmedChange: (confirmed: boolean) => void;
  permitExemptionReason: string;
  onPermitExemptionReasonChange: (reason: string) => void;
}) {
  return (
    <section className={sectionClassName} aria-labelledby="business-permit-heading">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-action"><FileText size={19} aria-hidden="true" /></span>
        <div>
          <h2 id="business-permit-heading" tabIndex={-1} className="m-0 rounded-sm text-lg font-semibold focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Business permit &amp; certification</h2>
          <p className="mb-0 mt-1 text-sm text-muted-foreground">Upload documents that verify your rental operation. Permit files stay private.</p>
        </div>
      </div>
      <p className="m-0 text-xs text-muted-foreground">Accepted: Mayor’s Permit, Barangay Clearance, Fire Safety (FSIC), Sanitary Permit, or Tax Declaration / Deed (PDF, JPG, PNG, WebP up to 10 MB each, max 5 files).</p>
      {(() => {
        const guidance = getCityGuidance(city);
        return (
          <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs text-muted-foreground">
            <p className="m-0 font-semibold text-foreground">{guidance.cityName} verification guidance</p>
            <p className="mb-0 mt-1 leading-relaxed">{guidance.text}</p>
          </div>
        );
      })()}
      <div
        onDragOver={(event) => { event.preventDefault(); onIsDraggingPermitsChange(true); }}
        onDragEnter={(event) => { event.preventDefault(); onIsDraggingPermitsChange(true); }}
        onDragLeave={(event) => { event.preventDefault(); if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onIsDraggingPermitsChange(false); }}
        onDrop={(event) => { event.preventDefault(); onIsDraggingPermitsChange(false); onSelectPermitPhotos(Array.from(event.dataTransfer?.files ?? [])); }}
        className={
          "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition focus-within:ring-2 focus-within:ring-action/40 " +
          (isDraggingPermits ? "border-action bg-action/10 ring-2 ring-action/20" : "border-border/80 bg-card/60 hover:border-action/60 hover:bg-muted/30")
        }
        aria-label="Drag and drop permit upload area"
      >
        <label className="flex cursor-pointer flex-col items-center gap-2">
          <div className="grid size-12 place-items-center rounded-xl bg-action/10 text-action"><Upload size={22} aria-hidden="true" /></div>
          <div className="space-y-0.5">
            <p className="m-0 text-sm font-semibold text-foreground"><span className="text-action underline underline-offset-2">Click to browse</span> or drag and drop permit files here</p>
            <p className="m-0 text-xs text-muted-foreground">PDF, JPG, PNG, or WebP up to 10 MB each (max 5 files)</p>
          </div>
          <input className="sr-only" name="permitPhotos" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" multiple aria-describedby={permitError ? "permit-upload-error" : undefined} onChange={(event) => { const input = event.currentTarget; const files = Array.from(input.files ?? []); input.value = ""; onSelectPermitPhotos(files); }} />
        </label>
      </div>
      {permitError && <p id="permit-upload-error" role="alert" className="m-0 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">{permitError}</p>}
      {permitPhotos.length > 0 && (
        <ul className="m-0 grid min-w-0 list-none gap-2 p-0 sm:grid-cols-2" aria-label="Selected permit files">
          {permitPhotos.map((file, index) => (
            <li key={file.name + "-" + index} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {file.type.startsWith("image/") ? <PermitThumbnail file={file} className="size-12 shrink-0 rounded object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded bg-muted text-muted-foreground"><FileText size={22} aria-hidden="true" /></span>}
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{file.name}</span>
                  <span className="block text-xs text-muted-foreground">{fileSize(file.size)} · {savedPermits?.includes(file) ? "Saved" : saving ? "Uploading…" : "Not saved yet"}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <select
                  aria-label={"Category for " + file.name}
                  value={documentCategories[file.name] ?? "mayors_permit"}
                  onChange={(event) => onDocumentCategoryChange(file.name, event.target.value)}
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs font-normal text-foreground"
                >
                  <option value="mayors_permit">Business / Mayor&apos;s Permit</option>
                  <option value="barangay_clearance">Barangay Clearance</option>
                  <option value="fire_sanitary">Fire Safety (FSIC) / Sanitary</option>
                  <option value="ownership_title">Ownership Title / Tax Dec</option>
                  <option value="other_verification">Other Verification</option>
                </select>
                <label className="inline-flex min-h-8 cursor-pointer items-center rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted" aria-label={"Replace " + file.name}>
                  Replace
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => {
                      const replacement = event.target.files?.[0];
                      event.target.value = "";
                      if (!replacement) return;
                      onReplacePermit(file, index, replacement);
                    }}
                  />
                </label>
                <button type="button" className="min-h-8 shrink-0 rounded px-2.5 text-xs font-semibold text-destructive hover:bg-destructive/10" aria-label={"Remove " + file.name} onClick={() => onRemovePermit(index)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-muted/30 p-3.5 text-sm leading-relaxed transition-colors hover:bg-muted/50 has-[:checked]:border-action has-[:checked]:bg-action/5">
        <input className="mt-1 size-4 shrink-0 accent-action" type="checkbox" name="permitNotRequiredConfirmed" value="yes" checked={permitNotRequiredConfirmed} onChange={(event) => onPermitNotRequiredConfirmedChange(event.target.checked)} />
        <span>This property is an individual residential room, house, or condo exempt from commercial business permits.</span>
      </label>
      <div className="grid gap-1.5 pt-1">
        <label className="grid gap-1 text-xs font-medium text-foreground">
          <span>Unavailable document explanation or exemption details</span>
          <textarea
            className="min-h-20 w-full rounded-xl border border-border bg-background p-3 text-xs font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            name="permitExemptionReason"
            maxLength={1000}
            value={permitExemptionReason}
            onChange={(event) => onPermitExemptionReasonChange(event.target.value)}
            placeholder="Optional: Explain why any specific document is unavailable, pending renewal, or exempt (e.g. Individual homeowner renting one bedroom, commercial permit exempt under local ordinance)."
          />
        </label>
      </div>
    </section>
  );
}
