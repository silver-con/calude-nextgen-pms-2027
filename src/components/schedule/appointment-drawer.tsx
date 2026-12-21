"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { bookAppointmentAction, checkSlotAction, updateAppointmentAction } from "@/app/(app)/schedule/actions";
import {
  type AppointmentItem,
  DURATIONS,
  editMode,
  formatTime,
  type LocationOption,
  type PatientChoice,
  ROOMED,
  type RoomOption,
  type SavedDay,
  type ScheduleQuery,
  type WeeklyShift,
} from "@/src/lib/appointment-format";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { type Option, VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { PatientPicker } from "./patient-picker";
import { ProviderHours } from "./provider-hours";

const FIELDS = [
  "providerId",
  "locationId",
  "date",
  "time",
  "durationMinutes",
  "visitType",
  "roomId",
  "reasonForVisit",
] as const;
type FieldName = (typeof FIELDS)[number];
export type DrawerValues = Record<FieldName, string>;

const toFormData = (values: DrawerValues, patientId = "") => {
  const formData = new FormData();
  for (const name of FIELDS) formData.set(name, values[name]);
  formData.set("patientId", patientId);
  return formData;
};

const withCurrent = <T extends Option>(options: T[], current?: T) =>
  current && !options.some(({ id }) => id === current.id) ? [...options, current] : options;

/** Books an appointment, or edits `appointment` when given. */
export function AppointmentDrawer({
  appointment,
  followUpFor = null,
  defaults,
  query,
  providers,
  locations,
  shifts,
  rooms,
  onSaved,
  onClose,
}: {
  appointment: AppointmentItem | null;
  /** The patient of a finished visit, chosen in advance for a follow-up. */
  followUpFor?: PatientChoice | null;
  defaults: DrawerValues;
  query: ScheduleQuery;
  providers: Option[];
  locations: LocationOption[];
  shifts: WeeklyShift[];
  /** Active rooms at every location this user may use. */
  rooms: RoomOption[];
  onSaved: (data: SavedDay, notice?: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState(defaults);
  const [patient, setPatient] = useState(followUpFor);
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const mode = appointment ? (editMode(appointment.status) ?? "details") : "reschedule";
  const excludeId = appointment?.id ?? null;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  // Soft warnings follow the form as it is filled in. They never block saving.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const result = await checkSlotAction(toFormData(values), excludeId);
        if (current) setWarnings(result.ok ? result.data : []);
      } catch {
        if (current) setWarnings([]);
      }
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [values, excludeId]);

  function submit() {
    startTransition(async () => {
      const formData = toFormData(values, patient?.id);
      let result: ActionResult<SavedDay>;
      try {
        result = appointment
          ? await updateAppointmentAction(query, appointment.id, appointment.updatedAt, mode, formData)
          : await bookAppointmentAction(query, formData);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      if (result.ok) onSaved(result.data, result.notice);
      else setErrors(result.errors);
    });
  }

  const field = (name: FieldName) => ({
    name,
    error: errors[name],
    value: values[name],
    onChange: (value: string) =>
      // Rooms belong to one location.
      setValues((old) => ({ ...old, ...(name === "locationId" ? { roomId: "" } : {}), [name]: value })),
  });
  const providerOptions = withCurrent(providers, appointment?.provider);
  const locationOptions = withCurrent(locations, appointment?.location);
  const durations = [...new Set([...DURATIONS, Number(defaults.durationMinutes)])].sort((a, b) => a - b);
  const isTelehealth =
    values.visitType === "TELEHEALTH" || locationOptions.some(({ id, isTelehealth }) => id === values.locationId && isTelehealth);
  const roomOptions = rooms
    .filter(({ locationId }) => locationId === values.locationId)
    .map(({ id, name }): [string, string] => [id, name]);
  // A room turned off since stays visible until another one is chosen.
  const { roomId, roomNumber } = appointment ?? { roomId: null, roomNumber: null };
  if (roomId && values.locationId === appointment?.location.id && !roomOptions.some(([id]) => id === roomId)) {
    roomOptions.push([roomId, `${roomNumber} (inactive)`]);
  }
  const title = !appointment ? (followUpFor ? "Book follow-up" : "Book appointment") : mode === "reschedule" ? "Reschedule appointment" : "Edit visit";

  return (
    <dialog
      ref={ref}
      aria-labelledby="appointment-drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-lg border-l border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/40"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) submit();
        }}
        className="flex min-h-full flex-col"
      >
        <header className="border-b border-slate-200 px-6 py-4">
          <h2 id="appointment-drawer-title" className="text-lg font-semibold">
            {title}
          </h2>
          {appointment && (
            <p className="text-sm text-slate-600">
              {appointment.patient.name} · <span className="font-mono text-xs">{appointment.patient.mrn}</span>
              {mode === "details" && ` · ${formatTime(appointment.startTime, appointment.timeZone)}, already checked in`}
            </p>
          )}
        </header>

        <div className="flex-1 space-y-4 px-6 py-5">
          {errors.form && <Notice tone="error">{errors.form}</Notice>}
          {!appointment && <PatientPicker selected={patient} error={errors.patientId} onSelect={setPatient} />}
          {mode === "reschedule" && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Provider"
                  placeholder="Choose…"
                  options={providerOptions.map(({ id, name }) => [id, name])}
                  {...field("providerId")}
                />
                <SelectField
                  label="Location"
                  placeholder="Choose…"
                  options={locationOptions.map(({ id, name }) => [id, name])}
                  {...field("locationId")}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <InputField label="Date" type="date" required {...field("date")} />
                <InputField label="Start time" type="time" required {...field("time")} />
                <SelectField
                  label="Duration"
                  options={durations.map((minutes) => [String(minutes), `${minutes} min`])}
                  {...field("durationMinutes")}
                />
              </div>
              <ProviderHours
                shifts={shifts}
                provider={providerOptions.find(({ id }) => id === values.providerId)}
                location={locationOptions.find(({ id }) => id === values.locationId)}
                date={values.date}
              />
              <SelectField
                label="Visit type"
                placeholder="Choose…"
                options={Object.entries(VISIT_TYPE_LABELS)}
                {...field("visitType")}
              />
            </>
          )}
          {isTelehealth ? (
            <p className="text-xs text-slate-600">
              Telehealth visits don&apos;t use a room.
              {!appointment && " This one starts as Pending Eligibility."}
            </p>
          ) : (
            <SelectField
              label={appointment && ROOMED.includes(appointment.status) ? "Room" : "Planned room"}
              required={false}
              placeholder={
                roomNumber && !roomId ? `${roomNumber} (typed earlier)` : "None. The room is chosen when the patient is roomed."
              }
              options={roomOptions}
              {...field("roomId")}
            />
          )}
          <InputField label="Reason for visit" required maxLength={500} {...field("reasonForVisit")} />
          <div role="status">
            {warnings.length > 0 && (
              <ul className="space-y-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {warnings.map((warning) => (
                  <li key={warning}>⚠ {warning} You can still save.</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-6 py-4">
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {pending ? "Saving…" : appointment ? "Save Changes" : "Book Appointment"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

type FieldProps = {
  name: string;
  label: string;
  value: string;
  error?: string;
  required?: boolean;
  onChange: (value: string) => void;
};

function Labelled({ name, label, error, required, children }: Omit<FieldProps, "value" | "onChange"> & { children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={`appointment-${name}`} className="text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {children}
      {error && (
        <p id={`appointment-${name}-error`} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const describe = (name: string, error?: string) => ({
  id: `appointment-${name}`,
  name,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `appointment-${name}-error` : undefined,
  className: INPUT_CLASS,
});

function InputField({
  type = "text",
  maxLength,
  placeholder,
  ...props
}: FieldProps & { type?: string; maxLength?: number; placeholder?: string }) {
  const { name, value, error, onChange } = props;
  return (
    <Labelled {...props}>
      <input
        {...describe(name, error)}
        type={type}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Labelled>
  );
}

function SelectField({ options, placeholder, ...props }: FieldProps & { options: [string, string][]; placeholder?: string }) {
  const { name, value, error, onChange, required = true } = props;
  return (
    <Labelled {...props} required={required}>
      <select {...describe(name, error)} value={value} onChange={(event) => onChange(event.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </Labelled>
  );
}
