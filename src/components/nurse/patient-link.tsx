import Link from "next/link";

/** The Clinical Profile, where vitals, allergies and medications are recorded. */
export function PatientLink({ patient, canOpen }: { patient: { id: string; name: string }; canOpen: boolean }) {
  if (!canOpen) return <span className="font-medium text-slate-900">{patient.name}</span>;
  return (
    // No prefetch: opening a chart is an audited VIEW.
    <Link
      href={`/patients/${patient.id}/clinical`}
      prefetch={false}
      className="font-medium text-teal-800 hover:underline"
    >
      {patient.name}
    </Link>
  );
}
