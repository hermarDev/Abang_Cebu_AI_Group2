import clsx from "clsx";
import { Check, MapPin } from "lucide-react";
import type { RefObject } from "react";
import MapSearch from "@/components/map/MapSearch";
import MapCanvasLoader from "@/components/map/MapCanvasLoader";
import type { useFinderTheme } from "@/features/map/useFinderTheme";
import type { PlaceResult } from "@/lib/search/places";
import type { RoomDraft } from "./read-listing-fields";
import {
  PermitThumbnail,
  allUnitTypes,
  amenities,
  getRentOutlierWarning,
  propertyTypes,
  steps,
  unitTypeLabels,
  unitTypesByPropertyType,
  type ListingReview,
} from "./list-property-helpers";

// These render helpers return the section markup directly inside the mounted form.
export function renderPropertyDetails({
  section, input, formRef, propertyType, setPropertyType,
  unitCount, setUnitCount, setDirty, unitsList, priceValue, setPriceValue,
  rentalType, setRentalType, bedrooms, setBedrooms, bathrooms, setBathrooms,
  floorAreaSqm, setFloorAreaSqm, furnishedStatus, setFurnishedStatus,
}: {
  section: string;
  input: string;
  formRef: RefObject<HTMLFormElement | null>;
  propertyType: string;
  setPropertyType: (value: string) => void;
  unitCount: string;
  setUnitCount: (value: string) => void;
  setDirty: (value: boolean) => void;
  unitsList: RoomDraft[];
  priceValue: string;
  setPriceValue: (value: string) => void;
  rentalType: string;
  setRentalType: (value: string) => void;
  bedrooms: string;
  setBedrooms: (value: string) => void;
  bathrooms: string;
  setBathrooms: (value: string) => void;
  floorAreaSqm: string;
  setFloorAreaSqm: (value: string) => void;
  furnishedStatus: string;
  setFurnishedStatus: (value: string) => void;
}) {
  const rentOutlierWarning = getRentOutlierWarning(rentalType || "entire_place", priceValue);
  return (
    <section className={section} aria-labelledby="property-details-heading">
      <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-action"><MapPin size={19} aria-hidden="true" /></span><div><h2 id="property-details-heading" tabIndex={-1} className="m-0 rounded-sm text-lg font-semibold focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Property details</h2><p className="mb-0 mt-1 text-sm text-muted-foreground">Tell renters what makes your place a good fit.</p></div></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium"><span>Property name</span><input className={input} name="title" required maxLength={200} placeholder="e.g. Mabolo Studio near IT Park" /></label>
        <label className="grid gap-1.5 text-sm font-medium"><span>Property type</span><select className={input} name="propertyType" value={propertyType} required onChange={(event) => { const next = event.target.value; setPropertyType(next); const allowed = unitTypesByPropertyType[next] ?? allUnitTypes; const rental = formRef.current?.elements.namedItem("rentalType") as HTMLSelectElement | null; if (rental && allowed && !allowed.includes(rental.value)) rental.value = allowed[0]; }}><option value="" disabled>Select a property type</option>{propertyTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <label className="grid gap-1.5 text-sm font-medium"><span>Description</span><span className="text-xs font-normal text-muted-foreground">Minimum 20 characters describing layout, inclusions, and house rules.</span><textarea className="min-h-28 w-full rounded-lg border border-border bg-background p-3 text-sm font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" name="description" required minLength={20} maxLength={4000} placeholder="Describe the space, included features, and helpful renter details." /></label>
      {propertyType === "boarding_house" && (
        <fieldset className="grid gap-4 rounded-xl border border-border bg-muted/20 p-4">
          <legend className="px-1 text-sm font-semibold">Boarding house units / rooms</legend>
          <label className="grid gap-1.5 text-sm font-medium">
            <span>Number of rooms</span>
            <input
              className={input}
              name="unitCount"
              type="number"
              min="1"
              max="50"
              value={unitCount}
              onChange={(e) => {
                const val = e.target.value;
                setUnitCount(val);
                setDirty(true);
              }}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: Math.min(50, Math.max(1, Number(unitCount) || 1)) }, (_, idx) => {
              const num = idx + 1;
              const existing = unitsList[idx];
              return (
                <div key={num} className="rounded-lg border border-border bg-card p-3 text-xs">
                  <p className="font-semibold text-foreground">Room {num}</p>
                  <div className="mt-2 grid gap-2">
                    <label className="grid gap-1">
                      <span>Label / room #</span>
                      <input className={input} name={`unit_${num}_number`} defaultValue={existing?.unitNumber ?? `Room ${num}`} />
                    </label>
                    <label className="grid gap-1">
                      <span>Monthly rent (₱)</span>
                      <input className={input} name={`unit_${num}_price`} type="number" defaultValue={existing?.monthlyRent ?? priceValue} placeholder={priceValue || "e.g. 4500"} />
                    </label>
                    <label className="grid gap-1">
                      <span>Max occupants</span>
                      <input className={input} name={`unit_${num}_maxOccupants`} type="number" defaultValue={existing?.maxOccupants ?? "1"} min="1" max="10" />
                    </label>
                    <label className="grid gap-1">
                      <span>Room type</span>
                      <select className={input} name={`unit_${num}_rentalType`} defaultValue={existing?.rentalType ?? "private_room"}>
                        <option value="private_room">Private room</option>
                        <option value="bedspace">Bedspace</option>
                        <option value="shared_room">Shared room</option>
                      </select>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </fieldset>
      )}
      <fieldset className="grid gap-4 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">First rental unit</legend>
        <p className="m-0 text-sm text-muted-foreground sm:col-span-2">Add the type and monthly rent for the first unit at this property.</p>
        <label className="grid gap-1.5 text-sm font-medium"><span>Unit type</span><select className={input} name="rentalType" value={rentalType} onChange={(e) => setRentalType(e.target.value)} required>{(unitTypesByPropertyType[propertyType] ?? allUnitTypes).map((value) => <option key={value} value={value}>{unitTypeLabels[value]}</option>)}<option value="" disabled>Select a unit type</option></select></label>
        <label className="grid gap-1.5 text-sm font-medium"><span>Monthly rent (PHP)</span><div className="relative flex items-center"><span className="pointer-events-none absolute left-3 text-sm font-semibold text-muted-foreground" aria-hidden="true">₱</span><input className={clsx(input, "pl-7")} name="price" type="number" min="1" max="10000000" step="1" required placeholder="e.g. 12000" onChange={(e) => setPriceValue(e.target.value)} /></div></label>
        {rentOutlierWarning && <p role="status" className="m-0 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 sm:col-span-2">{rentOutlierWarning}</p>}
        <label className="grid gap-1.5 text-sm font-medium sm:col-span-2"><span>Tenant preference</span><select className={input} name="tenantPolicy" defaultValue="any"><option value="any">All / Anyone welcome</option><option value="female_only">Female only / Ladies only</option><option value="male_only">Male only</option><option value="mixed">Mixed / Co-ed</option></select></label>
        {rentalType === "entire_place" && (
          <div className="grid gap-4 border-t border-border/60 pt-2 sm:col-span-2 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              <span>Bedrooms</span>
              <select className={input} name="bedrooms" value={bedrooms} onChange={(e) => setBedrooms(e.target.value)}>
                <option value="">Select bedrooms</option>
                <option value="0">Studio / 0 BR</option>
                <option value="1">1 bedroom</option>
                <option value="2">2 bedrooms</option>
                <option value="3">3 bedrooms</option>
                <option value="4">4+ bedrooms</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              <span>Bathrooms</span>
              <select className={input} name="bathrooms" value={bathrooms} onChange={(e) => setBathrooms(e.target.value)}>
                <option value="">Select bathrooms</option>
                <option value="1">1 bathroom</option>
                <option value="2">2 bathrooms</option>
                <option value="3">3+ bathrooms</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              <span>Floor area (sqm)</span>
              <input className={input} name="floorAreaSqm" type="number" min="1" max="9999" placeholder="e.g. 45" value={floorAreaSqm} onChange={(e) => setFloorAreaSqm(e.target.value)} />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              <span>Furnishing</span>
              <select className={input} name="furnishedStatus" value={furnishedStatus} onChange={(e) => setFurnishedStatus(e.target.value)}>
                <option value="">Select furnishing</option>
                <option value="unfurnished">Unfurnished</option>
                <option value="semi_furnished">Semi-furnished</option>
                <option value="furnished">Fully furnished</option>
              </select>
            </label>
          </div>
        )}
      </fieldset>
    </section>
  );
}

export function renderPropertyLocation({
  section, input, step, isLocationLocked, location, resolvedTheme, choosePin,
  clearPin, address, setAddress, manuallyEdited,
}: {
  section: string;
  input: string;
  step: number;
  isLocationLocked: boolean;
  location: PlaceResult | null;
  resolvedTheme: ReturnType<typeof useFinderTheme>["resolvedTheme"];
  choosePin: (coordinates: [number, number], place?: PlaceResult) => Promise<void>;
  clearPin: () => void;
  address: string;
  setAddress: (value: string) => void;
  manuallyEdited: RefObject<{ address: boolean; barangay: boolean; city: boolean }>;
}) {
  return (
    <section className={section} aria-labelledby="property-location-heading">
      <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-action"><MapPin size={19} aria-hidden="true" /></span><div><h2 id="property-location-heading" tabIndex={-1} className="m-0 rounded-sm text-lg font-semibold focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Address and map location</h2><p className="mb-0 mt-1 text-sm text-muted-foreground">Select the property location, then confirm its full address.</p></div></div>
      {isLocationLocked && (
        <div role="note" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
          <strong className="font-semibold">Approved location locked:</strong> This listing is already published. Street address, barangay, city, and map pin are locked and can only be corrected by an Administrator.
        </div>
      )}
      <div className="grid gap-1.5 text-sm font-medium"><span>Find the location</span><MapSearch embedded className="!relative !top-auto !left-auto !z-[4] !w-full" disabled={isLocationLocked} onSelect={(place) => { if (!isLocationLocked) void choosePin(place.coordinates, place); }} /></div>
      {step === 1 && <div className="relative h-80 overflow-hidden rounded-xl"><MapCanvasLoader locationPicker selectedPlace={location} resolvedTheme={resolvedTheme} enablePinDrop={!isLocationLocked} pinCoordinates={location?.coordinates} onPinChange={(coordinates) => { if (!isLocationLocked) void choosePin(coordinates); }} /></div>}
      {location && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5"><p className="m-0 flex items-center gap-1.5 text-sm font-medium text-emerald-800 dark:text-emerald-300"><Check size={16} aria-hidden="true" /> Selected: {[location.name, location.detail].filter(Boolean).join(", ")}</p>{!isLocationLocked && <button type="button" className="min-h-9 rounded-lg px-2.5 text-xs font-semibold text-emerald-800 underline hover:bg-emerald-500/20 dark:text-emerald-300" onClick={clearPin}>Clear pin</button>}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm font-medium sm:col-span-2"><span>Complete property address</span><input className={clsx(input, isLocationLocked && "cursor-not-allowed bg-muted/50 text-muted-foreground")} name="address" autoComplete="street-address" value={address} readOnly={isLocationLocked} onChange={(event) => { if (!isLocationLocked) { manuallyEdited.current.address = true; setAddress(event.target.value); } }} required maxLength={1000} placeholder="House/building, street, barangay" /></label>
      <label className="grid gap-1.5 text-sm font-medium"><span>Barangay</span><input className={clsx(input, isLocationLocked && "cursor-not-allowed bg-muted/50 text-muted-foreground")} name="barangay" autoComplete="address-level3" readOnly={isLocationLocked} onChange={() => { if (!isLocationLocked) manuallyEdited.current.barangay = true; }} required maxLength={200} placeholder="Enter barangay" /></label>
      <label className="grid gap-1.5 text-sm font-medium"><span>City or municipality</span><input className={clsx(input, isLocationLocked && "cursor-not-allowed bg-muted/50 text-muted-foreground")} name="city" autoComplete="address-level2" readOnly={isLocationLocked} onChange={() => { if (!isLocationLocked) manuallyEdited.current.city = true; }} required maxLength={200} defaultValue="Cebu City" /></label>
      </div>
    </section>
  );
}

export function renderPropertyAmenities({ section, input, rentalType }: {
  section: string;
  input: string;
  rentalType: string;
}) {
  return (
    <section className={section} aria-labelledby="property-amenities-heading">
      <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-action"><Check size={19} aria-hidden="true" /></span><div><h2 id="property-amenities-heading" tabIndex={-1} className="m-0 rounded-sm text-lg font-semibold focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Amenities and details</h2><p className="mb-0 mt-1 text-sm text-muted-foreground">Select the amenities available to renters.</p></div></div>
      <fieldset className="grid gap-2 border-0 p-0 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium">Amenities</legend>{amenities.map(([value, label]) => <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background px-3 text-sm transition-colors hover:bg-muted/40 has-[:checked]:border-action has-[:checked]:bg-action/5 has-[:checked]:font-medium" key={value}><input className="size-4 accent-action" type="checkbox" name="amenities" value={value} /><span>{label}</span></label>)}</fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {rentalType !== "entire_place" && (
          <label className="grid gap-1.5 text-sm font-medium">
            <span>Bathroom access</span>
            <select className={input} name="bathroomType" defaultValue="">
              <option value="">Not specified</option>
              <option value="private">Private (own bathroom / en-suite)</option>
              <option value="shared">Shared (common bathroom / CR)</option>
            </select>
          </label>
        )}
        <label className={clsx("grid gap-1.5 text-sm font-medium", (rentalType === "entire_place" || !rentalType) ? "sm:col-span-2" : "")}>
          <span>Maximum occupants</span>
          <input className={input} name="maxOccupants" type="number" min="1" max="1000" placeholder="Optional" />
        </label>
      </div>
    </section>
  );
}

export function renderListingReview({ section, review, rentalType, permitPhotos, photos, address, isLocationLocked, jumpToStep }: {
  section: string;
  review: ListingReview | null;
  rentalType: string;
  permitPhotos: File[];
  photos: File[];
  address: string;
  isLocationLocked: boolean;
  jumpToStep: (index: number) => void;
}) {
  const selectedAmenities = review?.amenities ?? [];
  const price = Number(review?.price ?? "");
  const reviewOutlierWarning = getRentOutlierWarning(review?.rentalType || rentalType || "entire_place", review?.price ?? "");
  return (
    <section className={section} aria-labelledby="listing-review-heading">
      <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-action"><Check size={19} aria-hidden="true" /></span><div><h2 id="listing-review-heading" tabIndex={-1} className="m-0 rounded-sm text-lg font-semibold focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Review your listing</h2><p className="mb-0 mt-1 text-sm text-muted-foreground">Check the details before sending your property for review.</p></div></div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border p-3"><div className="flex items-center justify-between gap-2"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Property</dt><button type="button" className="text-xs font-semibold text-action hover:underline" aria-label="Edit property details" onClick={() => jumpToStep(0)}>Edit</button></div><dd className="mb-0 mt-1 font-semibold">{review?.title || "Not provided"}</dd><dd className="mb-0 mt-1 text-sm text-muted-foreground">{propertyTypes.find(([value]) => value === review?.propertyType)?.[1] ?? "Type not selected"} · {({ entire_place: "Entire place", private_room: "Private room", shared_room: "Shared room", bedspace: "Bedspace" } as Record<string, string>)[review?.rentalType ?? ""] ?? "Unit type not selected"}</dd></div>
        <div className="rounded-xl border border-border p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Monthly rent</dt><dd className="mb-0 mt-1 font-semibold">{price > 0 ? `₱${price.toLocaleString("en-PH")}` : "Not provided"}</dd>{reviewOutlierWarning && <dd className="mb-0 mt-1 text-xs text-amber-800 dark:text-amber-300">{reviewOutlierWarning}</dd>}</div>
        <div className="rounded-xl border border-border p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tenant preference</dt><dd className="mb-0 mt-1 text-sm">{review?.tenantPolicy === "female_only" ? "Female only / Ladies only" : review?.tenantPolicy === "male_only" ? "Male only" : review?.tenantPolicy === "mixed" ? "Mixed / Co-ed" : "All / Anyone welcome"}</dd></div>
        <div className="rounded-xl border border-border p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {review?.rentalType === "entire_place" ? "Bathrooms" : "Bathroom access"}
          </dt>
          <dd className="mb-0 mt-1 text-sm font-medium">
            {review?.rentalType === "entire_place"
              ? `${review?.bathrooms || "1"} bathroom${Number(review?.bathrooms || "1") > 1 ? "s" : ""}`
              : review?.bathroomType === "private"
              ? "Private (own bathroom / en-suite)"
              : review?.bathroomType === "shared"
              ? "Shared (common bathroom / CR)"
              : "Not specified"}
          </dd>
        </div>
        <div className="rounded-xl border border-border p-3"><div className="flex items-center justify-between gap-2"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Business permit</dt><button type="button" className="text-xs font-semibold text-action hover:underline" aria-label="Edit business permit" onClick={() => jumpToStep(3)}>Edit</button></div><dd className="mb-0 mt-1 text-sm">{permitPhotos.length > 0 ? `Required · ${permitPhotos.length} file${permitPhotos.length === 1 ? "" : "s"}: ${permitPhotos.map((file) => file.name).join(", ")}` : "Declared not required"}</dd></div>
        <div className="rounded-xl border border-border p-3 sm:col-span-2"><div className="flex items-center justify-between gap-2"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Location</dt><button type="button" className="text-xs font-semibold text-action hover:underline" aria-label="Edit location" onClick={() => jumpToStep(1)}>Edit</button></div><dd className="mb-0 mt-1 font-medium">{address || "Address not provided"}</dd><dd className="mb-0 mt-1 text-sm text-muted-foreground">{[review?.barangay, review?.city].filter(Boolean).join(", ")}</dd></div>
        <div className="rounded-xl border border-border p-3 sm:col-span-2"><div className="flex items-center justify-between gap-2"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amenities</dt><button type="button" className="text-xs font-semibold text-action hover:underline" aria-label="Edit amenities and photos" onClick={() => jumpToStep(2)}>Edit</button></div><dd className="mb-0 mt-1 text-sm">{selectedAmenities.length ? selectedAmenities.join(", ") : "No amenities selected"}</dd></div>
        <div className="rounded-xl border border-border p-3 sm:col-span-2"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Photos</dt><dd className="mb-0 mt-1 text-sm">{photos.length ? `${photos.length} photo${photos.length === 1 ? "" : "s"} selected` : "No photos added"}{photos.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{photos.map((photo, index) => <PermitThumbnail key={`${photo.name}-${index}`} file={photo} className="size-12 rounded-lg border border-border object-cover" />)}</div>}</dd></div>
        {review?.description && <div className="rounded-xl border border-border p-3 sm:col-span-2"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Description</dt><dd className="mb-0 mt-1 whitespace-pre-wrap text-sm">{review.description}</dd></div>}
      </dl>
      {isLocationLocked && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-950 dark:text-emerald-200">
          <strong className="font-semibold">Your published listing stays live:</strong> Renters will continue to view your currently active listing on the map. Once an administrator approves this revision, your changes will automatically update on the live listing.
        </div>
      )}
      <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs leading-relaxed text-muted-foreground"><strong className="font-semibold text-foreground">What happens next:</strong> Submitted listings enter <span className="font-semibold text-foreground">pending review</span>. Once verified by an administrator, your property will appear on the public rental map. Uploaded permit documents remain private.</div>
    </section>
  );
}

export function renderListingProgress({ step, maxVisitedStep, jumpToStep }: {
  step: number;
  maxVisitedStep: number;
  jumpToStep: (index: number) => void;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-3 shadow-xs sm:p-4" aria-label="Listing progress">
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <span className="font-semibold">Step {step + 1} of {steps.length}</span>
        <span className="text-right text-muted-foreground">{steps[step]}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Listing progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
        <div className="h-full rounded-full bg-action transition-[width] duration-200" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-2 grid grid-cols-5 gap-1.5 text-center text-xs sm:gap-2">
        {steps.map((label, index) => {
          const isCurrent = step === index;
          const isAccessible = index <= maxVisitedStep || index === step + 1;
          return (
            <li key={label} className="list-none">
              <button
                type="button"
                onClick={() => jumpToStep(index)}
                disabled={!isAccessible && index > step + 1}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Step ${index + 1}: ${label}`}
                className={clsx(
                  "flex min-h-9 w-full items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 font-medium transition-colors",
                  isCurrent ? "bg-action/10 font-semibold text-action" : isAccessible ? "cursor-pointer text-foreground hover:bg-muted" : "cursor-not-allowed text-muted-foreground/60"
                )}
              >
                {index < step && <Check size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                <span className="sm:hidden">{index + 1}</span><span className="hidden truncate sm:inline">{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
