"use client";

import { useState, useTransition } from "react";
import { switchToClinic } from "@/src/lib/dev-actions";
import { SmallButton } from "../clinical/ui";

/** Development only: opens the app as this clinic's Clinic Admin. */
export function SwitchButton({ clinicId, name }: { clinicId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await switchToClinic(clinicId);
        // A full page load, so nothing from the previous clinic stays in the browser.
        if (result.ok) window.location.assign(result.href);
        else setError(result.error);
      } catch {
        setError("Couldn't switch.");
      }
    });
  }

  return (
    <>
      <SmallButton onClick={run} disabled={pending}>
        {pending ? "Switching…" : "Switch"}
        <span className="sr-only"> to {name}</span>
        <span className="ml-1 rounded bg-amber-400 px-1 text-[10px] font-semibold text-slate-900">DEV</span>
      </SmallButton>
      {error && (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      )}
    </>
  );
}
