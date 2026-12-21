import { Badge } from "../clinical/ui";

/** Solid indigo, so telehealth visits stand out from every status pill. */
export function TelehealthBadge() {
  return (
    <Badge className="bg-indigo-700 text-white">
      <span className="font-semibold tracking-wide">TELEHEALTH</span>
    </Badge>
  );
}
