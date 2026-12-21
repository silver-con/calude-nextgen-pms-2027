import type { SuperbillStatus } from "@/app/generated/prisma/enums";
import { CLAIM_STATUS_CLASS, CLAIM_STATUS_LABELS } from "@/src/lib/billing-format";
import { Badge } from "../clinical/ui";

export function ClaimStatusPill({ status }: { status: SuperbillStatus }) {
  return (
    <Badge className={`whitespace-nowrap ${CLAIM_STATUS_CLASS[status]}`}>
      <span className="font-semibold">{CLAIM_STATUS_LABELS[status]}</span>
    </Badge>
  );
}
