"use client";

import { useEffect, useState, useTransition } from "react";
import { revealSsn } from "@/app/(app)/patients/actions";

const SHOW_FOR_MS = 30_000;

/** Masked SSN with a Reveal button. Each reveal is audited on the server. */
export function SsnReveal({ patientId, hasSsn }: { patientId: string; hasSsn: boolean }) {
  const [last4, setLast4] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!last4) return;
    const timer = setTimeout(() => setLast4(null), SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [last4]);

  if (!hasSsn) return <span className="text-slate-400">Not on file</span>;

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono tabular-nums" aria-live="polite">
        ***-**-{last4 ?? "••••"}
      </span>
      {last4 ? (
        <button type="button" onClick={() => setLast4(null)} className="text-xs font-medium text-teal-700 hover:underline">
          Hide
        </button>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await revealSsn(patientId);
              if (result.ok) setLast4(result.last4);
              else setError(result.error);
            })
          }
          className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {pending ? "Revealing…" : "Reveal"}
        </button>
      )}
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
