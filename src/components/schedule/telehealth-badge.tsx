import { TONES } from "@/src/lib/appointment-format";
import { Badge } from "../clinical/ui";

/** Solid indigo, so telehealth visits stand out from every status pill. */
export function TelehealthBadge() {
  return (
    <Badge className={TONES.indigoSolid}>
      <span className="font-semibold tracking-wide">TELEHEALTH</span>
    </Badge>
  );
}
