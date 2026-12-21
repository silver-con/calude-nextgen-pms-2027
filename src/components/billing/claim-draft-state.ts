// Editor state for a draft claim. Charge lines point to diagnosis keys rather
// than numbers, so pointers follow a diagnosis when the list is reordered.
import { centsToInput, type ClaimDetail, type ClaimDraftPayload } from "@/src/lib/billing-format";

export type DiagnosisRow = { key: string; id: string | null; icd10Code: string; description: string };

export type LineRow = {
  key: string;
  id: string | null;
  cptCode: string;
  modifier: string;
  description: string;
  units: string;
  /** Dollars, as typed. */
  fee: string;
  /** DiagnosisRow keys, in pointer order. */
  pointers: string[];
};

export type ClaimDraft = { placeOfServiceCode: string; notes: string; diagnoses: DiagnosisRow[]; lines: LineRow[] };

export function toClaimDraft(claim: ClaimDetail): ClaimDraft {
  const keyOf = new Map(claim.diagnoses.map(({ id, sequence }) => [String(sequence), id]));
  return {
    placeOfServiceCode: claim.placeOfServiceCode,
    notes: claim.notes ?? "",
    diagnoses: claim.diagnoses.map(({ id, icd10Code, description }) => ({ key: id, id, icd10Code, description })),
    lines: claim.lines.map((row) => ({
      key: row.id,
      id: row.id,
      cptCode: row.cptCode,
      modifier: row.modifier ?? "",
      description: row.description,
      units: String(row.units),
      fee: centsToInput(row.unitChargeCents),
      pointers: (row.diagnosisPointers?.split(",") ?? []).flatMap((sequence) => keyOf.get(sequence) ?? []),
    })),
  };
}

export function toDraftPayload({ diagnoses, lines, ...fields }: ClaimDraft): ClaimDraftPayload {
  return {
    ...fields,
    diagnoses: diagnoses.map(({ id, icd10Code, description }) => ({ id, icd10Code, description })),
    lines: lines.map(({ id, cptCode, modifier, description, units, fee, pointers }) => ({
      id,
      cptCode,
      modifier,
      description,
      units,
      fee,
      pointers: pointers.map((key) => diagnoses.findIndex((row) => row.key === key) + 1),
    })),
  };
}
