// Checks prescription input before it reaches the database. The rules mirror
// the CHECK constraints in the prescriptions migration, so staff see a clear
// message instead of a database error.
import { DeaSchedule, MedicationRoute } from "@/app/generated/prisma/enums";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";
import { asFields, Reader } from "./lab-input";
import { maxRefills, refillLimitText } from "./rx-format";

export type RxInput = {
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
  prescriberId: string;
  locationId: string;
  encounterId: string | null;
};

const WHOLE = /^[0-9]{1,3}$/;
const QUANTITY = /^[0-9]{1,7}(\.[0-9]{1,3})?$/;

export function parseRx(payload: unknown): Parsed<RxInput> {
  const errors: ClinicalErrors = {};
  const fields = asFields(payload);
  const read = new Reader(fields, errors);

  const route = Object.values(MedicationRoute).find((value) => value === fields.route);
  if (!route) read.fail("route", "Choose a route.");
  const deaSchedule = Object.values(DeaSchedule).find((value) => value === fields.deaSchedule);
  if (!deaSchedule) read.fail("deaSchedule", "Choose whether this is a controlled substance.");

  const rxNormCode = read.line("rxNormCode", "RxNorm code", 20);
  if (rxNormCode && !/^[0-9]{1,10}$/.test(rxNormCode)) read.fail("rxNormCode", "Enter digits only, such as 314076.");
  const ndcCode = read.line("ndcCode", "NDC", 20)?.replace(/-/g, "") ?? null;
  if (ndcCode && !/^[0-9]{11,12}$/.test(ndcCode)) read.fail("ndcCode", "Enter the 11-digit NDC, such as 00143-9714-01.");
  const pharmacyNcpdpId = read.line("pharmacyNcpdpId", "NCPDP ID", 20);
  if (pharmacyNcpdpId && !/^[0-9]{7}$/.test(pharmacyNcpdpId)) read.fail("pharmacyNcpdpId", "Enter the 7-digit NCPDP ID.");

  const quantityText = read.line("quantity", "Quantity", 20, true);
  const quantity = quantityText && QUANTITY.test(quantityText) ? Number(quantityText) : 0;
  if (quantityText && quantity <= 0) read.fail("quantity", "Enter a number above 0, with up to 3 decimals.");
  const daysText = read.line("daysSupply", "Days supply", 20, true);
  const daysSupply = daysText && WHOLE.test(daysText) ? Number(daysText) : 0;
  if (daysText && (daysSupply < 1 || daysSupply > 365)) read.fail("daysSupply", "Enter a whole number from 1 to 365.");
  const refillsText = read.line("refills", "Refills", 20, true);
  const refills = refillsText && WHOLE.test(refillsText) ? Number(refillsText) : -1;
  if (refillsText && deaSchedule && (refills < 0 || refills > maxRefills(deaSchedule))) {
    read.fail("refills", refillLimitText(deaSchedule));
  }

  const input = {
    medicationName: read.line("medicationName", "Medication", 200, true) ?? "",
    genericName: read.line("genericName", "Generic name", 200),
    rxNormCode,
    ndcCode,
    strength: read.line("strength", "Strength", 50, true) ?? "",
    dosageForm: read.line("dosageForm", "Dosage form", 100, true) ?? "",
    sig: read.line("sig", "Directions", 1000, true) ?? "",
    quantity,
    quantityUnit: read.line("quantityUnit", "Unit", 50, true) ?? "",
    daysSupply,
    refills,
    dispenseAsWritten: fields.dispenseAsWritten === true,
    pharmacyNotes: read.line("pharmacyNotes", "Notes to pharmacist", 500),
    pharmacyName: read.line("pharmacyName", "Pharmacy", 200),
    pharmacyNcpdpId,
    pharmacyPhone: read.line("pharmacyPhone", "Pharmacy phone", 20),
    pharmacyAddress: read.line("pharmacyAddress", "Pharmacy address", 300),
    allergyOverrideReason: read.line("allergyOverrideReason", "Override reason", 500),
  };
  const prescriberId = read.id("prescriberId", "Choose the prescriber.");
  const locationId = read.id("locationId", "Choose a facility.");
  const encounterId = fields.encounterId ? read.id("encounterId", "Choose a visit from the list.") : null;

  if (!route || !deaSchedule || !prescriberId || !locationId || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { ...input, route, deaSchedule, prescriberId, locationId, encounterId } };
}
