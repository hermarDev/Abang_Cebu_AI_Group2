import type { PlaceResult } from "@/lib/search/places";
import type { restoreDraftValues } from "./draft-payload";

export type RoomDraft = { unitNumber: string; monthlyRent: string; maxOccupants: string; rentalType: string };

export function readListingFields(form: HTMLFormElement, {
  permitPhotos, permitNotRequiredConfirmed, preservedDraftValues,
  permitExemptionReason, documentCategories, rentalType, propertyType,
  unitCount, unitsList, priceValue, address, legacyPermit, location,
}: {
  permitPhotos: File[];
  permitNotRequiredConfirmed: boolean;
  preservedDraftValues: ReturnType<typeof restoreDraftValues>["preserved"];
  permitExemptionReason: string;
  documentCategories: Record<string, string>;
  rentalType: string;
  propertyType: string;
  unitCount: string;
  unitsList: RoomDraft[];
  priceValue: string;
  address: string;
  legacyPermit: { permitNumber: string; permitLgu: string; permitExpiresOn: string };
  location: PlaceResult | null;
}) {
  const value = (name: string) => form.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="${name}"]`)?.value ?? "";
  const permitApplicabilityCalculated = permitPhotos.length > 0 ? "required" : permitNotRequiredConfirmed ? "not_required" : "";

  const preservedUnit: Record<string, string | number | null> = { ...(preservedDraftValues?.unit ?? {}) };
  const bedroomsVal = value("bedrooms");
  if (bedroomsVal !== "") preservedUnit.bedrooms = Number(bedroomsVal);
  const bathroomsVal = value("bathrooms");
  if (bathroomsVal !== "") preservedUnit.bathrooms = Number(bathroomsVal);
  const floorAreaVal = value("floorAreaSqm");
  if (floorAreaVal !== "") preservedUnit.floor_area_sqm = Number(floorAreaVal);
  const furnishedVal = value("furnishedStatus");
  if (furnishedVal !== "") preservedUnit.furnished_status = furnishedVal;

  const preservedProp: Record<string, string | number | null> = { ...(preservedDraftValues?.property ?? {}) };
  if (permitExemptionReason.trim()) preservedProp.permit_exemption_reason = permitExemptionReason.trim();
  if (Object.keys(documentCategories).length > 0) preservedProp.document_categories = JSON.stringify(documentCategories);

  const rType = value("rentalType") || rentalType;
  const resolvedBathroomType = rType === "entire_place" ? "private" : value("bathroomType");

  const isMultiUnit = (value("propertyType") || propertyType) === "boarding_house" || Number(unitCount) > 1;
  let unitsPayload: RoomDraft[] | undefined;
  if (isMultiUnit) {
    const count = Math.min(50, Math.max(1, Number(unitCount) || 1));
    unitsPayload = Array.from({ length: count }, (_, idx) => {
      const num = idx + 1;
      const existing = unitsList[idx];
      const unitNum = value(`unit_${num}_number`) || existing?.unitNumber || `Room ${num}`;
      const unitRent = value(`unit_${num}_price`) || existing?.monthlyRent || value("price") || priceValue || "0";
      const unitMax = value(`unit_${num}_maxOccupants`) || existing?.maxOccupants || value("maxOccupants") || "1";
      const unitRType = value(`unit_${num}_rentalType`) || existing?.rentalType || rType || "private_room";
      return {
        unitNumber: unitNum,
        monthlyRent: unitRent,
        maxOccupants: unitMax,
        rentalType: unitRType,
      };
    });
  }

  const effectiveRentalType = rType || unitsPayload?.[0]?.rentalType || "";

  return {
    title: value("title"), description: value("description"), propertyType: value("propertyType"), rentalType: effectiveRentalType, price: value("price"),
    address, barangay: value("barangay"), city: value("city"), bathroomType: resolvedBathroomType, maxOccupants: value("maxOccupants"),
    amenities: Array.from(form.querySelectorAll<HTMLInputElement>('input[name="amenities"]:checked')).map((input) => input.value),
    permitApplicability: permitApplicabilityCalculated, ...legacyPermit,
    permitNotRequiredConfirmed, location,
    preserved: {
      property: preservedProp,
      unit: preservedUnit,
      emptyPermitConfirmation: preservedDraftValues?.emptyPermitConfirmation ?? false,
    },
    tenantPolicy: value("tenantPolicy") || "any",
    ...(unitsPayload ? { units: unitsPayload } : {}),
  };
}
