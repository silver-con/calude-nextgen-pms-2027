"use client";

import { createContext, useContext, useState } from "react";
import type { ClinicalProfileData } from "@/src/lib/clinical-format";

type ClinicalProfileContextValue = {
  profile: ClinicalProfileData;
  update: (patch: Partial<ClinicalProfileData>) => void;
};

const ClinicalProfileContext = createContext<ClinicalProfileContextValue | null>(null);

/**
 * Holds the Clinical Profile on the page. Saves return fresh data that replaces
 * a section here, so the cards and the alert strip update without reloading
 * the page (a reload would record a second VIEW in the audit log).
 */
export function ClinicalProfileProvider({
  initial,
  children,
}: {
  initial: ClinicalProfileData;
  children: React.ReactNode;
}) {
  const [profile, setProfile] = useState(initial);
  const update = (patch: Partial<ClinicalProfileData>) => setProfile((current) => ({ ...current, ...patch }));
  return <ClinicalProfileContext value={{ profile, update }}>{children}</ClinicalProfileContext>;
}

/** The live profile, or null outside the Clinical Profile page. */
export function useOptionalClinicalProfile() {
  return useContext(ClinicalProfileContext);
}

export function useClinicalProfile() {
  const value = useContext(ClinicalProfileContext);
  if (!value) throw new Error("useClinicalProfile must be used inside ClinicalProfileProvider.");
  return value;
}
