"use client";

import { useState, useTransition } from "react";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import type { RxSaved } from "@/src/lib/rx-format";

export type OnRxSaved = (saved: RxSaved, notice?: string) => void;

/** Runs one save at a time and keeps its field errors. */
export function useRxSave() {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<ClinicalErrors>({});

  function save(action: () => Promise<ActionResult<RxSaved>>, onSaved: OnRxSaved) {
    startTransition(async () => {
      let result: ActionResult<RxSaved>;
      try {
        result = await action();
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      setErrors(result.ok ? {} : result.errors);
      if (result.ok) onSaved(result.data, result.notice);
    });
  }

  return { pending, errors, setErrors, save };
}

export const LEAVE_RX_MESSAGE = "This prescription has unsaved changes. Leave without saving?";
