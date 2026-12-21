import { Fragment } from "react";
import { formatDateTime } from "@/src/lib/clinical-format";
import { isCritical, type LabResultRow, type ResultWithHistory } from "@/src/lib/lab-format";
import { SmallButton } from "../clinical/ui";
import { FlagBadge } from "./lab-badges";

/** One panel's results. Corrected values stay underneath the current one, struck through. */
export function ResultsTable({
  label,
  results,
  timeZone,
  onCorrect,
  correctingId,
  correctionForm,
}: {
  label: string;
  results: ResultWithHistory[];
  timeZone: string;
  /** Absent when the user or the order's status doesn't allow corrections. */
  onCorrect?: (result: LabResultRow) => void;
  correctingId: string | null;
  correctionForm: React.ReactNode;
}) {
  const headings = ["Analyte", "Value", "Unit", "Reference range", "Flag"];
  return (
    <div className="mt-2 overflow-x-auto">
      <table aria-label={`${label} results`} className="w-full min-w-[36rem] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-500">
            {headings.map((heading) => (
              <th key={heading} scope="col" className="py-1.5 pr-3 font-medium">
                {heading}
              </th>
            ))}
            {onCorrect && (
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <Fragment key={result.id}>
              <tr className={`align-top ${result.earlier.length > 0 ? "" : "border-b border-slate-100"}`}>
                <th scope="row" className="py-2 pr-3 font-medium text-slate-900">
                  {result.analyteName}
                  {result.notes && <span className="block text-xs font-normal text-slate-600">{result.notes}</span>}
                </th>
                <td className={`py-2 pr-3 font-semibold ${isCritical(result.abnormalFlag) ? "text-red-700" : "text-slate-900"}`}>
                  {result.resultValue}
                  {result.earlier.length > 0 && (
                    <span className="block text-xs font-medium text-sky-800">
                      Corrected {formatDateTime(result.createdAt, timeZone)} by {result.recordedBy}
                    </span>
                  )}
                </td>
                <td className="py-2 pr-3 text-slate-700">{result.unit ?? "—"}</td>
                <td className="py-2 pr-3 text-slate-700">{result.referenceRange ?? "—"}</td>
                <td className="py-2 pr-3">
                  <FlagBadge flag={result.abnormalFlag} />
                </td>
                {onCorrect && (
                  <td className="py-2 text-right whitespace-nowrap">
                    <SmallButton disabled={correctingId !== null} onClick={() => onCorrect(result)}>
                      Correct Value<span className="sr-only"> for {result.analyteName}</span>
                    </SmallButton>
                  </td>
                )}
              </tr>
              {result.earlier.map((old, index) => (
                <tr
                  key={old.id}
                  className={`align-top text-xs text-slate-500 ${index === result.earlier.length - 1 ? "border-b border-slate-100" : ""}`}
                >
                  <td className="pb-2 pl-3">
                    ↳ {old.replacesResultId ? "Earlier correction" : "Original value"}
                    <span className="block">
                      Reported {formatDateTime(old.resultedAt, timeZone)}, entered by {old.recordedBy}
                    </span>
                    {old.notes && <span className="block">{old.notes}</span>}
                  </td>
                  <td className="pr-3 pb-2">
                    <s>{old.resultValue}</s>
                  </td>
                  <td className="pr-3 pb-2">
                    <s>{old.unit}</s>
                  </td>
                  <td className="pr-3 pb-2">
                    <s>{old.referenceRange}</s>
                  </td>
                  <td className="pr-3 pb-2">
                    <s className="uppercase">{old.abnormalFlag.replace("_", " ")}</s>
                  </td>
                  {onCorrect && <td />}
                </tr>
              ))}
              {correctingId === result.id && (
                <tr>
                  <td colSpan={onCorrect ? 6 : 5} className="py-2">
                    {correctionForm}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
