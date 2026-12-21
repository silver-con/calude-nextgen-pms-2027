"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Going back shows the page as it was left, so a claim that was just billed or
 * paid would look unchanged. Effects run again when the page is shown again;
 * that is when this reloads it. Use only on pages that do not record a VIEW.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) router.refresh();
    shown.current = true;
  }, [router]);
  return null;
}
