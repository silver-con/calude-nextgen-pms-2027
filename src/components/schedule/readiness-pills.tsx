import { type AppointmentItem, CLOSED_STATUSES, IN_CLINIC, TONES } from "@/src/lib/appointment-format";
import { formatCents } from "@/src/lib/billing-format";
import { Badge } from "../clinical/ui";

/** "$30 Copay", with cents only when there are some. */
const copayText = (cents: number) => (cents === 0 ? "No Copay" : `${formatCents(cents).replace(/\.00$/, "")} Copay`);

/** What is ready and what is missing, so it can be sorted out before the patient reaches the window. */
export function ReadinessPills({ appointment }: { appointment: AppointmentItem }) {
  const { status, eligibilityStatus, eligibility, paidCents, copayDueCents, readiness } = appointment;
  const cancelled = status === "CANCELLED" || status === "NO_SHOW";
  const open = !CLOSED_STATUSES.includes(status);
  const beforeVisit = open && !IN_CLINIC.includes(status);
  const copay = eligibility?.expectedCopayCents ?? null;

  const pills: { text: string; tone: string; hint?: string }[] = [];
  if (eligibilityStatus === "VERIFIED") {
    pills.push({
      text: `✓ Verified${copay === null ? "" : ` · ${copayText(copay)}`}`,
      tone: TONES.emerald,
      hint: eligibility?.sandboxTrace ? `Simulated check, ${eligibility.sandboxTrace}. No payer was contacted.` : undefined,
    });
  } else if (eligibilityStatus === "SELF_PAY") pills.push({ text: "Self-Pay", tone: TONES.slate });
  // Pending Eligibility is already the status of a new telehealth visit.
  else if (beforeVisit && status !== "PENDING_ELIGIBILITY") pills.push({ text: "⚠ Eligibility Pending", tone: TONES.amber });

  if (paidCents > 0) pills.push({ text: `✓ Paid ${formatCents(paidCents)}`, tone: TONES.emerald });
  if (copayDueCents > 0 && !cancelled) {
    pills.push({
      text: eligibilityStatus === "SELF_PAY" ? `${formatCents(copayDueCents)} Due` : `Copay ${formatCents(copayDueCents)} Due`,
      tone: TONES.amber,
    });
  }
  if (readiness.pastBalanceCents > 0 && !cancelled) {
    pills.push({ text: `Past Balance ${formatCents(readiness.pastBalanceCents)}`, tone: TONES.red });
  }
  if (open && readiness.missingCard && eligibilityStatus !== "SELF_PAY") {
    pills.push({ text: "Missing Insurance Card", tone: TONES.amber });
  }
  if (open && readiness.priorAuthPending) pills.push({ text: "Pre-Auth Pending", tone: TONES.amber });

  if (pills.length === 0) return null;
  return (
    <ul aria-label="Visit readiness" className="mt-2 flex flex-wrap gap-1.5">
      {pills.map(({ text, tone, hint }) => (
        <li key={text} title={hint}>
          <Badge className={tone}>
            <span className="font-semibold">{text}</span>
            {hint && <span className="sr-only"> ({hint})</span>}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
