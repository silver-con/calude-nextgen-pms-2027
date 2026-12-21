"use client";

import { useState, useTransition } from "react";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";

/** Runs a form's save and keeps its messages. A failed save leaves the fields as typed. */
export function useFormSave<T>(action: (formData: FormData) => Promise<ActionResult<T>>, onSaved?: (data: T) => void) {
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      let result: ActionResult<T>;
      try {
        result = await action(formData);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      setErrors(result.ok ? {} : result.errors);
      setNotice(result.ok ? (result.notice ?? null) : null);
      if (result.ok) onSaved?.(result.data);
    });
  }
  return { errors, notice, pending, onSubmit };
}
