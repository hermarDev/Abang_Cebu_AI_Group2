"use client";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { RentalThreadDetail } from "./messaging-client";

type RentalAgreementControlsProps = {
  thread: RentalThreadDetail;
  userRole: "renter" | "landlord";
  selectedUnitId: string | null;
  onSelectedUnitIdChange: (unitId: string) => void;
  agreementLoading: boolean;
  onConsent: (
    threadId: string,
    isAgree: boolean,
    unitId?: string | null,
    expectedVersion?: number | null,
  ) => Promise<void>;
};

export function RentalAgreementControls({
  thread,
  userRole,
  selectedUnitId,
  onSelectedUnitIdChange,
  agreementLoading,
  onConsent,
}: RentalAgreementControlsProps) {
  const currentAgreement = thread.agreement;
  const availableUnits = thread.availableUnits ?? [];
  const activeAvailableUnits = availableUnits.filter((unit) => unit.isAvailable);
  const activeUnitId = selectedUnitId ?? currentAgreement?.unitId ?? activeAvailableUnits[0]?.id ?? null;
  const selectedUnitName =
    availableUnits.find((unit) => unit.id === activeUnitId)?.unitNumber ??
    currentAgreement?.unitNumber ??
    (activeAvailableUnits[0]?.unitNumber ?? "Room 1");
  const isBothAgreed = Boolean(currentAgreement?.bothAgreed || currentAgreement?.status === "agreed");
  const hasViewerAgreed =
    userRole === "renter"
      ? Boolean(currentAgreement?.renterAgreed || currentAgreement?.status === "renter_agreed")
      : Boolean(currentAgreement?.landlordAgreed || currentAgreement?.status === "landlord_agreed");

  if (isBothAgreed) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[0.65rem] font-bold text-white">
            ✓
          </span>
          <span className="font-semibold text-xs sm:text-sm truncate">
            Rental Agreed · {selectedUnitName} is now rented to {currentAgreement?.renterName || thread.counterpart.fullName || "Renter"}
          </span>
        </div>
        <Badge variant="default" className="bg-emerald-600 text-white text-[0.68rem] shrink-0">
          Agreed
        </Badge>
      </div>
    );
  }

  const activeAgreementVersion = thread.agreementVersion ?? currentAgreement?.version ?? null;

  return (
    <div className="rounded-xl border border-border bg-muted/30 p-2.5 text-xs">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">Rental Agreement</span>
          {activeAvailableUnits.length > 0 ? (
            <select
              value={activeUnitId ?? ""}
              onChange={(event) => onSelectedUnitIdChange(event.target.value)}
              aria-label="Select rental unit"
              className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              {activeAvailableUnits.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.unitNumber} {unit.monthlyRent ? "(₱" + unit.monthlyRent.toLocaleString("en-PH") + "/mo)" : ""}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-medium text-muted-foreground">{selectedUnitName}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[0.68rem] " +
              (currentAgreement?.renterAgreed || currentAgreement?.status === "renter_agreed"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300")
            }
          >
            Renter: {currentAgreement?.renterAgreed || currentAgreement?.status === "renter_agreed" ? "Agreed" : "Pending"}
          </span>
          <span
            className={
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[0.68rem] " +
              (currentAgreement?.landlordAgreed || currentAgreement?.status === "landlord_agreed"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300")
            }
          >
            Landlord: {currentAgreement?.landlordAgreed || currentAgreement?.status === "landlord_agreed" ? "Agreed" : "Pending"}
          </span>
        </div>

        <div>
          {hasViewerAgreed ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={agreementLoading}
              onClick={() => void onConsent(thread.id, false, activeUnitId, activeAgreementVersion)}
              className="min-h-11 w-full sm:w-auto px-3.5 text-xs font-semibold"
            >
              {agreementLoading ? "Updating…" : "Withdraw Agreement"}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={agreementLoading}
              onClick={() => void onConsent(thread.id, true, activeUnitId, activeAgreementVersion)}
              className="min-h-11 w-full sm:w-auto bg-action px-3.5 text-xs font-semibold text-action-foreground hover:bg-action-hover"
            >
              {agreementLoading
                ? "Submitting…"
                : userRole === "renter"
                  ? "I Agree to Rent " + selectedUnitName
                  : "I Agree to Rent " + selectedUnitName + " to this Renter"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
