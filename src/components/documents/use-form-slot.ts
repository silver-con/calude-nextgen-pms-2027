"use client";

import { useState } from "react";
import { useLeaveWarning } from "../labs/use-lab-save";

const LEAVE_MESSAGE = "This form has unsaved changes. Leave without saving?";

/** Keeps one form open at a time in a section, and warns before typed text is lost. */
export function useFormSlot() {
  const [open, setOpen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty, LEAVE_MESSAGE);

  /** After a save. */
  function close() {
    setDirty(false);
    setOpen(null);
  }
  function show(key: string | null) {
    if (dirty && !window.confirm(LEAVE_MESSAGE)) return;
    setDirty(false);
    setOpen(key);
  }
  /** Typing in the Remove dialog also gets here, when no form is open. */
  function markDirty() {
    if (open !== null) setDirty(true);
  }
  return { open, show, close, markDirty };
}
