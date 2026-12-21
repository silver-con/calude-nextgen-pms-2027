"use client";

import { useRouter } from "next/navigation";
import { useAutoRefresh } from "../use-auto-refresh";

/** Keeps the dashboard current. Safe because loading the dashboard records no VIEW. */
export function AutoRefresh() {
  const router = useRouter();
  useAutoRefresh(() => router.refresh());
  return null;
}
