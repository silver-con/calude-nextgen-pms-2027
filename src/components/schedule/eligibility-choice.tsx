import type { EligibilityStatus } from "@/app/generated/prisma/enums";
import { ELIGIBILITY_LABELS } from "@/src/lib/appointment-format";

const HINTS: Record<EligibilityStatus, string> = {
  VERIFIED: "I checked with the payer that coverage is active.",
  SELF_PAY: "The patient pays without insurance.",
};

/** Required, and never chosen in advance. */
export function EligibilityChoice({ error, defaultValue }: { error?: string; defaultValue?: string }) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-slate-700">
        Eligibility<span className="text-red-600"> *</span>
      </legend>
      <div className="mt-1.5 space-y-1.5">
        {(Object.keys(HINTS) as EligibilityStatus[]).map((value) => (
          <label key={value} className="flex items-start gap-2 text-sm text-slate-900">
            <input
              type="radio"
              name="eligibility"
              value={value}
              defaultChecked={defaultValue === value}
              className="mt-0.5 size-4 accent-teal-700"
            />
            <span>
              {ELIGIBILITY_LABELS[value]}
              <span className="block text-xs text-slate-600">{HINTS[value]}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
