// Quick picks for common primary care medications. RxNorm codes were checked
// against NLM RxNav. Every field stays editable: these are starting points,
// not dosing advice.
import type { DeaSchedule, MedicationRoute } from "@/app/generated/prisma/enums";

export type RxTemplate = {
  medicationName: string;
  genericName: string;
  rxNormCode: string;
  strength: string;
  dosageForm: string;
  route: MedicationRoute;
  deaSchedule: DeaSchedule;
  sig: string;
  quantity: string;
  quantityUnit: string;
  daysSupply: string;
  refills: string;
};

export const RX_TEMPLATES: RxTemplate[] = [
  {
    medicationName: "Lisinopril 10 mg Oral Tablet",
    genericName: "Lisinopril",
    rxNormCode: "314076",
    strength: "10 mg",
    dosageForm: "Tablet",
    route: "ORAL",
    deaSchedule: "NON_CONTROLLED",
    sig: "Take 1 tablet by mouth once daily.",
    quantity: "30",
    quantityUnit: "Tablets",
    daysSupply: "30",
    refills: "3",
  },
  {
    medicationName: "Metformin 500 mg Oral Tablet",
    genericName: "Metformin hydrochloride",
    rxNormCode: "861007",
    strength: "500 mg",
    dosageForm: "Tablet",
    route: "ORAL",
    deaSchedule: "NON_CONTROLLED",
    sig: "Take 1 tablet by mouth twice daily with meals.",
    quantity: "60",
    quantityUnit: "Tablets",
    daysSupply: "30",
    refills: "3",
  },
  {
    medicationName: "Atorvastatin 20 mg Oral Tablet",
    genericName: "Atorvastatin calcium",
    rxNormCode: "617310",
    strength: "20 mg",
    dosageForm: "Tablet",
    route: "ORAL",
    deaSchedule: "NON_CONTROLLED",
    sig: "Take 1 tablet by mouth once daily.",
    quantity: "30",
    quantityUnit: "Tablets",
    daysSupply: "30",
    refills: "3",
  },
  {
    medicationName: "Amoxicillin 500 mg Oral Capsule",
    genericName: "Amoxicillin",
    rxNormCode: "308191",
    strength: "500 mg",
    dosageForm: "Capsule",
    route: "ORAL",
    deaSchedule: "NON_CONTROLLED",
    sig: "Take 1 capsule by mouth three times daily for 10 days.",
    quantity: "30",
    quantityUnit: "Capsules",
    daysSupply: "10",
    refills: "0",
  },
  {
    medicationName: "Sumatriptan 50 mg Oral Tablet",
    genericName: "Sumatriptan succinate",
    rxNormCode: "313161",
    strength: "50 mg",
    dosageForm: "Tablet",
    route: "ORAL",
    deaSchedule: "NON_CONTROLLED",
    sig: "Take 1 tablet by mouth at the start of a migraine. If it returns, may repeat once after 2 hours. No more than 2 tablets in 24 hours.",
    quantity: "9",
    quantityUnit: "Tablets",
    daysSupply: "30",
    refills: "2",
  },
  {
    medicationName: "Albuterol HFA 90 mcg Inhaler",
    genericName: "Albuterol sulfate",
    rxNormCode: "2123111",
    strength: "90 mcg/actuation",
    dosageForm: "Inhaler",
    route: "INHALATION",
    deaSchedule: "NON_CONTROLLED",
    sig: "Inhale 2 puffs by mouth every 4 to 6 hours as needed for wheezing or shortness of breath.",
    quantity: "1",
    quantityUnit: "Inhaler",
    daysSupply: "30",
    refills: "1",
  },
];
