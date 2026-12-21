"use client";

import { useEffect, useEffectEvent, useRef } from "react";

const INTERVAL_MS = 30_000;

/**
 * Calls `refresh` every 30 seconds while the page is on screen, and right away
 * when the user comes back to it. Never use it for a load that records a VIEW.
 */
export function useAutoRefresh(refresh: () => void, enabled = true) {
  const onRefresh = useEffectEvent(refresh);
  const shown = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const run = () => {
      last = Date.now();
      onRefresh();
    };
    // Next.js keeps left pages alive and runs effects again when they return.
    if (shown.current) run();
    shown.current = true;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= INTERVAL_MS) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);
}
