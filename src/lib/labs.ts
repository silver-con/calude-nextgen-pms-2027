// Lab orders and results. Every query is limited to the session's organization
// and to one patient. Every change is saved in one transaction with its
// AuditLog rows, using the same patient lock and soap.edit check as the
// Clinical Profile. Results are never overwritten: a correction is a new row
// with replacesResultId. The page VIEW is recorded by getPatientChart.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, ClinicalInputError, diff, withPatientLock } from "./clinical";
import { checkHeader, EDIT_NOTES, getNoteAccess, listLocations, SIGN_NOTES } from "./encounters";
import {
  canCancel,
  canCollect,
  canCorrect,
  canEditCodes,
  canRecordResults,
  currentResults,
  type LabOrderItem,
  type OrderFormOptions,
} from "./lab-format";
import type { CorrectionInput, OrderInput, ResultInput, ResultsInput, TestInput } from "./lab-input";
import { listProviders } from "./patients";
import { type DbClient, prisma } from "./prisma";

const ORDER = "LabOrder";
const TEST = "LabOrderTest";
const RESULT = "LabResultItem";
const NOT_FOUND = "Lab order not found.";
const WRONG_STATUS = "This step isn't available for the order's current status.";
const STALE_MESSAGE =
  "Someone else changed this order after you opened it. Copy anything you need, then reload the page to see the latest version.";

type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;
const rowKey = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });

/**
 * Same rules as SOAP notes: viewing needs patient.view and soap.view, changes
 * also need soap.edit, and signing off also needs rx.prescribe.
 */
export const getLabAccess = getNoteAccess;

// ─── Loading ────────────────────────────────────────────────

const name = { select: { firstName: true, lastName: true } } as const;

const orderSelect = (organizationId: string) => {
  const live = { organizationId, deletedAt: null };
  const oldestFirst: Prisma.SortOrder = "asc";
  return {
    id: true,
    orderNumber: true,
    performingLabName: true,
    priority: true,
    clinicalNotes: true,
    status: true,
    createdAt: true,
    orderedAt: true,
    collectedAt: true,
    cancellationReason: true,
    reviewedAt: true,
    reviewedByUserId: true,
    reviewNotes: true,
    updatedAt: true,
    createdBy: name,
    reviewedBy: name,
    orderingProvider: { select: { id: true, firstName: true, lastName: true } },
    location: { select: { id: true, name: true } },
    encounter: { select: { id: true, encounterDate: true, status: true } },
    tests: {
      where: live,
      orderBy: [{ createdAt: oldestFirst }, { id: oldestFirst }],
      select: { id: true, testCode: true, cptCode: true, testName: true, icd10Codes: true, specimenType: true },
    },
    results: {
      where: live,
      orderBy: [{ createdAt: oldestFirst }, { id: oldestFirst }],
      select: {
        id: true,
        labOrderTestId: true,
        analyteName: true,
        loincCode: true,
        resultValue: true,
        unit: true,
        referenceRange: true,
        abnormalFlag: true,
        resultedAt: true,
        notes: true,
        replacesResultId: true,
        createdAt: true,
        recordedBy: name,
      },
    },
  } satisfies Prisma.LabOrderSelect;
};

type OrderRow = Prisma.LabOrderGetPayload<{ select: ReturnType<typeof orderSelect> }>;

function toItem(order: OrderRow): LabOrderItem {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    performingLabName: order.performingLabName,
    priority: order.priority,
    clinicalNotes: order.clinicalNotes,
    status: order.status,
    cancellationReason: order.cancellationReason,
    reviewNotes: order.reviewNotes,
    location: order.location,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    orderedAt: isoOrNull(order.orderedAt),
    collectedAt: isoOrNull(order.collectedAt),
    reviewedAt: isoOrNull(order.reviewedAt),
    reviewedBy: order.reviewedBy && personName(order.reviewedBy),
    createdBy: personName(order.createdBy),
    orderingProvider: { id: order.orderingProvider.id, name: personName(order.orderingProvider) },
    encounter: order.encounter && { ...order.encounter, encounterDate: order.encounter.encounterDate.toISOString() },
    tests: order.tests.map((test) => ({ ...test, icd10Codes: test.icd10Codes.split(", ") })),
    results: order.results.map((result) => ({
      ...result,
      resultedAt: result.resultedAt.toISOString(),
      createdAt: result.createdAt.toISOString(),
      recordedBy: personName(result.recordedBy),
    })),
  };
}

/** The patient's orders, newest first. Drafts are only for people who can write them. */
export async function listLabOrders(
  organizationId: string,
  patientId: string,
  includeDrafts: boolean,
): Promise<LabOrderItem[]> {
  const orders = await prisma.labOrder.findMany({
    where: { organizationId, patientId, deletedAt: null, ...(includeDrafts ? {} : { status: { not: "DRAFT" } }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: orderSelect(organizationId),
  });
  return orders.map(toItem);
}

/** Choices for the order form, with the ICD-10 codes that can justify a test. */
export async function loadOrderFormOptions(
  session: Session,
  patientId: string,
  primaryProviderId: string | null,
): Promise<OrderFormOptions> {
  const { organizationId } = session;
  const live = { organizationId, deletedAt: null };
  const [providers, locations, visits, problems] = await Promise.all([
    listProviders(organizationId),
    listLocations(organizationId),
    prisma.encounter.findMany({
      where: { ...live, patientId },
      orderBy: [{ encounterDate: "desc" }, { id: "desc" }],
      select: {
        id: true,
        encounterDate: true,
        chiefComplaint: true,
        diagnoses: { where: live, orderBy: { sequence: "asc" }, select: { icd10Code: true, description: true } },
      },
    }),
    // Rule-out diagnoses are left out: outpatient claims can't use them as a reason.
    prisma.patientProblem.findMany({
      where: { ...live, patientId, status: { in: ["ACTIVE", "CHRONIC"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { icd10Code: true, description: true },
    }),
  ]);
  const defaultProvider = [session.userId, primaryProviderId].find((id) => providers.some((option) => option.id === id));
  return {
    providers,
    locations,
    visits: visits.map((visit) => ({ ...visit, encounterDate: visit.encounterDate.toISOString() })),
    problems,
    defaultProviderId: defaultProvider ?? "",
    defaultLocationId: locations.length === 1 ? locations[0].id : "",
  };
}

// ─── Saving ─────────────────────────────────────────────────

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
async function requireLabAccess(tx: Tx, session: Session, need: "edit" | "sign") {
  const access = getLabAccess(await getEffectivePermissions(session.userId, session.organizationId, tx));
  if (!access.canEdit) throw new ForbiddenError(EDIT_NOTES);
  if (need === "sign" && !access.canSign) throw new ForbiddenError(SIGN_NOTES);
}

async function loadRow(db: DbClient, organizationId: string, patientId: string, orderId: string): Promise<OrderRow> {
  const order = await db.labOrder.findFirst({
    where: { id: orderId, organizationId, patientId, deletedAt: null },
    select: orderSelect(organizationId),
  });
  if (!order) throw new ClinicalInputError(NOT_FOUND);
  return order;
}

/**
 * Locks the patient, checks the permission and that the order is the version
 * the user was looking at, runs `work`, and returns the fresh order. Always
 * moves updatedAt, so a new result or code also makes other open copies stale.
 */
async function changeOrder(
  session: Session,
  patientId: string,
  orderId: string,
  expectedUpdatedAt: string,
  need: "edit" | "sign",
  work: (tx: Tx, current: OrderRow) => Promise<void>,
): Promise<LabOrderItem> {
  const { organizationId } = session;
  return withPatientLock(session, patientId, async (tx) => {
    await requireLabAccess(tx, session, need);
    const current = await loadRow(tx, organizationId, patientId, orderId);
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
    await work(tx, current);
    // A cancelled order rejects every change except updatedAt.
    await tx.labOrder.update({ where: rowKey(organizationId, orderId), data: { updatedAt: new Date() } });
    return toItem(await loadRow(tx, organizationId, patientId, orderId));
  });
}

type StatusField =
  | "status"
  | "orderedAt"
  | "collectedAt"
  | "cancellationReason"
  | "reviewedAt"
  | "reviewedByUserId"
  | "reviewNotes";

/** Changes order columns and records an UPDATE with their before and after values. */
async function updateOrder(
  tx: Tx,
  session: Session,
  current: OrderRow,
  data: Partial<Pick<OrderRow, StatusField>>,
  context: Record<string, string> = {},
) {
  await tx.labOrder.update({ where: rowKey(session.organizationId, current.id), data });
  const plain = (value: Date | string | null | undefined) =>
    value instanceof Date ? value.toISOString() : (value ?? null);
  const keys = Object.keys(data) as StatusField[];
  const before = Object.fromEntries(keys.map((key) => [key, plain(current[key])]));
  const after = Object.fromEntries(keys.map((key) => [key, plain(data[key])]));
  const { changes } = diff(before, after);
  await audit(tx, session, "UPDATE", ORDER, current.id, { before: changes.before, after: { ...changes.after, ...context } });
}

export async function checkVisit(tx: Tx, organizationId: string, patientId: string, encounterId: string | null) {
  if (!encounterId) return;
  const visit = await tx.encounter.findFirst({
    where: { id: encounterId, organizationId, patientId, deletedAt: null },
    select: { id: true },
  });
  if (!visit) throw new ClinicalInputError("Choose a visit from the list.", "encounterId");
}

const testSnapshot = ({ testCode, cptCode, testName, specimenType, icd10Codes }: Omit<TestInput, "id">) => ({
  testCode,
  cptCode,
  testName,
  specimenType,
  icd10Codes,
});

/** Adds tests one at a time with distinct times, because they are listed by creation time. */
async function createTests(tx: Tx, organizationId: string, labOrderId: string, tests: TestInput[]) {
  const now = Date.now();
  for (const [index, test] of tests.entries()) {
    await tx.labOrderTest.create({
      data: { ...testSnapshot(test), organizationId, labOrderId, createdAt: new Date(now + index) },
    });
  }
}

async function placeOrder(tx: Tx, session: Session, patientId: string, orderId: string) {
  const current = await loadRow(tx, session.organizationId, patientId, orderId);
  await updateOrder(tx, session, current, { status: "ORDERED", orderedAt: new Date() });
}

/** Creates a draft with the next LAB- number, and places it if `place`. */
export async function createLabOrder(
  session: Session,
  patientId: string,
  { tests, ...header }: OrderInput,
  place: boolean,
): Promise<LabOrderItem> {
  const { organizationId, userId } = session;
  return withPatientLock(session, patientId, async (tx) => {
    await requireLabAccess(tx, session, "edit");
    await checkOrderHeader(tx, organizationId, patientId, header);
    if (tests.some(({ id }) => id !== null)) throw new ClinicalInputError(STALE_MESSAGE);

    const [{ lastValue }] = await tx.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO "OrganizationSequence" ("organizationId", "key", "lastValue", "updatedAt")
      VALUES (${organizationId}::uuid, 'LAB', 1001, now())
      ON CONFLICT ("organizationId", "key")
      DO UPDATE SET "lastValue" = "OrganizationSequence"."lastValue" + 1, "updatedAt" = now()
      RETURNING "lastValue"`;
    const orderNumber = `LAB-${String(lastValue).padStart(6, "0")}`;
    const { id } = await tx.labOrder.create({
      data: { ...header, organizationId, patientId, orderNumber, createdByUserId: userId },
      select: { id: true },
    });
    await createTests(tx, organizationId, id, tests);
    await audit(tx, session, "CREATE", ORDER, id, {
      before: null,
      after: { orderNumber, patientId, ...header, status: "DRAFT", tests: tests.map(testSnapshot) },
    });
    if (place) await placeOrder(tx, session, patientId, id);
    return toItem(await loadRow(tx, organizationId, patientId, id));
  });
}

async function checkOrderHeader(
  tx: Tx,
  organizationId: string,
  patientId: string,
  { locationId, orderingProviderId, encounterId }: Omit<OrderInput, "tests">,
  current?: OrderRow,
) {
  await checkHeader(
    tx,
    organizationId,
    { locationId, providerId: orderingProviderId },
    current && { locationId: current.location.id, providerId: current.orderingProvider.id },
  );
  if (encounterId !== (current?.encounter?.id ?? null)) await checkVisit(tx, organizationId, patientId, encounterId);
}

/** Saves a draft's header and tests, and places it if `place`. */
export async function saveLabDraft(
  session: Session,
  patientId: string,
  orderId: string,
  { tests, ...header }: OrderInput,
  expectedUpdatedAt: string,
  place: boolean,
): Promise<LabOrderItem> {
  const { organizationId } = session;
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (current.status !== "DRAFT") throw new ClinicalInputError("This order was already placed. Reload the page.");
    await checkOrderHeader(tx, organizationId, patientId, header, current);

    // Saved tests keep their code and name; only the codes and specimen can change.
    const saved = new Map(current.tests.map((test) => [test.id, test]));
    const next = tests.map((test) => {
      if (test.id === null) return test;
      const old = saved.get(test.id);
      if (!old) throw new ClinicalInputError(STALE_MESSAGE);
      return { ...old, specimenType: test.specimenType, icd10Codes: test.icd10Codes };
    });
    if (new Set(next.map(({ testCode }) => testCode)).size < next.length) {
      throw new ClinicalInputError("The same test is on this order twice.");
    }

    const { keys, changes } = diff(
      {
        performingLabName: current.performingLabName,
        priority: current.priority,
        orderingProviderId: current.orderingProvider.id,
        locationId: current.location.id,
        encounterId: current.encounter?.id ?? null,
        clinicalNotes: current.clinicalNotes,
        tests: current.tests.map(testSnapshot),
      },
      { ...header, tests: next.map(testSnapshot) },
    );
    if (keys.length > 0) {
      const kept = new Set(next.map(({ id }) => id));
      const removed = current.tests.filter(({ id }) => !kept.has(id)).map(({ id }) => id);
      if (removed.length > 0) {
        await tx.labOrderTest.updateMany({
          where: { organizationId, labOrderId: orderId, id: { in: removed } },
          data: { deletedAt: new Date() },
        });
      }
      for (const { id, specimenType, icd10Codes } of next) {
        if (id === null) continue;
        await tx.labOrderTest.update({ where: rowKey(organizationId, id), data: { specimenType, icd10Codes } });
      }
      await createTests(tx, organizationId, orderId, next.filter(({ id }) => id === null));
      await tx.labOrder.update({ where: rowKey(organizationId, orderId), data: header });
      await audit(tx, session, "UPDATE", ORDER, orderId, changes);
    }
    if (place) await placeOrder(tx, session, patientId, orderId);
  });
}

export async function markCollected(
  session: Session,
  patientId: string,
  orderId: string,
  expectedUpdatedAt: string,
  collectedAt: Date,
) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!canCollect(current.status)) throw new ClinicalInputError(WRONG_STATUS);
    await updateOrder(tx, session, current, { status: "SPECIMEN_COLLECTED", collectedAt });
  });
}

export async function cancelLabOrder(
  session: Session,
  patientId: string,
  orderId: string,
  expectedUpdatedAt: string,
  cancellationReason: string,
) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!canCancel(current.status) || current.results.length > 0) throw new ClinicalInputError(WRONG_STATUS);
    await updateOrder(tx, session, current, { status: "CANCELLED", cancellationReason });
  });
}

/** Changes a placed order's medical necessity codes. A draft's codes are saved with the draft. */
export async function updateTestCodes(
  session: Session,
  patientId: string,
  orderId: string,
  testId: string,
  expectedUpdatedAt: string,
  icd10Codes: string,
) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!canEditCodes(current.status)) throw new ClinicalInputError(WRONG_STATUS);
    const test = current.tests.find(({ id }) => id === testId);
    if (!test) throw new ClinicalInputError(STALE_MESSAGE);
    if (test.icd10Codes === icd10Codes) return;
    await tx.labOrderTest.update({ where: rowKey(session.organizationId, testId), data: { icd10Codes } });
    await audit(tx, session, "UPDATE", TEST, testId, {
      before: { icd10Codes: test.icd10Codes },
      after: { icd10Codes, labOrderId: orderId, orderNumber: current.orderNumber, testCode: test.testCode },
    });
  });
}

/** Allows for times entered in whole minutes. */
function checkResultTime(resultedAt: Date, current: OrderRow) {
  if (current.collectedAt && resultedAt.getTime() < current.collectedAt.getTime() - 60_000) {
    throw new ClinicalInputError("Result time can't be before the specimen was collected.", "resultedAt");
  }
}

/** Adds one result row with its CREATE entry. */
async function addResult(
  tx: Tx,
  session: Session,
  order: OrderRow,
  data: Omit<ResultInput, "labOrderTestId"> & { labOrderTestId: string | null; resultedAt: Date; replacesResultId: string | null },
  createdAt: Date,
  context: Record<string, string> = {},
) {
  const { id } = await tx.labResultItem.create({
    data: {
      ...data,
      organizationId: session.organizationId,
      labOrderId: order.id,
      recordedByUserId: session.userId,
      createdAt,
    },
    select: { id: true },
  });
  await audit(tx, session, "CREATE", RESULT, id, {
    before: null,
    after: {
      labOrderId: order.id,
      orderNumber: order.orderNumber,
      ...data,
      resultedAt: data.resultedAt.toISOString(),
      ...context,
    },
  });
}

/** Adds results, then moves the order to partial or final. Final results stay final. */
export async function recordResults(
  session: Session,
  patientId: string,
  orderId: string,
  expectedUpdatedAt: string,
  { rows, resultedAt, isFinal }: ResultsInput,
) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!canRecordResults(current.status)) throw new ClinicalInputError(WRONG_STATUS);
    checkResultTime(resultedAt, current);
    const testIds = new Set(current.tests.map(({ id }) => id));
    const analyteKey = (row: { labOrderTestId: string | null; analyteName: string }) =>
      `${row.labOrderTestId} ${row.analyteName.toLowerCase()}`;
    const entered = new Set(currentResults(toItem(current).results).map(analyteKey));
    for (const row of rows) {
      if (!testIds.has(row.labOrderTestId)) throw new ClinicalInputError(STALE_MESSAGE);
      if (entered.has(analyteKey(row))) {
        throw new ClinicalInputError(`${row.analyteName} already has a result on this test. Use Correct Value to change it.`);
      }
      entered.add(analyteKey(row));
    }

    const now = Date.now();
    for (const [index, row] of rows.entries()) {
      await addResult(tx, session, current, { ...row, resultedAt, replacesResultId: null }, new Date(now + index));
    }
    const status = isFinal || current.status === "FINAL_RESULTS" ? "FINAL_RESULTS" : "PARTIAL_RESULTS";
    if (status !== current.status) await updateOrder(tx, session, current, { status });
  });
}

export async function markResultsFinal(session: Session, patientId: string, orderId: string, expectedUpdatedAt: string) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (current.status !== "PARTIAL_RESULTS") throw new ClinicalInputError(WRONG_STATUS);
    await updateOrder(tx, session, current, { status: "FINAL_RESULTS" });
  });
}

/**
 * Adds a corrected value as a new row; the original stays. A reviewed order is
 * reopened first. The order row then loses its sign-off, so the UPDATE entry
 * keeps the earlier reviewer, time and notes.
 */
export async function correctResult(
  session: Session,
  patientId: string,
  orderId: string,
  resultId: string,
  expectedUpdatedAt: string,
  input: CorrectionInput,
) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!canCorrect(current.status)) throw new ClinicalInputError(WRONG_STATUS);
    const original = current.results.find(({ id }) => id === resultId);
    if (!original || current.results.some(({ replacesResultId }) => replacesResultId === resultId)) {
      throw new ClinicalInputError(STALE_MESSAGE);
    }
    checkResultTime(input.resultedAt, current);
    const { resultValue, unit, referenceRange, abnormalFlag } = input;
    const values = { resultValue, unit, referenceRange, abnormalFlag };
    if (diff({ ...original, resultedAt: null, createdAt: null, recordedBy: null }, values).keys.length === 0) {
      throw new ClinicalInputError("Nothing was changed. Edit the value, unit, range or flag first.");
    }

    if (current.status === "REVIEWED") {
      await updateOrder(
        tx,
        session,
        current,
        { status: "FINAL_RESULTS", reviewedAt: null, reviewedByUserId: null, reviewNotes: null },
        { reopenedToCorrectResultId: resultId },
      );
    }
    const { labOrderTestId, analyteName, loincCode } = original;
    await addResult(
      tx,
      session,
      current,
      { labOrderTestId, analyteName, loincCode, ...input, replacesResultId: resultId },
      new Date(),
      { replacedValue: original.resultValue, replacedFlag: original.abnormalFlag },
    );
  });
}

export async function signOffOrder(
  session: Session,
  patientId: string,
  orderId: string,
  expectedUpdatedAt: string,
  reviewNotes: string | null,
) {
  return changeOrder(session, patientId, orderId, expectedUpdatedAt, "sign", async (tx, current) => {
    if (current.status !== "FINAL_RESULTS") throw new ClinicalInputError("Only final results can be signed off.");
    await updateOrder(tx, session, current, {
      status: "REVIEWED",
      reviewedAt: new Date(),
      reviewedByUserId: session.userId,
      reviewNotes,
    });
  });
}
