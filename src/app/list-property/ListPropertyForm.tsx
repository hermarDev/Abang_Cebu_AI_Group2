"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { useFinderTheme } from "@/features/map/useFinderTheme";
import { notify } from "@/components/ui/AppToaster";
import { PLACE_BOUNDS, type PlaceResult } from "@/lib/search/places";
import { createDraftPayload, restoreDraftValues } from "./draft-payload";
import { PermitUploadSection, PropertyPhotosSection } from "./PropertyMediaSections";
import { downloadDraftMedia } from "./download-draft-media";
import { readListingFields, type RoomDraft } from "./read-listing-fields";
import {
  ListingProgress,
  ListingReview as ListingReviewSection,
  renderPropertyAmenities,
  renderPropertyDetails,
  renderPropertyLocation,
} from "./listing-form-sections";
import { BrowserDraftIntentRepository } from "./draft-retry-store";
import { executeDraftSave, type DraftSaveFile, type DraftSaveIntent } from "./draft-save-client";

import {
  STEP_HEADING_IDS,
  amenities,
  getRentOutlierWarning,
  sameFiles,
  steps,
  type ListingReview,
} from "./list-property-helpers";

export { getRentOutlierWarning };

export function ListPropertyForm({ userId, restoreTarget }: { userId: string; restoreTarget?: { draftId: string; revision: string; lockedLocation?: boolean } | null }) {
  const { resolvedTheme } = useFinderTheme();
  let router: ReturnType<typeof useRouter> | null = null;
  // The standalone notification harness renders this form without Next's app router, where useRouter throws.
  // The hook still runs on every render in the same order; only its invariant error is caught.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  try { router = useRouter(); } catch { router = null; }
  const restoreDraftFilesRef = useRef<(id: string | undefined) => Promise<void>>(() => Promise.resolve());
  const formRef = useRef<HTMLFormElement>(null);
  const fileEdits = useRef(0);
  const locationRequest = useRef(0);
  const manuallyEdited = useRef({ address: false, barangay: false, city: false });
  useEffect(() => () => { locationRequest.current++; }, []);
  const preservedDraftValues = useRef<ReturnType<typeof restoreDraftValues>["preserved"]>(undefined);
  const legacyPermit = useRef({ permitNumber: "", permitLgu: "", permitExpiresOn: "" });
  const isLocationLocked = Boolean(restoreTarget?.lockedLocation);
  const [step, setStep] = useState(0);
  const [maxVisitedStep, setMaxVisitedStep] = useState(0);
  const [review, setReview] = useState<ListingReview | null>(null);
  const [location, setLocation] = useState<PlaceResult | null>(null);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Cebu City");
  const [bedrooms, setBedrooms] = useState("");
  const [bathrooms, setBathrooms] = useState("");
  const [floorAreaSqm, setFloorAreaSqm] = useState("");
  const [furnishedStatus, setFurnishedStatus] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [isDraggingPhotos, setIsDraggingPhotos] = useState(false);
  const [permitPhotos, setPermitPhotos] = useState<File[]>([]);
  const [documentCategories, setDocumentCategories] = useState<Record<string, string>>({});
  const [permitExemptionReason, setPermitExemptionReason] = useState("");
  const [isDraggingPermits, setIsDraggingPermits] = useState(false);
  const [permitError, setPermitError] = useState("");
  const permitSelectionBusy = useRef(false);
  const [permitNotRequiredConfirmed, setPermitNotRequiredConfirmed] = useState(false);
  const [confirmedMedia, setConfirmedMedia] = useState<Array<{ operationId: string; sha256: string; kind: "photo" | "permit" }>>([]);
  const pending = false;
  const [saving, setSaving] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [revision, setRevision] = useState(1);
  const [savedSnapshot, setSavedSnapshot] = useState<{ payload: string; photos: File[]; permits: File[] } | null>(null);
  const restoredValuesRef = useRef<ReturnType<typeof restoreDraftValues> | null>(null);
  const submissionOpRef = useRef<string | null>(null);
  const [notice, setNotice] = useState<{ success: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [formEdits, setFormEdits] = useState(0);
  const [propertyType, setPropertyType] = useState("");
  const [rentalType, setRentalType] = useState("");
  const [drafts, setDrafts] = useState<Array<{ id: string; revision: unknown; payload: unknown }> | null>(null);
  const [draftError, setDraftError] = useState("");
  const [priceValue, setPriceValue] = useState("");
  const [unitCount, setUnitCount] = useState("1");
  const [unitsList, setUnitsList] = useState<RoomDraft[]>([]);

  async function loadDrafts() {
    if (!userId) return;
    const response = await fetch("/api/property-drafts", { headers: { "x-expected-user-id": userId } });
    if (!response.ok) return;
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("drafts" in body) || !Array.isArray(body.drafts)) return;
    setDrafts(body.drafts.filter((draft: unknown): draft is { id: string; revision: unknown; payload: unknown } => !!draft && typeof draft === "object" && "id" in draft && typeof draft.id === "string" && "payload" in draft).map((draft) => ({ ...draft, revision: draft.revision })));
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/property-drafts", { headers: { "x-expected-user-id": userId }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load drafts");
        const body: unknown = await response.json();
        if (!body || typeof body !== "object" || !("drafts" in body) || !Array.isArray(body.drafts)) throw new Error("Invalid draft response");
        if (!controller.signal.aborted) setDrafts(body.drafts.filter((draft: unknown): draft is { id: string; revision: unknown; payload: unknown } => !!draft && typeof draft === "object" && "id" in draft && typeof draft.id === "string" && "payload" in draft).map((draft) => ({ ...draft, revision: draft.revision })));
      })
      .catch(() => { if (!controller.signal.aborted) setDraftError("Saved drafts could not be loaded. Refresh to try again."); });
    return () => controller.abort();
  }, [userId]);

  function restoreDraft(target: { id: string; revision: unknown; payload: unknown }) {
    if (dirty || photos.length || permitPhotos.length) {
      setDraftError("Your current form contains unsaved information. Open a fresh form to restore a draft.");
      return;
    }
    if (typeof target.revision !== "number" || !Number.isSafeInteger(target.revision) || target.revision < 1) {
      setDraftError("This draft has an invalid revision and cannot be safely restored.");
      return;
    }
    try {
      const values = restoreDraftValues(target.payload);
      const form = formRef.current;
      if (!form) return;
      legacyPermit.current = { permitNumber: values.permitNumber, permitLgu: values.permitLgu, permitExpiresOn: values.permitExpiresOn };
      for (const name of ["title", "description", "propertyType", "rentalType", "price", "barangay", "city", "bathroomType", "maxOccupants", "tenantPolicy"] as const) {
        const input = form.elements.namedItem(name);
        if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) input.value = (values as unknown as Record<string, string>)[name] ?? (name === "tenantPolicy" ? "any" : "");
      }
      form.querySelectorAll<HTMLInputElement>('input[name="amenities"]').forEach((input) => { input.checked = values.amenities.includes(input.value); });
      setPropertyType((values as unknown as Record<string, string>).propertyType ?? "");
      setRentalType((values as unknown as Record<string, string>).rentalType ?? "");
      setPriceValue(values.price ?? "");
      setAddress(values.address);
      setCity(values.city || "Cebu City");
      setBedrooms(String(values.preserved?.unit?.bedrooms ?? ""));
      setBathrooms(String(values.preserved?.unit?.bathrooms ?? ""));
      setFloorAreaSqm(String(values.preserved?.unit?.floor_area_sqm ?? ""));
      setFurnishedStatus(String(values.preserved?.unit?.furnished_status ?? ""));
      manuallyEdited.current = { address: Boolean(values.address), barangay: Boolean(values.barangay), city: Boolean(values.city) };
      setLocation(values.location);
      if (values.permitApplicability === "not_required" || values.permitNotRequiredConfirmed) setPermitNotRequiredConfirmed(true);
      else setPermitNotRequiredConfirmed(false);
      if (typeof values.preserved?.property?.permit_exemption_reason === "string") {
        setPermitExemptionReason(values.preserved.property.permit_exemption_reason);
      } else {
        setPermitExemptionReason("");
      }
      if (typeof values.preserved?.property?.document_categories === "string") {
        try { setDocumentCategories(JSON.parse(values.preserved.property.document_categories)); } catch { setDocumentCategories({}); }
      } else {
        setDocumentCategories({});
      }
      preservedDraftValues.current = values.preserved;
      restoredValuesRef.current = values;
      if (values.units && values.units.length > 0) {
        setUnitCount(String(values.units.length));
        setUnitsList(values.units);
      }
      setSavedSnapshot(null);
      setDirty(true);
      setDraftError("");
      setRevision(target.revision);
      setDraftId(target.id);
      const draftIdToRestore = target.id;
      queueMicrotask(() => { void restoreDraftFilesRef.current(draftIdToRestore); });
    } catch {
      setDraftError("This draft contains information this form cannot safely restore. It has not been changed.");
    }
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const restoreKey = restoreTarget ? `${restoreTarget.draftId}:${restoreTarget.revision}` : "";
  const restoredRef = useRef("");
  const autosaveKey = `list-property:form:${userId}`;
  const hydratedRef = useRef(false);
  // Re-fill unsaved entries after a refresh; server drafts still win via restoreTarget.
  useEffect(() => {
    if (restoreKey || hydratedRef.current) return;
    hydratedRef.current = true;
    try {
      const raw = sessionStorage.getItem(autosaveKey);
      if (!raw) return;
      const snapshot = restoreDraftValues(JSON.parse(raw));
      const form = formRef.current;
      if (!form) return;
      for (const name of ["title", "description", "propertyType", "rentalType", "price", "barangay", "city", "bathroomType", "maxOccupants", "tenantPolicy"] as const) {
        const input = form.elements.namedItem(name);
        if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) input.value = (snapshot as unknown as Record<string, string>)[name] ?? (name === "tenantPolicy" ? "any" : "");
      }
      form.querySelectorAll<HTMLInputElement>('input[name="amenities"]').forEach((input) => { input.checked = snapshot.amenities.includes(input.value); });
      if (snapshot.permitNotRequiredConfirmed) {
        const confirm = form.querySelector<HTMLInputElement>('input[name="permitNotRequiredConfirmed"]');
        if (confirm) confirm.checked = true;
      }
      queueMicrotask(() => {
        setPropertyType(snapshot.propertyType);
        setRentalType(snapshot.rentalType);
        setPriceValue(snapshot.price ?? "");
        setAddress(snapshot.address);
        setLocation(snapshot.location);
        setPermitNotRequiredConfirmed(snapshot.permitNotRequiredConfirmed);
        if (snapshot.units && snapshot.units.length > 0) {
          setUnitCount(String(snapshot.units.length));
          setUnitsList(snapshot.units);
        }
        setDirty(true);
      });
    } catch { sessionStorage.removeItem(autosaveKey); }
  }, [restoreKey, autosaveKey]);
  function currentValues() {
    const form = formRef.current;
    if (!form) throw new Error("form unavailable");
    return readListingFields(form, {
      permitPhotos, permitNotRequiredConfirmed, preservedDraftValues: preservedDraftValues.current,
      permitExemptionReason, documentCategories, rentalType, propertyType,
      unitCount, unitsList, priceValue, address, legacyPermit: legacyPermit.current, location,
    });
  }

  useEffect(() => {
    if (!dirty || restoreKey) return;
    const timer = window.setTimeout(() => {
      try { sessionStorage.setItem(autosaveKey, JSON.stringify(createDraftPayload(currentValues()))); } catch { /* storage full/blocked: refresh just starts empty */ }
    }, 300);
    return () => window.clearTimeout(timer);
    // currentValues reads the live form; autosaveKey/restoreKey guard the effect's scope
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, formEdits, step, photos.length, permitPhotos.length, permitNotRequiredConfirmed, address, location, restoreKey, autosaveKey]);
  useEffect(() => {
    if (!restoreKey || restoredRef.current === restoreKey || !drafts) return;
    const [id, revisionText] = restoreKey.split(":");
    const revisionNumber = Number(revisionText);
    const target = drafts.find((draft) => draft.id === id && draft.revision === revisionNumber);
    if (!target) {
      queueMicrotask(() => setDraftError("The requested draft revision is unavailable. Refresh the dashboard before trying again."));
      return;
    }
    restoredRef.current = restoreKey;
    queueMicrotask(() => {
      const values = (() => { try { return restoreDraftValues(target.payload); } catch { return null; } })();
      if (!values) { setDraftError("This draft contains information this form cannot safely restore. It has not been changed."); return; }
      restoreDraft(target);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreKey, drafts]);

  function clearAutomaticLocation() {
    if (!manuallyEdited.current.address) setAddress("");
    for (const field of ["barangay", "city"] as const) {
      const input = formRef.current?.elements.namedItem(field);
      if (!manuallyEdited.current[field] && input instanceof HTMLInputElement) input.value = "";
    }
  }

  async function choosePin(coordinates: [number, number], place?: PlaceResult) {
    const [longitude, latitude] = coordinates;
    const request = ++locationRequest.current;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || longitude < PLACE_BOUNDS.west || longitude > PLACE_BOUNDS.east || latitude < PLACE_BOUNDS.south || latitude > PLACE_BOUNDS.north) {
      setNotice({ success: false, text: "Choose a location within Cebu." });
      // Restore the previous marker after an invalid drag.
      setLocation((current) => current ? { ...current, coordinates: [...current.coordinates] } : null);
      return;
    }
    setDirty(true);
    clearAutomaticLocation();
    setLocation(place ?? { id: `pin-${longitude}-${latitude}`, name: "Dropped pin", detail: "", coordinates });
    setNotice(null);
    try {
      const response = await fetch(`/api/places/reverse?lat=${latitude}&lon=${longitude}`);
      if (!response.ok) throw new Error("lookup failed");
      const body: unknown = await response.json();
      if (request !== locationRequest.current) return;
      if (!body || typeof body !== "object" || !("place" in body) || !body.place || typeof body.place !== "object") throw new Error("no address");
      const result = body.place as Record<string, unknown>;
      if (!manuallyEdited.current.address && typeof result.address === "string" && result.address) setAddress(result.address.slice(0, 1000));
      for (const field of ["barangay", "city"] as const) {
        const input = formRef.current?.elements.namedItem(field);
        if (!manuallyEdited.current[field] && input instanceof HTMLInputElement && typeof result[field] === "string" && result[field]) input.value = result[field].slice(0, 200);
      }
    } catch {
      if (request === locationRequest.current) setNotice({ success: false, text: "Address lookup is unavailable. The pin was kept; enter the address manually." });
    }
  }

  function addPhotos(next: File[]) {
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    const hasInvalidType = next.some((file) => file.type && !allowedTypes.has(file.type));
    const hasInvalidSize = next.some((file) => file.size === 0 || file.size > 10 * 1024 * 1024);
    const all = [...photos, ...next];
    if (!next.length || all.length > 6 || hasInvalidType || hasInvalidSize) {
      setNotice({ success: false, text: "Choose up to 6 photos, each no larger than 10 MB. Your previous selection was kept." });
      return;
    }
    fileEdits.current++;
    setPhotos(all);
    setDirty(true);
    setNotice(null);
  }

  function removePhoto(index: number) {
    fileEdits.current++;
    setDirty(true);
    setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index));
  }

  function changeDocumentCategory(fileName: string, category: string) {
    setDocumentCategories((previous) => ({ ...previous, [fileName]: category }));
    setDirty(true);
  }

  function replacePermitPhoto(file: File, index: number, replacement: File) {
    if (replacement.size === 0 || replacement.size > 10 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(replacement.type)) {
      setPermitError("Replacement file must be a JPG, PNG, WebP or PDF up to 10 MB.");
      return;
    }
    fileEdits.current++;
    setPermitPhotos((previous) => {
      const copy = [...previous];
      copy[index] = replacement;
      return copy;
    });
    if (documentCategories[file.name]) {
      setDocumentCategories((previous) => {
        const next = { ...previous, [replacement.name]: previous[file.name] };
        delete next[file.name];
        return next;
      });
    }
    setDirty(true);
    setPermitError("");
  }

  function removePermitPhoto(index: number) {
    fileEdits.current++;
    setDirty(true);
    setPermitError("");
    setPermitPhotos((files) => files.filter((_, photoIndex) => photoIndex !== index));
  }

  function changePermitNotRequiredConfirmed(confirmed: boolean) {
    if (preservedDraftValues.current) preservedDraftValues.current.emptyPermitConfirmation = false;
    setPermitNotRequiredConfirmed(confirmed);
    setNotice(null);
  }

  function changePermitExemptionReason(reason: string) {
    setPermitExemptionReason(reason);
    setDirty(true);
  }

  async function selectPermitPhotos(next: File[]) {
    if (!next.length) return;
    fileEdits.current++;
    if (permitSelectionBusy.current) { setPermitError("Please wait for the current file check."); return; }
    const initialEdits = fileEdits.current;
    const all = [...permitPhotos, ...next];
    if (all.length > 5 || next.some((file) => file.size === 0 || file.size > 10 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setPermitError("Choose up to 5 different JPG, PNG, WebP or PDF files, each no larger than 10 MB. Your previous selection was kept.");
      return;
    }
    permitSelectionBusy.current = true;
    try {
      // Content hash, not filename: same-named documents are allowed, identical files are not.
      const digests = await Promise.all(all.map(async (file) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())), (byte) => byte.toString(16).padStart(2, "0")).join("")));
      if (fileEdits.current !== initialEdits) { setPermitError("Files changed while checking. Your current selection was kept; choose the files again."); return; }
      if (new Set(digests).size !== digests.length) { setPermitError("Choose different permit files. Your previous selection was kept."); return; }
      setPermitPhotos(all);
      setDirty(true);
      setPermitError("");
      setNotice(null);
    } catch { setPermitError("Files could not be checked. Your previous selection was kept."); }
    finally { permitSelectionBusy.current = false; }
  }

  function validateStep(index: number) {
    const panel = formRef.current?.querySelector<HTMLElement>(`[data-step-panel="${index}"]`);
    const invalid = panel?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input:invalid:not(:disabled), textarea:invalid:not(:disabled), select:invalid:not(:disabled)",
    );
    if (invalid) {
      invalid.reportValidity();
      return false;
    }
    if (index === 3 && permitSelectionBusy.current) {
      setNotice({ success: false, text: "Please wait while permit files are checked." });
      return false;
    }
    if (index === 3 && permitPhotos.length === 0 && !permitNotRequiredConfirmed) {
      setNotice({ success: false, text: "Upload at least one permit/clearance document, or confirm the residential exemption declaration below." });
      return false;
    }
    if (index === 1 && !location) {
      setNotice({ success: false, text: "Search for and select the property location on the map." });
      return false;
    }
    setNotice(null);
    return true;
  }

  function populateReview() {
    if (!formRef.current) return;
    const form = formRef.current;
    const value = (name: string) => form.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="${name}"]`)?.value ?? "";
    const selectedAmenities = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="amenities"]:checked'))
      .map((input) => amenities.find(([amenityValue]) => amenityValue === input.value)?.[1] ?? input.value);
    const rType = value("rentalType") || rentalType;
    setReview({
      title: value("title"),
      description: value("description"),
      propertyType: value("propertyType"),
      rentalType: rType,
      barangay: value("barangay"),
      price: value("price"),
      city: value("city"),
      amenities: selectedAmenities,
      tenantPolicy: value("tenantPolicy") || "any",
      bathrooms: value("bathrooms") || bathrooms,
      bathroomType: rType === "entire_place" ? "private" : value("bathroomType"),
    });
  }

  function focusStepHeading(targetStep: number) {
    const applyFocus = () => {
      const heading = typeof document !== "undefined" ? document.getElementById(STEP_HEADING_IDS[targetStep]) : null;
      heading?.focus({ preventScroll: true });
      if (typeof heading?.scrollIntoView === "function") {
        heading.scrollIntoView({ block: "start" });
      } else {
        formRef.current?.scrollIntoView({ block: "start" });
      }
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(applyFocus);
    } else {
      applyFocus();
    }
  }

  function continueToNextStep() {
    if (!validateStep(step)) return;
    const nextStep = Math.min(step + 1, steps.length - 1);
    if (nextStep === steps.length - 1) populateReview();
    setMaxVisitedStep((curr) => Math.max(curr, nextStep));
    setStep(nextStep);
    focusStepHeading(nextStep);
  }

  function jumpToStep(targetIndex: number) {
    if (targetIndex === step) return;
    if (targetIndex < step) {
      setNotice(null);
      setStep(targetIndex);
      focusStepHeading(targetIndex);
      return;
    }
    if (targetIndex <= maxVisitedStep + 1 && validateStep(step)) {
      if (targetIndex === steps.length - 1) populateReview();
      setMaxVisitedStep((curr) => Math.max(curr, targetIndex));
      setStep(targetIndex);
      focusStepHeading(targetIndex);
    }
  }

  async function restoreDraftFiles(id: string | undefined) {
    if (!id) return;
    const initialFileEdits = fileEdits.current;
    try {
      const { files, permits, restoredMeta } = await downloadDraftMedia(id, userId);
      if (fileEdits.current !== initialFileEdits) {
        setDraftError("Saved files were not restored because your file selection changed. Your current files were kept.");
        return;
      }
      setPhotos(files);
      setPermitPhotos(permits);
      setConfirmedMedia(restoredMeta);
      setDraftId(id);
      // Set savedSnapshot so submitListing can verify the draft state matches
      if (restoredValuesRef.current) {
        setSavedSnapshot({
          payload: JSON.stringify(createDraftPayload(restoredValuesRef.current)),
          photos: files,
          permits: permits
        });
      }
    } catch { setDraftError("Saved files could not be restored. Refresh to try again."); }
  }
  useEffect(() => { restoreDraftFilesRef.current = restoreDraftFiles; });

  // Persists the current entries and files; surfaces failures itself and returns null.
  async function persistDraft(): Promise<{ draftId: string; revision: number; message: string; recovered: boolean } | null> {
    setSavedSnapshot(null);
    try {
      const repository = new BrowserDraftIntentRepository();
      const existing = await repository.listPending(userId);
      if (existing.length > 1) {
        const message = "Multiple unfinished saves were found. Your current entries have not been sent.";
        setDraftError(message);
        notify("error", "property-draft-save", message);
        return null;
      }
      if (existing.length === 1) {
        try {
          const saved = await executeDraftSave(existing[0], repository);
          setDraftId(saved.draftId);
          setRevision(saved.revision);
          return { ...saved, message: "The earlier save was recovered. Your current entries were kept.", recovered: true };
        } catch {
          // If the pending save failed permanently (e.g. 400/409/claim conflict), discard it so it does not block future saves
          await repository.deletePending(existing[0].ownerId, existing[0].id, existing[0].storageVersion ?? 0).catch(() => {});
        }
      }
      const values = currentValues();
      const photoFilesWithOp = await Promise.all(photos.map(async (file): Promise<DraftSaveFile> => {
        const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
        const sha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const existingFile = confirmedMedia.find((m) => m.kind === "photo" && m.sha256 === sha);
        return { kind: "photo", operationId: existingFile ? existingFile.operationId : crypto.randomUUID(), file };
      }));
      const permitFilesWithOp = await Promise.all(permitPhotos.map(async (file): Promise<DraftSaveFile> => {
        const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
        const sha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const existingFile = confirmedMedia.find((m) => m.kind === "permit" && m.sha256 === sha);
        return { kind: "permit", operationId: existingFile ? existingFile.operationId : crypto.randomUUID(), file };
      }));
      const files: DraftSaveFile[] = [...photoFilesWithOp, ...permitFilesWithOp];
      const intent: DraftSaveIntent = {
        id: crypto.randomUUID(), ownerId: userId, operationId: crypto.randomUUID(),
        payload: createDraftPayload(values), values, files, createdAt: Date.now(),
        ...(draftId ? { draftId, revision } : {}),
      };
      const saved = await executeDraftSave(intent, repository);
      setDraftId(saved.draftId);
      setRevision(saved.revision);
      const nextConfirmed = await Promise.all(files.map(async (f) => {
        const digest = await crypto.subtle.digest("SHA-256", await f.file.arrayBuffer());
        const sha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        return { operationId: f.operationId, sha256: sha, kind: f.kind };
      }));
      setConfirmedMedia(nextConfirmed);
      setSavedSnapshot({ payload: JSON.stringify(intent.payload), photos, permits: permitPhotos });
      // Refresh drafts list to get latest revision
      try {
        await loadDrafts();
      } catch {
        // list refresh is best-effort; the save succeeded
      }
      return { ...saved, message: files.length ? "Draft and files saved." : "Draft saved.", recovered: false };
    } catch (error) {
      console.error("[list-property] draft save failed:", error);
      const isNetworkTypeError = error instanceof TypeError && /fetch|network|load failed/i.test(error.message);
      const message = error instanceof Error && !isNetworkTypeError && error.message
        ? error.message
        : "The save outcome could not be confirmed. Your entries were kept.";
      setNotice({ success: false, text: message });
      notify("error", "property-draft-save", message);
      return null;
    }
  }

  async function saveDraft() {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await persistDraft();
      if (!saved) return;
      setNotice({ success: true, text: saved.message });
      notify("success", "property-draft-save", saved.message);
    } finally { setSaving(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== steps.length - 1) { continueToNextStep(); return; }
    void submitListing();
  }

  async function submitListing() {
    if (saving) return;
    for (const index of [0, 1, 2, 3]) { if (!validateStep(index)) { setStep(index); return; } }
    setSaving(true);
    setDraftError("");
    let keepSaving = false;
    try {
      let activeDraftId = draftId;
      let activeRevision = revision;
      const currentPayload = JSON.stringify(createDraftPayload(currentValues()));
      const needsSave = !activeDraftId || !savedSnapshot || savedSnapshot.payload !== currentPayload || !sameFiles(savedSnapshot.photos, photos) || !sameFiles(savedSnapshot.permits, permitPhotos);
      if (needsSave) {
        // A new revision is about to be saved, so the previous submission attempt no longer applies.
        submissionOpRef.current = null;
        const saved = await persistDraft();
        if (!saved) return;
        if (saved.recovered) {
          setNotice({ success: true, text: saved.message });
          notify("success", "property-draft-save", saved.message);
          return;
        }
        activeDraftId = saved.draftId;
        activeRevision = saved.revision;
      }
      if (!activeDraftId) return;
      const storageKey = `abangcebu-submit-op:${userId}:${activeDraftId}:${activeRevision}`;
      if (!submissionOpRef.current) {
        try {
          const stored = sessionStorage.getItem(storageKey);
          if (stored && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(stored)) {
            submissionOpRef.current = stored;
          }
        } catch { /* ignore storage errors */ }
      }
      submissionOpRef.current ??= crypto.randomUUID();
      try { sessionStorage.setItem(storageKey, submissionOpRef.current); } catch { /* ignore storage errors */ }
      try {
        const res = await fetch("/api/landlord/properties", { method: "POST", headers: { "content-type": "application/json", "x-expected-user-id": userId }, body: JSON.stringify({ operationId: submissionOpRef.current, draftId: activeDraftId, expectedRevision: activeRevision }) });
        const data: { propertyId?: string; status?: string; error?: string; code?: string } | null = await res.json().catch(() => null);
        if (res.status === 409 && data?.code === "already_submitted") {
          // The server already holds this submission, so treat the retry as success instead of an error.
          submissionOpRef.current = null;
          try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
          setDraftError("");
          setDirty(false);
          notify("success", "property-submission", "Submission already received");
          keepSaving = true;
          if (typeof router?.refresh === "function") router.refresh();
          if (router && typeof router.push === "function") router.push("/landlord/properties");
          else if (typeof window !== "undefined") window.history.pushState(null, "", "/landlord/properties");
          return;
        }
        if (!res.ok || !data?.propertyId) {
          if (res.status === 400 || res.status === 409) {
            submissionOpRef.current = null;
            try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
          }
          const errMsg = !res.ok && res.status < 500 ? (data?.error || "Submission failed. Please try again.") : "Submission could not be confirmed. Your draft was kept; retry when ready.";
          setDraftError(errMsg);
          notify("error", "property-submission", errMsg);
          return;
        }
        submissionOpRef.current = null;
        try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
        const statusText = `Listing submitted for review. Status: ${data.status ?? "pending"}.`;
        setNotice({ success: true, text: statusText });
        notify("success", "property-submission", statusText);
        setDirty(false);
        try { sessionStorage.removeItem(autosaveKey); } catch { /* storage blocked: nothing to clear */ }
        const targetUrl = restoreTarget ? "/landlord/properties" : `/landlord/map?selected=${encodeURIComponent(data.propertyId)}`;
        // Stay in the saving state until the destination route mounts; the form unmounts on navigation.
        keepSaving = true;
        if (typeof router?.refresh === "function") router.refresh();
        if (router && typeof router.push === "function") router.push(targetUrl);
        else if (typeof window !== "undefined") window.history.pushState(null, "", targetUrl);
      } catch {
        const errMsg = "Submission could not be confirmed. Your draft was kept; retry when ready.";
        setDraftError(errMsg);
        notify("error", "property-submission", errMsg);
      }
    } finally { if (!keepSaving) setSaving(false); }
  }

  const section = "grid gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-6";
  const input = "min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  return <form ref={formRef} noValidate onSubmit={submit} onChange={(event) => { if (event.target instanceof HTMLInputElement && event.target.type === "file" && event.target.name !== "permitPhotos") fileEdits.current++; setDirty(true); setFormEdits((count) => count + 1); }} className="grid scroll-mt-20 gap-4">
    {draftError && <p role="alert" className="m-0 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">{draftError}</p>}
    {drafts && drafts.length > 0 && <section aria-label="Saved drafts" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-2.5">
      <div className="flex items-center gap-2"><FileText size={16} className="shrink-0 text-action" aria-hidden="true" /><h2 className="m-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Saved drafts</h2></div>
      <div className="flex flex-wrap gap-2">{drafts.map((draft) => {
        let title = "Untitled draft";
        try { title = restoreDraftValues(draft.payload).title || title; } catch { /* Keep unsupported drafts visible. */ }
        return <button type="button" className="min-h-9 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" key={draft.id} onClick={() => restoreDraft(draft)}>Restore {title}</button>;
      })}</div>
    </section>}
    {notice && <p role={notice.success ? "status" : "alert"} className={notice.success ? "m-0 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-foreground" : "m-0 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground"}>{notice.text}</p>}

    <ListingProgress step={step} maxVisitedStep={maxVisitedStep} jumpToStep={jumpToStep} />

    <div className="grid gap-4" data-step-panel="0" hidden={step !== 0} style={step === 0 ? undefined : { display: "none" }}>
      {renderPropertyDetails({
        section, input, formRef, propertyType, setPropertyType,
        unitCount, setUnitCount, setDirty, unitsList, priceValue, setPriceValue,
        rentalType, setRentalType, bedrooms, setBedrooms, bathrooms, setBathrooms,
        floorAreaSqm, setFloorAreaSqm, furnishedStatus, setFurnishedStatus,
      })}
    </div>

    <div className="grid gap-4" data-step-panel="1" hidden={step !== 1} style={step === 1 ? undefined : { display: "none" }}>
      {renderPropertyLocation({
        section, input, step, isLocationLocked, location, resolvedTheme, choosePin,
        address, setAddress, manuallyEdited,
        clearPin: () => { locationRequest.current++; clearAutomaticLocation(); setLocation(null); setDirty(true); },
      })}
    </div>

    <div className="grid gap-4" data-step-panel="2" hidden={step !== 2} style={step === 2 ? undefined : { display: "none" }}>
      {renderPropertyAmenities({ section, input, rentalType })}
      <PropertyPhotosSection
        sectionClassName={section}
        photos={photos}
        isDraggingPhotos={isDraggingPhotos}
        onIsDraggingPhotosChange={setIsDraggingPhotos}
        onAddPhotos={addPhotos}
        onRemovePhoto={removePhoto}
      />
    </div>

    <div className="grid gap-4" data-step-panel="3" hidden={step !== 3} style={step === 3 ? undefined : { display: "none" }}>
      <PermitUploadSection
        sectionClassName={section}
        city={city}
        permitPhotos={permitPhotos}
        isDraggingPermits={isDraggingPermits}
        onIsDraggingPermitsChange={setIsDraggingPermits}
        permitError={permitError}
        onSelectPermitPhotos={selectPermitPhotos}
        documentCategories={documentCategories}
        onDocumentCategoryChange={changeDocumentCategory}
        savedPermits={savedSnapshot?.permits ?? null}
        saving={saving}
        onReplacePermit={replacePermitPhoto}
        onRemovePermit={removePermitPhoto}
        permitNotRequiredConfirmed={permitNotRequiredConfirmed}
        onPermitNotRequiredConfirmedChange={changePermitNotRequiredConfirmed}
        permitExemptionReason={permitExemptionReason}
        onPermitExemptionReasonChange={changePermitExemptionReason}
      />
    </div>

    <div className="grid gap-4" data-step-panel="4" hidden={step !== 4} style={step === 4 ? undefined : { display: "none" }}>
      <ListingReviewSection
        section={section}
        review={review}
        rentalType={rentalType}
        permitPhotos={permitPhotos}
        photos={photos}
        address={address}
        isLocationLocked={isLocationLocked}
        jumpToStep={jumpToStep}
      />
    </div>

    <div className="lg:sticky lg:bottom-0 z-20 -mx-1 flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <p className="m-0 hidden text-sm text-muted-foreground sm:block sm:text-left">{step === steps.length - 1 ? "Review & submit" : `${steps.length - step - 1} step${steps.length - step - 1 === 1 ? "" : "s"} remaining`}{saving ? " · Saving…" : dirty ? " · Unsaved changes" : ""}</p>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        {step > 0 && <button className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50" type="button" onClick={() => { const prevStep = Math.max(0, step - 1); setNotice(null); setStep(prevStep); focusStepHeading(prevStep); }} disabled={step === 0 || pending}><ChevronLeft size={17} aria-hidden="true" /> Back</button>}
        <button className={clsx("inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50", step === 0 && "col-span-2 sm:col-span-1")} type="button" onClick={() => { void saveDraft(); }} disabled={saving}>{saving ? "Saving…" : "Save draft"}</button>
        {step < steps.length - 1
          ? <button className="col-span-2 inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-lg bg-action px-4 text-sm font-semibold text-action-foreground hover:bg-action-hover disabled:opacity-60 sm:col-span-1 sm:w-auto" type="button" onClick={continueToNextStep} disabled={pending}>Continue <ChevronRight size={17} aria-hidden="true" /></button>
          : <button className="col-span-2 min-h-11 w-full rounded-lg bg-action px-4 text-sm font-semibold text-action-foreground hover:bg-action-hover disabled:opacity-60 sm:col-span-1 sm:w-auto" type="button" onClick={() => { void submitListing(); }} disabled={saving}>Submit listing for review</button>}
      </div>
    </div>
  </form>;
}
