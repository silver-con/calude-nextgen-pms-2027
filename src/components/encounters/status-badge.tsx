import type { EncounterStatus } from "@/app/generated/prisma/enums";
import { ENCOUNTER_STATUS_CLASS } from "@/src/lib/encounter-format";
import { Badge } from "../clinical/ui";

export function StatusBadge({ status }: { status: EncounterStatus }) {
  return (
    <Badge className={ENCOUNTER_STATUS_CLASS[status]}>
      <span className="font-semibold tracking-wide">{status}</span>
    </Badge>
  );
}
