"use client";

import { useState } from "react";
import { addFeeAction, updateFeeAction } from "@/app/(app)/billing/actions";
import { centsToInput, type FeeItem, formatCents } from "@/src/lib/billing-format";
import { AddButton, Badge, InlineForm, Input, Notice, Select, SmallButton } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";

/** The clinic's standard fees, with search and inline add and edit forms. */
export function FeeScheduleTable({ initial }: { initial: FeeItem[] }) {
  const [fees, setFees] = useState(initial);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const term = q.trim().toLowerCase();
  const shown = fees.filter(
    ({ cptCode, description }) => cptCode.toLowerCase().startsWith(term) || description.toLowerCase().includes(term),
  );

  function onSaved(next: FeeItem[], text?: string) {
    setFees(next);
    setOpen(null);
    setNotice(text ?? null);
  }
  function show(form: string | null) {
    setOpen(form);
    setNotice(null);
  }

  return (
    <>
      <p className="mb-4 text-sm text-slate-600">
        New superbills take their prices from here. Changing a fee never alters an existing claim.
      </p>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <label className="w-full text-xs font-medium text-slate-700 sm:max-w-sm">
          Search code or description
          <input type="search" value={q} onChange={(event) => setQ(event.target.value)} className={INPUT_CLASS} />
        </label>
        {open !== "new" && <AddButton onClick={() => show("new")}>Add Fee</AddButton>}
      </div>
      {notice && <Notice tone="info">{notice}</Notice>}
      {open === "new" && (
        <InlineForm
          id="fee-new"
          title="Add Fee"
          submitLabel="Add Fee"
          action={addFeeAction}
          onSaved={onSaved}
          onCancel={() => show(null)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-[7rem_8rem_1fr_8rem]">
              <Input {...field} name="cptCode" label="CPT / HCPCS" required maxLength={5} placeholder="99213" autoComplete="off" />
              <Input {...field} name="modifier" label="Modifier" maxLength={2} placeholder="Optional" autoComplete="off" />
              <Input {...field} name="description" label="Description" required maxLength={300} autoComplete="off" />
              <Input {...field} name="fee" label="Fee ($)" required inputMode="decimal" placeholder="115.00" maxLength={14} autoComplete="off" />
            </div>
          )}
        </InlineForm>
      )}
      <div className="relative overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-2xl text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Code</th>
              <th className="px-4 py-2.5 font-medium">Modifier</th>
              <th className="px-4 py-2.5 font-medium">Description</th>
              <th className="px-4 py-2.5 text-right font-medium">Standard fee</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-600">
                  {fees.length === 0 ? "No fees yet." : "No fees match this search."}
                </td>
              </tr>
            )}
            {shown.map((fee) =>
              open === fee.id ? (
                <tr key={fee.id}>
                  <td colSpan={6} className="px-4 pt-4">
                    <InlineForm
                      id={`fee-${fee.id}`}
                      title={`Edit ${fee.cptCode}${fee.modifier ? `-${fee.modifier}` : ""}`}
                      submitLabel="Save Fee"
                      action={(formData) => updateFeeAction(fee.id, fee.updatedAt, formData)}
                      onSaved={onSaved}
                      onCancel={() => show(null)}
                    >
                      {(field) => (
                        <div className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem]">
                          <Input {...field} name="description" label="Description" required maxLength={300} defaultValue={fee.description} />
                          <Input
                            {...field}
                            name="fee"
                            label="Fee ($)"
                            required
                            inputMode="decimal"
                            maxLength={14}
                            defaultValue={centsToInput(fee.standardFeeCents)}
                          />
                          <Select
                            {...field}
                            name="isActive"
                            label="Status"
                            options={{ yes: "Active", no: "Inactive" }}
                            defaultValue={fee.isActive ? "yes" : "no"}
                          />
                        </div>
                      )}
                    </InlineForm>
                  </td>
                </tr>
              ) : (
                <tr key={fee.id} className={fee.isActive ? "hover:bg-slate-50" : "text-slate-500"}>
                  <td className="px-4 py-3 font-mono font-medium">{fee.cptCode}</td>
                  <td className="px-4 py-3 font-mono">{fee.modifier ?? "—"}</td>
                  <td className="px-4 py-3">{fee.description}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCents(fee.standardFeeCents)}</td>
                  <td className="px-4 py-3">
                    <Badge className={fee.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}>
                      {fee.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <SmallButton onClick={() => show(fee.id)}>
                      Edit<span className="sr-only"> {fee.cptCode}</span>
                    </SmallButton>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
