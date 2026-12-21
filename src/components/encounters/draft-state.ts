// Editor state for a draft note. Diagnoses have a stable `key`, and procedures
// point to those keys rather than to numbers, so pointers follow a diagnosis
// when the list is reordered.
import { type DraftPayload, type EncounterDetail, SOAP_FIELDS, type SoapField } from "@/src/lib/encounter-format";
import { localDateTimeIn } from "@/src/lib/clinical-input";

export type DiagnosisRow = {
  key: string;
  id: string | null;
  icd10Code: string;
  description: string;
  addToProblemList: boolean;
};

export type ProcedureRow = {
  key: string;
  id: string | null;
  cptCode: string;
  modifier: string;
  units: string;
  description: string;
  /** DiagnosisRow keys, in pointer order. */
  pointers: string[];
};

export type DraftState = Record<SoapField, string> & {
  encounterDate: string;
  locationId: string;
  providerId: string;
  visitType: string;
  chiefComplaint: string;
  diagnoses: DiagnosisRow[];
  procedures: ProcedureRow[];
};

export function toDraftState(encounter: EncounterDetail, timeZone: string): DraftState {
  const keyOf = new Map(encounter.diagnoses.map(({ id, sequence }) => [String(sequence), id]));
  const soap = Object.fromEntries(SOAP_FIELDS.map((field) => [field, encounter[field] ?? ""])) as Record<SoapField, string>;
  return {
    ...soap,
    encounterDate: localDateTimeIn(timeZone, new Date(encounter.encounterDate)),
    locationId: encounter.location.id,
    providerId: encounter.provider.id,
    visitType: encounter.visitType,
    chiefComplaint: encounter.chiefComplaint ?? "",
    diagnoses: encounter.diagnoses.map(({ id, icd10Code, description, addToProblemList }) => ({
      key: id,
      id,
      icd10Code,
      description,
      addToProblemList,
    })),
    procedures: encounter.procedures.map((row) => ({
      key: row.id,
      id: row.id,
      cptCode: row.cptCode,
      modifier: row.modifier ?? "",
      units: String(row.units),
      description: row.description,
      pointers: (row.linkedDiagnosisSequence?.split(",") ?? []).flatMap((sequence) => keyOf.get(sequence) ?? []),
    })),
  };
}

export function toPayload({ diagnoses, procedures, ...fields }: DraftState): DraftPayload {
  return {
    ...fields,
    diagnoses: diagnoses.map(({ id, icd10Code, description, addToProblemList }) => ({
      id,
      icd10Code,
      description,
      addToProblemList,
    })),
    procedures: procedures.map(({ id, cptCode, modifier, units, description, pointers }) => ({
      id,
      cptCode,
      modifier,
      units,
      description,
      pointers: pointers.map((key) => diagnoses.findIndex((row) => row.key === key) + 1),
    })),
  };
}
