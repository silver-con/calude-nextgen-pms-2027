"use client";

import { useEffect, useState, useTransition } from "react";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import type { LabOrderItem } from "@/src/lib/lab-format";

export type OnSaved = (order: LabOrderItem, notice?: string) => void;

/** Runs one save at a time and keeps its field errors. */
export function useLabSave(onSaved: OnSaved) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<ClinicalErrors>({});

  function save(action: () => Promise<ActionResult<LabOrderItem>>) {
    startTransition(async () => {
      let result: ActionResult<LabOrderItem>;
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

export const LEAVE_MESSAGE = "This lab order has unsaved changes. Leave without saving?";

/** Asks before a link or tab close would drop unsaved edits. */
export function useLeaveWarning(active: boolean, message = LEAVE_MESSAGE) {
  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    // Capture runs before the link's own handler.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active, message]);
}
