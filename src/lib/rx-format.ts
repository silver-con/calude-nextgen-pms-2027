// Labels, status rules and plain data shapes for prescriptions. Safe to import
// from client components: no database access here.
import type { DeaSchedule, EncounterStatus, MedicationRoute, PrescriptionStatus } from "@/app/generated/prisma/enums";
import type { AllergyFact } from "./allergy-match";
import type { Option } from "./encounter-format";

export const RX_STATUS_LABELS: Record<PrescriptionStatus, string> = {
  DRAFT: "Draft",
  SIGNED_SENT: "Signed & Sent",
  PHARMACY_ACCEPTED: "Pharmacy Accepted",
  CANCELLED: "Cancelled",
  DISCONTINUED: "Discontinued",
};

export const RX_STATUS_CLASS: Record<PrescriptionStatus, string> = {
  DRAFT: "bg-amber-100 text-amber-900",
  SIGNED_SENT: "bg-blue-100 text-blue-900",
  PHARMACY_ACCEPTED: "bg-emerald-100 text-emerald-900",
  CANCELLED: "bg-slate-200 text-slate-700",
  DISCONTINUED: "bg-slate-200 text-slate-700",
};

export const DEA_LABELS: Record<DeaSchedule, string> = {
  NON_CONTROLLED: "Not controlled",
  SCHEDULE_II: "Schedule II",
  SCHEDULE_III: "Schedule III",
  SCHEDULE_IV: "Schedule IV",
  SCHEDULE_V: "Schedule V",
};

export const isControlled = (schedule: DeaSchedule) => schedule !== "NON_CONTROLLED";

/** Mirrors Prescription_refills_check in the migration SQL. */
export function maxRefills(schedule: DeaSchedule): number {
  if (schedule === "NON_CONTROLLED") return 99;
  return schedule === "SCHEDULE_II" ? 0 : 5;
}

export function refillLimitText(schedule: DeaSchedule): string {
  if (schedule === "SCHEDULE_II") return "Schedule II prescriptions can't have refills.";
  return `Refills must be a whole number from 0 to ${maxRefills(schedule)}${isControlled(schedule) ? ` for ${DEA_LABELS[schedule]}` : ""}.`;
}

export const EPCS_NOTICE =
  "Controlled substances can't be signed here yet. Electronic prescribing for controlled substances (EPCS) is not enabled. You can save this as a draft.";

export const canAccept = (status: PrescriptionStatus) => status === "SIGNED_SENT";
/** Signed and still in force. These can be cancelled or discontinued. */
export const isLive = (status: PrescriptionStatus) => status === "SIGNED_SENT" || status === "PHARMACY_ACCEPTED";

type Person = { id: string; name: string };

export type RxItem = {
  id: string;
  rxNumber: string;
  status: PrescriptionStatus;
  medicationName: string;
  genericName: string | null;
  rxNormCode: string | null;
  ndcCode: string | null;
  strength: string;
  dosageForm: string;
  route: MedicationRoute;
  deaSchedule: DeaSchedule;
  sig: string;
  quantity: number;
  quantityUnit: string;
  daysSupply: number;
  refills: number;
  dispenseAsWritten: boolean;
  pharmacyNotes: string | null;
  pharmacyName: string | null;
  pharmacyNcpdpId: string | null;
  pharmacyPhone: string | null;
  pharmacyAddress: string | null;
  allergyOverrideReason: string | null;
  cancellationReason: string | null;
  discontinuationReason: string | null;
  prescriber: Person;
  location: Person;
  encounter: { id: string; encounterDate: string; status: EncounterStatus } | null;
  medication: { id: string; medicationName: string } | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  signedAt: string | null;
  pharmacyAcceptedAt: string | null;
  cancelledAt: string | null;
  discontinuedAt: string | null;
};

/** An Active or On hold medication on the Clinical Profile. */
export type CurrentMedication = {
  id: string;
  medicationName: string;
  rxNormCode: string | null;
  dosage: string | null;
  sig: string | null;
  status: "ACTIVE" | "ON_HOLD";
};

/** What the prescriber needs to see next to the prescription. */
export type RxSafety = { allergies: AllergyFact[]; nkda: boolean; medications: CurrentMedication[] };

export type RxPharmacy = Record<"pharmacyName" | "pharmacyNcpdpId" | "pharmacyPhone" | "pharmacyAddress", string>;

export type RxFormOptions = {
  providers: Option[];
  locations: Option[];
  visits: { id: string; encounterDate: string; chiefComplaint: string | null }[];
  defaultProviderId: string;
  defaultLocationId: string;
  pharmacy: RxPharmacy;
};

/** Saves return the changed prescription and the fresh safety lists. */
export type RxSaved = { prescription: RxItem; safety: RxSafety };

/** The form as typed. The server checks and converts it. */
export type RxPayload = RxPharmacy & {
  medicationName: string;
  genericName: string;
  rxNormCode: string;
  ndcCode: string;
  strength: string;
  dosageForm: string;
  route: string;
  deaSchedule: string;
  sig: string;
  quantity: string;
  quantityUnit: string;
  daysSupply: string;
  refills: string;
  dispenseAsWritten: boolean;
  pharmacyNotes: string;
  allergyOverrideReason: string;
  prescriberId: string;
  locationId: string;
  encounterId: string;
};

const firstWord = (text: string) => text.trim().toLowerCase().split(/[\s,]+/)[0];

/**
 * The current medication this prescription most likely renews or changes: the
 * same RxNorm code, or else the same first word ("Lisinopril"), if only one has it.
 */
export function suggestMedication(
  rx: Pick<RxItem, "medicationName" | "genericName" | "rxNormCode">,
  medications: CurrentMedication[],
): CurrentMedication | null {
  const sameCode = medications.filter(({ rxNormCode }) => rxNormCode !== null && rxNormCode === rx.rxNormCode);
  if (sameCode.length === 1) return sameCode[0];
  const words = [rx.medicationName, rx.genericName ?? ""].map(firstWord).filter(Boolean);
  const sameName = medications.filter(({ medicationName }) => words.includes(firstWord(medicationName)));
  return sameName.length === 1 ? sameName[0] : null;
}
