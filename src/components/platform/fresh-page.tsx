"use client";

import { useEffect } from "react";

/**
 * Reloads once when the user got here from another page of the app. Next.js
 * keeps earlier pages in memory, and staff of a suspended clinic must not be
 * able to go back to a patient's chart.
 */
export function FreshPage() {
  useEffect(() => {
    const [entry] = performance.getEntriesByType("navigation");
    if (entry && new URL(entry.name).pathname !== window.location.pathname) window.location.reload();
  }, []);
  return null;
}
