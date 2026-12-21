import type { AppointmentStatus } from "@/app/generated/prisma/enums";
import { STATUS_CLASS, STATUS_LABELS } from "@/src/lib/appointment-format";
import { Badge } from "../clinical/ui";

export function StatusPill({ status }: { status: AppointmentStatus }) {
  return (
    <Badge className={STATUS_CLASS[status]}>
      <span className="font-semibold whitespace-nowrap">{STATUS_LABELS[status]}</span>
    </Badge>
  );
}
