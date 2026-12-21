// Labels, badge styles and plain data shapes for the Documents tab. Safe to
// import from client components: no database access here.
import type { DocumentCategory, PriorAuthorizationStatus } from "@/app/generated/prisma/enums";
import type { CodeSuggestion } from "./lab-format";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
export const FILE_TOO_LARGE = "The file is larger than 25 MB. Choose a smaller file.";

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  INSURANCE_CARD: "Insurance Card",
  REFERRAL: "Referral",
  IMAGING_REPORT: "Imaging Report",
  EXTERNAL_LAB: "External Lab",
  CONSENT_FORM: "Consent Form",
  OTHER: "Other",
};

export const CATEGORY_CLASS: Record<DocumentCategory, string> = {
  INSURANCE_CARD: "bg-sky-50 text-sky-800",
  REFERRAL: "bg-indigo-50 text-indigo-800",
  IMAGING_REPORT: "bg-purple-50 text-purple-800",
  EXTERNAL_LAB: "bg-teal-50 text-teal-800",
  CONSENT_FORM: "bg-rose-50 text-rose-800",
  OTHER: "bg-slate-100 text-slate-700",
};

export const AUTH_STATUS_LABELS: Record<PriorAuthorizationStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  PENDING_INFO: "Pending Info",
  APPROVED: "Approved",
  DENIED: "Denied",
  EXPIRED: "Expired",
};

export const AUTH_STATUS_CLASS: Record<PriorAuthorizationStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  SUBMITTED: "bg-blue-100 text-blue-800",
  PENDING_INFO: "bg-amber-100 text-amber-900",
  APPROVED: "bg-emerald-100 text-emerald-800",
  DENIED: "bg-red-100 text-red-800",
  EXPIRED: "bg-orange-100 text-orange-900",
};

const TYPE_LABELS: Record<string, string> = { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG" };

export const fileTypeLabel = (mimeType: string) => TYPE_LABELS[mimeType] ?? mimeType;

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Data sent to the browser ───────────────────────────────
// Dates are YYYY-MM-DD, times are ISO strings.

export type DocumentItem = {
  id: string;
  title: string;
  category: DocumentCategory;
  documentDate: string;
  notes: string | null;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedBy: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  updatedAt: string;
};

export type PriorAuthItem = {
  id: string;
  status: PriorAuthorizationStatus;
  patientInsuranceId: string | null;
  orderingProvider: { id: string; name: string };
  serviceDescription: string;
  /** As stored: "97110, 97140". */
  cptCodes: string | null;
  icd10Codes: string;
  payerName: string;
  authNumber: string | null;
  referenceNumber: string | null;
  submittedAt: string | null;
  decisionDate: string | null;
  effectiveDate: string | null;
  expirationDate: string | null;
  approvedUnits: number | null;
  usedUnits: number;
  denialReason: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type PriorAuthOptions = {
  providers: { id: string; name: string }[];
  defaultProviderId: string;
  policies: { id: string; label: string }[];
  suggestions: CodeSuggestion[];
};

/** Which buttons the Documents tab shows. The server checks again on every save. */
export type DocumentAccess = { canView: boolean; canEdit: boolean; canReview: boolean; canManageAuths: boolean };

/**
 * An approval past its last day counts as expired. Nothing in the database
 * changes when that day passes, so always read the status through here.
 */
export function effectiveStatus(
  auth: Pick<PriorAuthItem, "status" | "expirationDate">,
  today: string,
): PriorAuthorizationStatus {
  return auth.status === "APPROVED" && auth.expirationDate !== null && auth.expirationDate < today ? "EXPIRED" : auth.status;
}

/** Why a unit can't be used today, or null if it can. */
export function unitBlock(
  auth: Pick<PriorAuthItem, "status" | "effectiveDate" | "expirationDate" | "approvedUnits" | "usedUnits">,
  today: string,
): string | null {
  const status = effectiveStatus(auth, today);
  if (status === "EXPIRED") return "This authorization has expired.";
  if (status !== "APPROVED") return "Only an approved authorization has units to use.";
  if (auth.effectiveDate !== null && auth.effectiveDate > today) return "This authorization is not valid yet.";
  if (auth.approvedUnits !== null && auth.usedUnits >= auth.approvedUnits) return "All approved units are used.";
  return null;
}
