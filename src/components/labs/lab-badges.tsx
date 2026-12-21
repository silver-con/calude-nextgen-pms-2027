import type { LabAbnormalFlag, LabOrderPriority, LabOrderStatus } from "@/app/generated/prisma/enums";
import {
  currentResults,
  FLAG_CLASS,
  FLAG_LABELS,
  isCritical,
  LAB_STATUS_CLASS,
  LAB_STATUS_LABELS,
  type LabOrderItem,
  PRIORITY_CLASS,
  PRIORITY_LABELS,
} from "@/src/lib/lab-format";
import { Badge } from "../clinical/ui";

export function PriorityBadge({ priority }: { priority: LabOrderPriority }) {
  return <Badge className={`uppercase ${PRIORITY_CLASS[priority]}`}>{PRIORITY_LABELS[priority]}</Badge>;
}

export function LabStatusBadge({ status }: { status: LabOrderStatus }) {
  return <Badge className={LAB_STATUS_CLASS[status]}>{LAB_STATUS_LABELS[status]}</Badge>;
}

export function FlagBadge({ flag }: { flag: LabAbnormalFlag }) {
  return <Badge className={`whitespace-nowrap uppercase ${FLAG_CLASS[flag]}`}>{FLAG_LABELS[flag]}</Badge>;
}

/** Shown when any current result is not NORMAL. Values that were corrected don't count. */
export function AbnormalBadge({ order }: { order: LabOrderItem }) {
  const flags = currentResults(order.results).map(({ abnormalFlag }) => abnormalFlag);
  if (flags.every((flag) => flag === "NORMAL")) return null;
  return (
    <Badge className={flags.some(isCritical) ? "bg-red-700 font-bold text-white" : "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200"}>
      ⚠ Abnormal Results
    </Badge>
  );
}
