"use client";

import { useState } from "react";
import { setClinicActiveAction } from "@/app/(app)/platform-admin/actions";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { SmallButton, useClinicalChange } from "../clinical/ui";

/** Suspends a clinic after a confirmation, or activates it again. */
export function StatusButton({ clinicId, name, isActive }: { clinicId: string; name: string; isActive: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const { pending, run, message } = useClinicalChange<null>(() => {});
  const save = (next: boolean) => run(() => setClinicActiveAction(clinicId, next));

  return (
    <>
      <SmallButton
        tone={isActive ? "danger" : "default"}
        disabled={pending}
        onClick={() => (isActive ? setConfirming(true) : save(true))}
      >
        {isActive ? "Suspend" : "Activate"}
        <span className="sr-only"> {name}</span>
      </SmallButton>
      {message && (
        <span role="alert" className="text-xs text-red-700">
          {message.text}
        </span>
      )}
      {confirming && (
        <ConfirmDialog
          title={`Suspend ${name}?`}
          confirmLabel="Suspend Clinic"
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            save(false);
          }}
        >
          <p className="whitespace-normal">
            All of its staff are blocked from the app right away, and unsaved work is lost. Its data is kept, and you can
            activate the clinic again at any time.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
