"use client";

import { useId, useState } from "react";
import { saveRxAction } from "@/app/(app)/patients/[patientId]/rx/actions";
import { findAllergyMatches } from "@/src/lib/allergy-match";
import { formatDateTime, ROUTE_LABELS } from "@/src/lib/clinical-format";
import type { Option } from "@/src/lib/encounter-format";
import { DEA_LABELS, maxRefills, type RxFormOptions, type RxItem, type RxPayload, type RxSafety } from "@/src/lib/rx-format";
import { RX_TEMPLATES } from "@/src/lib/rx-templates";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { AllergyWarning, ControlledNotice, SafetyPanel } from "./safety";
import { type OnRxSaved, useRxSave } from "./use-rx-save";

const FORMS = ["Tablet", "Capsule", "Solution", "Suspension", "Inhaler", "Cream", "Ointment", "Injection", "Patch", "Drops"];
const UNITS = ["Tablets", "Capsules", "mL", "Grams", "Inhaler", "Patches"];

function toForm(rx: RxItem | null, options: RxFormOptions): RxPayload {
  if (!rx) {
    return {
      medicationName: "",
      genericName: "",
      rxNormCode: "",
      ndcCode: "",
      strength: "",
      dosageForm: "",
      route: "",
      deaSchedule: "",
      sig: "",
      quantity: "",
      quantityUnit: "",
      daysSupply: "",
      refills: "0",
      dispenseAsWritten: false,
      pharmacyNotes: "",
      allergyOverrideReason: "",
      prescriberId: options.defaultProviderId,
      locationId: options.defaultLocationId,
      encounterId: "",
      ...options.pharmacy,
    };
  }
  return {
    medicationName: rx.medicationName,
    genericName: rx.genericName ?? "",
    rxNormCode: rx.rxNormCode ?? "",
    ndcCode: rx.ndcCode ?? "",
    strength: rx.strength,
    dosageForm: rx.dosageForm,
    route: rx.route,
    deaSchedule: rx.deaSchedule,
    sig: rx.sig,
    quantity: String(rx.quantity),
    quantityUnit: rx.quantityUnit,
    daysSupply: String(rx.daysSupply),
    refills: String(rx.refills),
    dispenseAsWritten: rx.dispenseAsWritten,
    pharmacyNotes: rx.pharmacyNotes ?? "",
    allergyOverrideReason: rx.allergyOverrideReason ?? "",
    prescriberId: rx.prescriber.id,
    locationId: rx.location.id,
    encounterId: rx.encounter?.id ?? "",
    pharmacyName: rx.pharmacyName ?? "",
    pharmacyNcpdpId: rx.pharmacyNcpdpId ?? "",
    pharmacyPhone: rx.pharmacyPhone ?? "",
    pharmacyAddress: rx.pharmacyAddress ?? "",
  };
}

const withCurrent = (options: Option[], current?: Option) =>
  current && !options.some(({ id }) => id === current.id) ? [...options, current] : options;

type TextName = Exclude<keyof RxPayload, "dispenseAsWritten">;
type ControlProps = {
  id: string;
  value: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
  "aria-describedby"?: string;
  className: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
};

/** A new prescription, or a saved draft. */
export function RxForm({
  patientId,
  rx,
  safety,
  options,
  canSign,
  timeZone,
  onSaved,
  onReview,
  onDirtyChange,
  onClose,
}: {
  patientId: string;
  rx: RxItem | null;
  safety: RxSafety;
  options: RxFormOptions;
  canSign: boolean;
  timeZone: string;
  onSaved: OnRxSaved;
  /** Called instead of onSaved when the draft was saved to be signed. */
  onReview: OnRxSaved;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState(() => toForm(rx, options));
  const { pending, errors, save } = useRxSave();

  function set(patch: Partial<RxPayload>) {
    setForm((current) => ({ ...current, ...patch }));
    onDirtyChange(true);
  }

  function change(name: TextName, value: string) {
    // The codes belong to one exact drug, strength and form.
    if (name === "medicationName" || name === "strength" || name === "dosageForm") {
      set({ [name]: value, rxNormCode: "", ndcCode: "" });
    } else if (name === "deaSchedule" && value === "SCHEDULE_II") {
      set({ deaSchedule: value, refills: "0" });
    } else {
      set({ [name]: value });
    }
  }

  const matches = findAllergyMatches({ ...form, rxNormCode: form.rxNormCode.trim() || null }, safety.allergies);
  const schedule = form.deaSchedule as RxItem["deaSchedule"] | "";
  const controlled = schedule !== "" && schedule !== "NON_CONTROLLED";

  function submit(review: boolean) {
    // A reason typed for another drug is not kept.
    const payload = matches.length > 0 ? form : { ...form, allergyOverrideReason: "" };
    const draft = rx && { rxId: rx.id, updatedAt: rx.updatedAt };
    save(() => saveRxAction(patientId, draft, payload), review ? onReview : onSaved);
  }

  const field = (
    name: TextName,
    label: string,
    control: (props: ControlProps) => React.ReactNode,
    { required, className, hint }: { required?: boolean; className?: string; hint?: string } = {},
  ) => (
    <div className={className}>
      <label htmlFor={`${id}-${name}`} className="text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {control({
        id: `${id}-${name}`,
        value: form[name],
        "aria-invalid": errors[name] ? true : undefined,
        "aria-required": required || undefined,
        "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
        className: INPUT_CLASS,
        onChange: (event) => change(name, event.target.value),
      })}
      {hint && !errors[name] && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {errors[name] && (
        <p id={`${id}-${name}-error`} className="mt-1 text-xs text-red-700">
          {errors[name]}
        </p>
      )}
    </div>
  );
  const choices = (items: [string, string][], placeholder: string) => (
    <>
      <option value="">{placeholder}</option>
      {items.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );
  const named = (items: Option[]) => items.map((item): [string, string] => [item.id, item.name]);
  const heading = "mt-5 mb-2 text-sm font-semibold text-slate-900";

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_17rem]">
      <div className="min-w-0">
        {errors.form && <Notice tone="error">{errors.form}</Notice>}
        <AllergyWarning matches={matches}>
          <div className="mt-3">
            {field(
              "allergyOverrideReason",
              "Override reason (required to sign)",
              (props) => (
                <input {...props} maxLength={500} placeholder="e.g. Patient has tolerated this drug since the reaction" />
              ),
            )}
          </div>
        </AllergyWarning>
        {controlled && <ControlledNotice />}

        <fieldset disabled={pending} className="min-w-0">
          <legend className="sr-only">{rx ? `Draft ${rx.rxNumber}` : "New prescription"}</legend>
          <div role="group" aria-label="Quick picks" className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">Quick picks</span>
            {RX_TEMPLATES.map((template) => (
              <button
                key={template.rxNormCode}
                type="button"
                onClick={() => set({ ...template, ndcCode: "", dispenseAsWritten: false, allergyOverrideReason: "" })}
                className="rounded-full border border-teal-700 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50"
              >
                + {template.medicationName}
              </button>
            ))}
          </div>

          <h3 className={heading}>Medication</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field(
              "medicationName",
              "Medication",
              (props) => (
                <input {...props} maxLength={200} placeholder="e.g. Lisinopril 10 mg Oral Tablet" />
              ),
              { required: true, className: "sm:col-span-2" },
            )}
            {field("genericName", "Generic name", (props) => (
              <input {...props} maxLength={200} />
            ))}
            {field("strength", "Strength", (props) => <input {...props} maxLength={50} placeholder="e.g. 10 mg" />, {
              required: true,
            })}
            {field(
              "dosageForm",
              "Dosage form",
              (props) => <input {...props} list={`${id}-forms`} maxLength={100} placeholder="e.g. Tablet" />,
              { required: true },
            )}
            {field("route", "Route", (props) => <select {...props}>{choices(Object.entries(ROUTE_LABELS), "Choose…")}</select>, {
              required: true,
            })}
            {field(
              "deaSchedule",
              "DEA schedule",
              (props) => <select {...props}>{choices(Object.entries(DEA_LABELS), "Choose…")}</select>,
              { required: true },
            )}
            {field("rxNormCode", "RxNorm code", (props) => <input {...props} inputMode="numeric" maxLength={10} />, {
              hint: "Cleared when the drug, strength or form changes.",
            })}
            {field("ndcCode", "NDC", (props) => <input {...props} maxLength={14} placeholder="11 digits" />)}
          </div>
          <datalist id={`${id}-forms`}>
            {FORMS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <datalist id={`${id}-units`}>
            {UNITS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>

          <h3 className={heading}>Directions and quantity</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            {field(
              "sig",
              "Directions for the patient (sig)",
              (props) => (
                <textarea {...props} rows={2} maxLength={1000} placeholder="e.g. Take 1 tablet by mouth once daily" />
              ),
              { required: true, className: "sm:col-span-4" },
            )}
            {field("quantity", "Quantity", (props) => <input {...props} inputMode="decimal" maxLength={11} />, { required: true })}
            {field("quantityUnit", "Unit", (props) => <input {...props} list={`${id}-units`} maxLength={50} />, { required: true })}
            {field("daysSupply", "Days supply", (props) => <input {...props} inputMode="numeric" maxLength={3} />, {
              required: true,
            })}
            {field("refills", "Refills", (props) => <input {...props} inputMode="numeric" maxLength={2} />, {
              required: true,
              hint: controlled ? `Up to ${maxRefills(schedule)} for ${DEA_LABELS[schedule]}` : undefined,
            })}
            <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-4">
              <input
                type="checkbox"
                checked={form.dispenseAsWritten}
                onChange={(event) => set({ dispenseAsWritten: event.target.checked })}
                className="mt-0.5 size-4 accent-teal-700"
              />
              Dispense as written (DAW-1, brand medically necessary)
            </label>
            {field("pharmacyNotes", "Notes to pharmacist", (props) => <input {...props} maxLength={500} />, {
              className: "sm:col-span-4",
            })}
          </div>

          <h3 className={heading}>Pharmacy</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("pharmacyName", "Pharmacy (required to sign)", (props) => (
              <input {...props} maxLength={200} />
            ))}
            {field("pharmacyNcpdpId", "NCPDP ID", (props) => (
              <input {...props} inputMode="numeric" maxLength={7} placeholder="7 digits" />
            ))}
            {field("pharmacyPhone", "Pharmacy phone", (props) => (
              <input {...props} maxLength={20} />
            ))}
            {field("pharmacyAddress", "Pharmacy address", (props) => (
              <input {...props} maxLength={300} />
            ))}
          </div>

          <h3 className={heading}>Prescriber and visit</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {field(
              "prescriberId",
              "Prescriber",
              (props) => <select {...props}>{choices(named(withCurrent(options.providers, rx?.prescriber)), "Choose…")}</select>,
              { required: true, hint: "Only the prescriber can sign." },
            )}
            {field(
              "locationId",
              "Facility",
              (props) => <select {...props}>{choices(named(withCurrent(options.locations, rx?.location)), "Choose…")}</select>,
              { required: true },
            )}
            {field("encounterId", "Linked visit (optional)", (props) => (
              <select {...props}>
                {choices(
                  options.visits.map((visit) => [
                    visit.id,
                    `${formatDateTime(visit.encounterDate, timeZone).split(",")[0]} · ${visit.chiefComplaint ?? "No chief complaint yet"}`,
                  ]),
                  "No linked visit",
                )}
              </select>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="mr-auto rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              {rx ? "Close" : "Discard"}
            </button>
            <button
              type="button"
              onClick={() => submit(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save Draft"}
            </button>
            {canSign && (
              <button
                type="button"
                disabled={controlled}
                onClick={() => submit(true)}
                className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                Review &amp; Sign
              </button>
            )}
          </div>
          {!canSign && (
            <p className="mt-2 text-right text-xs text-slate-500">A prescribing provider has to sign this prescription.</p>
          )}
        </fieldset>
      </div>
      <SafetyPanel safety={safety} />
    </div>
  );
}
