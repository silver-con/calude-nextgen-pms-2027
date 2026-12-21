"use client";

import { useState } from "react";
import { postTransactionAction } from "@/app/(app)/billing/actions";
import type { BillingTransactionType } from "@/app/generated/prisma/enums";
import { type ClaimDetail, SOURCE_LABELS, SOURCES_FOR_TYPE, TRANSACTION_TYPE_LABELS } from "@/src/lib/billing-format";
import { InlineForm, Input, Select } from "../clinical/ui";

type Values = { form: string; values: Record<string, string>; errors: Record<string, string> };

export function TransactionForm({
  claim,
  today,
  onSaved,
  onCancel,
}: {
  claim: ClaimDetail;
  today: string;
  onSaved: (claim: ClaimDetail, notice?: string) => void;
  onCancel: () => void;
}) {
  return (
    <InlineForm
      id="post-transaction"
      title="Post Payment / Adjustment"
      submitLabel="Post Entry"
      action={(formData) => postTransactionAction(claim.id, claim.updatedAt, formData)}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(field) => <Fields field={field} claim={claim} today={today} />}
    </InlineForm>
  );
}

function Fields({ field, claim, today }: { field: Values; claim: ClaimDetail; today: string }) {
  const [type, setType] = useState((field.values.type || "PAYMENT") as BillingTransactionType);
  // Same limits as the server: insurance entries need a submitted, insured claim.
  const sources = SOURCES_FOR_TYPE[type].filter((source) => {
    if (source === "INSURANCE_PRIMARY") return claim.submittedAt !== null && !claim.isSelfPay;
    if (source === "INSURANCE_SECONDARY") return claim.submittedAt !== null && claim.secondary !== null;
    return true;
  });

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          {...field}
          name="type"
          label="Entry type"
          required
          options={TRANSACTION_TYPE_LABELS}
          defaultValue="PAYMENT"
          onChange={(value) => setType(value as BillingTransactionType)}
        />
        {/* A new type has other sources, so the select starts again. */}
        <Select
          key={type}
          {...field}
          name="source"
          label={type === "REFUND" ? "Refunded to" : "Source"}
          required
          options={Object.fromEntries(sources.map((source) => [source, SOURCE_LABELS[source]]))}
          values={sources.some((source) => source === field.values.source) ? field.values : {}}
          defaultValue={sources[0]}
        />
        <Input {...field} name="amount" label="Amount ($)" required inputMode="decimal" placeholder="39.60" maxLength={14} autoComplete="off" />
        <Input {...field} name="transactionDate" label="Check, ERA or payment date" required type="date" defaultValue={today} max={today} />
        <Input {...field} name="referenceNumber" label="Reference # (never a card number)" maxLength={100} autoComplete="off" className="sm:col-span-2" />
        <Input {...field} name="notes" label="Notes" maxLength={1000} autoComplete="off" className="sm:col-span-2" />
      </div>
      {claim.submittedAt === null && !claim.isSelfPay && (
        <p className="mt-2 text-xs text-slate-600">Insurance entries can be posted after the claim is submitted.</p>
      )}
    </>
  );
}
