import { canonicalize, sha256 } from "./canonical";
import {
  getInventoryTimeStatus,
  isConstraintActiveAt,
  parseZonedTimestamp,
} from "./conflicts";
import {
  computeProposalIdempotencyKey,
  computeProposalValidationSignature,
  type DreamRunResult,
} from "./runDream";
import { validateScenarioPatch } from "./simulator";
import type {
  AllowedUse,
  Claim,
  DreamFixture,
  DreamRun,
  EvidenceAnchor,
  FactualPremiseId,
  JsonValue,
  LabProjection,
  MemoryProposal,
  MemoryProposalStatus,
  MemoryReviewAction,
  PlanPatchOperation,
  PlanReviewAction,
  PlanUndoReviewAction,
  PlanVersion,
  Proposal,
  ReviewAction,
  ReviewActionId,
  SourceRef,
} from "./types";
import { domainIds } from "./types";

const forbiddenObjectKeys = new Set(["__proto__", "prototype", "constructor"]);
const memoryForbiddenUses = new Set<AllowedUse>([
  "constraint",
  "planning",
  "ranking",
]);

export class ReviewStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewStateError";
  }
}

export class StaleProposalError extends ReviewStateError {
  constructor(message = "The proposal is stale for the current plan or snapshot.") {
    super(message);
    this.name = "StaleProposalError";
  }
}

export class ReviewIntegrityError extends ReviewStateError {
  constructor(message: string) {
    super(message);
    this.name = "ReviewIntegrityError";
  }
}

export interface ReviewProjection extends LabProjection {
  lastReview?: ReviewAction;
}

export interface PlanUndoResolution {
  status: "requires_resolution";
  reviewId: ReviewActionId;
  options: ["cascade", "branch", "cancel"];
}

export function isPlanUndoResolution(
  value: ReviewProjection | PlanUndoResolution,
): value is PlanUndoResolution {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    value.status === "requires_resolution"
  );
}

class SnapshotDataError extends TypeError {
  constructor(path: string, reason: string) {
    super(`Cannot snapshot ${path}: ${reason}`);
    this.name = "SnapshotDataError";
  }
}

function snapshotPlainData<T>(
  value: T,
  path: string,
  active = new WeakSet<object>(),
): T {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new SnapshotDataError(path, "numbers must be finite");
    }
    return (Object.is(value, -0) ? 0 : value) as T;
  }
  if (typeof value !== "object") {
    throw new SnapshotDataError(path, `${typeof value} values are unsupported`);
  }
  if (active.has(value)) {
    throw new SnapshotDataError(path, "circular references are unsupported");
  }

  let prototype: object | null;
  let keys: PropertyKey[];
  try {
    prototype = Object.getPrototypeOf(value);
    keys = Reflect.ownKeys(value);
  } catch {
    throw new SnapshotDataError(path, "object metadata is unavailable");
  }

  if (Array.isArray(value)) {
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    if (
      lengthDescriptor === undefined ||
      !("value" in lengthDescriptor) ||
      !Number.isSafeInteger(lengthDescriptor.value) ||
      lengthDescriptor.value < 0
    ) {
      throw new SnapshotDataError(path, "array length is invalid");
    }
    const length = lengthDescriptor.value as number;
    if (
      keys.length !== length + 1 ||
      keys.some(
        (key) =>
          key !== "length" &&
          (typeof key !== "string" ||
            !/^(?:0|[1-9][0-9]*)$/u.test(key) ||
            Number(key) >= length),
      )
    ) {
      throw new SnapshotDataError(path, "arrays must be dense data arrays");
    }
    active.add(value);
    try {
      const copy = new Array<unknown>(length);
      for (let index = 0; index < length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (
          descriptor === undefined ||
          !("value" in descriptor) ||
          !descriptor.enumerable
        ) {
          throw new SnapshotDataError(path, "array accessors are unsupported");
        }
        copy[index] = snapshotPlainData(
          descriptor.value,
          `${path}[${index}]`,
          active,
        );
      }
      return copy as T;
    } finally {
      active.delete(value);
    }
  }

  if (prototype !== Object.prototype) {
    throw new SnapshotDataError(path, "only plain objects are supported");
  }

  active.add(value);
  try {
    const copy: Record<string, unknown> = {};
    for (const key of keys) {
      if (typeof key !== "string") {
        throw new SnapshotDataError(path, "symbol keys are unsupported");
      }
      if (forbiddenObjectKeys.has(key)) {
        throw new SnapshotDataError(path, `unsafe object key ${key}`);
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        !descriptor.enumerable
      ) {
        throw new SnapshotDataError(path, "accessor properties are unsupported");
      }
      Object.defineProperty(copy, key, {
        value: snapshotPlainData(descriptor.value, `${path}.${key}`, active),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return copy as T;
  } finally {
    active.delete(value);
  }
}

function canonicalEqual(left: unknown, right: unknown): boolean {
  return canonicalize(left) === canonicalize(right);
}

function requireInstant(value: string, label: string): number {
  const instant = parseZonedTimestamp(value);
  if (instant === undefined) {
    throw new ReviewIntegrityError(`${label} is not a valid zoned timestamp.`);
  }
  return instant;
}

function assertCurrentWindow(
  clock: number,
  label: string,
  start?: string,
  end?: string,
): void {
  if (start !== undefined && requireInstant(start, `${label} start`) > clock) {
    throw new StaleProposalError(`${label} is not current yet.`);
  }
  if (end !== undefined && requireInstant(end, `${label} expiry`) <= clock) {
    throw new StaleProposalError(`${label} is expired and not current.`);
  }
}

function planContentValue(plan: PlanVersion): Record<string, unknown> {
  const excluded = new Set([
    "validationResult",
    "planContentSignature",
    "dreamOutputSignature",
    "auditSignature",
  ]);
  const value: Record<string, unknown> = {};
  for (const key of Object.keys(plan)) {
    if (!excluded.has(key)) value[key] = plan[key as keyof PlanVersion];
  }
  return value;
}

async function computePlanContentSignature(plan: PlanVersion): Promise<string> {
  return sha256(planContentValue(plan));
}

function latestRunForProjection(projection: LabProjection): DreamRun {
  const run = projection.dreamRuns.at(-1);
  if (run === undefined) throw new ReviewStateError("Review requires a dream run.");
  return run;
}

function runForProposal(projection: LabProjection, proposal: Proposal): DreamRun {
  const run = projection.dreamRuns.find((item) => item.id === proposal.dreamRunId);
  if (run === undefined) {
    throw new ReviewIntegrityError("Proposal dream run is missing.");
  }
  return run;
}

function buildFixture(projection: LabProjection, run: DreamRun): DreamFixture {
  return {
    id: projection.fixtureId,
    fixedClock: run.fixedClock,
    timezone: run.timezone,
    seed: run.seed,
    synthetic: true,
    plan: projection.activePlan,
    episodes: projection.episodes,
    claims: projection.claims,
    constraints: projection.constraints,
    inventory: projection.inventory,
    sources: projection.sources,
    evidenceAnchors: projection.evidenceAnchors,
  };
}

function assertSourceCurrent(source: SourceRef, clock: number): void {
  const start = source.asOf ?? source.capturedAt;
  assertCurrentWindow(clock, `Source ${source.id}`, start, source.expiresAt);
}

function assertEvidenceAnchor(
  projection: LabProjection,
  anchor: EvidenceAnchor,
): void {
  const stored = projection.evidenceAnchors.find((item) => item.id === anchor.id);
  if (stored === undefined || !canonicalEqual(stored, anchor)) {
    throw new ReviewIntegrityError(`Evidence anchor ${anchor.id} failed closure.`);
  }
  const source = projection.sources.find(
    (item) => item.id === anchor.sourceRefId,
  );
  if (source === undefined) {
    throw new ReviewIntegrityError(`Evidence source ${anchor.sourceRefId} is missing.`);
  }
}

function assertEvidenceRefs(
  projection: LabProjection,
  refs: readonly string[],
): void {
  if (refs.length === 0 || new Set(refs).size !== refs.length) {
    throw new ReviewIntegrityError("Evidence anchor closure is empty or duplicated.");
  }
  for (const ref of refs) {
    const anchor = projection.evidenceAnchors.find((item) => item.id === ref);
    if (anchor === undefined) {
      throw new ReviewIntegrityError(`Evidence anchor ${ref} is missing.`);
    }
    assertEvidenceAnchor(projection, anchor);
  }
}

function premiseExpiry(
  projection: LabProjection,
  premiseId: FactualPremiseId,
): string | undefined {
  if (premiseId.startsWith("claim_")) {
    return projection.claims.find((item) => item.id === premiseId)?.validTo;
  }
  if (premiseId.startsWith("constraint_")) {
    return projection.constraints.find((item) => item.id === premiseId)?.validTo;
  }
  if (premiseId.startsWith("inventory_")) {
    return projection.inventory.find((item) => item.id === premiseId)?.expiresAt;
  }
  if (premiseId.startsWith("source_")) {
    return projection.sources.find((item) => item.id === premiseId)?.expiresAt;
  }
  return undefined;
}

function assertPremiseCurrent(
  projection: LabProjection,
  run: DreamRun,
  premiseId: FactualPremiseId,
  clock: number,
): void {
  if (premiseId.startsWith("claim_")) {
    const claim = projection.claims.find((item) => item.id === premiseId);
    if (
      claim === undefined ||
      (claim.status !== "active" && claim.status !== "confirmed")
    ) {
      throw new StaleProposalError(`Claim premise ${premiseId} is not current.`);
    }
    assertCurrentWindow(clock, `Claim premise ${premiseId}`, claim.validFrom, claim.validTo);
    if (requireInstant(claim.recordedAt, `Claim ${premiseId} recordedAt`) > clock) {
      throw new StaleProposalError(`Claim premise ${premiseId} is from the future.`);
    }
    assertEvidenceRefs(projection, claim.evidenceRefs);
    return;
  }

  if (premiseId.startsWith("constraint_")) {
    const constraint = projection.constraints.find((item) => item.id === premiseId);
    if (
      constraint === undefined ||
      !constraint.hard ||
      constraint.confirmationStatus !== "confirmed" ||
      !isConstraintActiveAt(constraint, run.fixedClock)
    ) {
      throw new StaleProposalError(`Constraint premise ${premiseId} is not current.`);
    }
    for (const claimId of constraint.sourceClaimIds) {
      assertPremiseCurrent(projection, run, claimId, clock);
    }
    return;
  }

  if (premiseId.startsWith("inventory_")) {
    const inventory = projection.inventory.find((item) => item.id === premiseId);
    if (
      inventory === undefined ||
      getInventoryTimeStatus(inventory, run.fixedClock, run.timezone) !== "current"
    ) {
      throw new StaleProposalError(`Inventory premise ${premiseId} is expired or not current.`);
    }
    const source = projection.sources.find((item) => item.id === inventory.sourceRef);
    if (source === undefined) {
      throw new ReviewIntegrityError(`Inventory source ${inventory.sourceRef} is missing.`);
    }
    assertSourceCurrent(source, clock);
    return;
  }

  if (premiseId.startsWith("source_")) {
    const source = projection.sources.find((item) => item.id === premiseId);
    if (source === undefined) {
      throw new ReviewIntegrityError(`Source premise ${premiseId} is missing.`);
    }
    assertSourceCurrent(source, clock);
    return;
  }

  if (premiseId.startsWith("plan_version_")) {
    const plan = projection.planVersions.find((item) => item.id === premiseId);
    if (plan === undefined || plan.id !== projection.activePlan.id) {
      throw new StaleProposalError(`Plan premise ${premiseId} is not the active head.`);
    }
    if (requireInstant(plan.createdAt, `Plan ${premiseId} createdAt`) > clock) {
      throw new StaleProposalError(`Plan premise ${premiseId} is from the future.`);
    }
    return;
  }

  throw new ReviewIntegrityError(`Unknown required premise ${premiseId}.`);
}

function assertSafePlanPatch(patch: readonly PlanPatchOperation[]): void {
  if (patch.length === 0) throw new ReviewIntegrityError("Plan patch is empty.");
  const ids = new Set<string>();
  const paths = new Set<string>();
  const allowed = [
    /^\/totalCny$/u,
    /^\/costItems\/(?:0|[1-9][0-9]*)\/amountCny$/u,
    /^\/accommodation\/(?:inventoryEntityId|displayName|roomCapacity)$/u,
    /^\/days\/(?:0|[1-9][0-9]*)\/(?:walkingKm|unavoidableStairs)$/u,
    /^\/days\/(?:0|[1-9][0-9]*)\/activities\/(?:0|[1-9][0-9]*)$/u,
    /^\/days\/(?:0|[1-9][0-9]*)\/activities\/(?:0|[1-9][0-9]*)\/(?:startAt|endAt|walkingKm|unavoidableStairs|openAtScheduledTime)$/u,
  ];
  for (const operation of patch) {
    if (
      operation.op !== "replace" ||
      !allowed.some((pattern) => pattern.test(operation.path))
    ) {
      throw new ReviewIntegrityError(`Unsafe plan patch path or operation: ${operation.path}`);
    }
    if (ids.has(operation.id) || paths.has(operation.path)) {
      throw new ReviewIntegrityError("Plan patch contains duplicate IDs or paths.");
    }
    ids.add(operation.id);
    paths.add(operation.path);
  }
}

function pointerValue(plan: PlanVersion, path: string): JsonValue {
  let current: unknown = plan;
  for (const segment of path.slice(1).split("/")) {
    if (forbiddenObjectKeys.has(segment)) {
      throw new ReviewIntegrityError(`Unsafe inverse patch path ${path}.`);
    }
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isSafeInteger(index) || index < 0 || index >= current.length) {
        throw new ReviewIntegrityError(`Inverse patch index is invalid: ${path}`);
      }
      current = current[index];
    } else if (
      current !== null &&
      typeof current === "object" &&
      Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      throw new ReviewIntegrityError(`Inverse patch path is missing: ${path}`);
    }
  }
  return snapshotPlainData(current, `inversePatch${path}`) as JsonValue;
}

function inversePlanPatch(
  plan: PlanVersion,
  patch: readonly PlanPatchOperation[],
): PlanPatchOperation[] {
  return patch
    .slice()
    .reverse()
    .map((operation, index) => ({
      id: `inverse_${String(index + 1).padStart(2, "0")}_${operation.id}`,
      op: "replace" as const,
      path: operation.path,
      value: pointerValue(plan, operation.path),
    }));
}

async function assertProjectionPlanIntegrity(
  projection: LabProjection,
): Promise<void> {
  const signature = await computePlanContentSignature(projection.activePlan);
  if (signature !== projection.planContentSignature) {
    throw new ReviewIntegrityError("Active plan signature failed integrity validation.");
  }
  const stored = projection.planVersions.find(
    (item) => item.id === projection.activePlan.id,
  );
  if (
    stored === undefined ||
    (await computePlanContentSignature(stored)) !== signature
  ) {
    throw new ReviewIntegrityError("Active plan head is missing or tampered.");
  }
}

async function nextReviewId(
  kind: string,
  key: string,
  previousAudit: string,
): Promise<ReviewActionId> {
  const digest = await sha256({ kind, key, previousAudit });
  return domainIds.reviewAction(`review_${kind}_${digest.slice(0, 20)}`);
}

async function nextAuditSignature(
  previousAudit: string,
  action: ReviewAction,
  planContentSignature: string,
  dreamOutputSignature: string | undefined,
): Promise<string> {
  return sha256({
    kind: "review_audit_transition",
    version: "1",
    previousAudit,
    action,
    planContentSignature,
    ...(dreamOutputSignature === undefined ? {} : { dreamOutputSignature }),
  });
}

function withLastReview(
  projection: LabProjection,
  lastReview: ReviewAction,
): ReviewProjection {
  return { ...projection, lastReview };
}

export async function createLabProjection(
  fixtureInput: DreamFixture,
  resultInput: DreamRunResult,
): Promise<ReviewProjection> {
  const fixture = snapshotPlainData(fixtureInput, "fixture");
  const result = snapshotPlainData(resultInput, "dreamRunResult");
  if (
    result.run.snapshotId !== fixture.id ||
    result.run.inputSignature !== result.inputSnapshotSignature ||
    result.inputSignature !== result.inputSnapshotSignature ||
    result.signatures.inputSnapshotSignature !== result.inputSnapshotSignature ||
    result.planContentSignature !== result.signatures.planContentSignature ||
    result.dreamOutputSignature !== result.signatures.dreamOutputSignature ||
    result.dreamOutputSignature !== result.run.outputSignature
  ) {
    throw new ReviewIntegrityError("Dream result signatures do not form a closed snapshot.");
  }
  const actualPlanSignature = await computePlanContentSignature(fixture.plan);
  if (actualPlanSignature !== result.planContentSignature) {
    throw new ReviewIntegrityError("Fixture plan signature does not match the dream result.");
  }
  if (result.run.status !== "completed" || result.dreamOutputSignature === undefined) {
    throw new ReviewStateError("Only a completed dream can initialize review.");
  }

  const genesisAudit = await sha256({
    kind: "lab_projection_genesis",
    version: "1",
    fixtureId: fixture.id,
    snapshotSignature: result.inputSnapshotSignature,
    planContentSignature: result.planContentSignature,
    dreamOutputSignature: result.dreamOutputSignature,
  });
  const activePlan: PlanVersion = {
    ...fixture.plan,
    planContentSignature: result.planContentSignature,
    dreamOutputSignature: result.dreamOutputSignature,
    auditSignature: genesisAudit,
  };
  const projection: LabProjection = {
    id: domainIds.labProjection(
      `projection_${fixture.id.replace(/^fixture_/u, "")}`,
    ),
    fixtureId: fixture.id,
    episodes: fixture.episodes,
    sources: fixture.sources,
    evidenceAnchors: fixture.evidenceAnchors,
    claims: [
      ...fixture.claims,
      ...result.claims.filter(
        (claim) => !fixture.claims.some((item) => item.id === claim.id),
      ),
    ],
    constraints: fixture.constraints,
    inventory: fixture.inventory,
    planVersions: [activePlan],
    activePlan,
    dreamRuns: [result.run],
    conflicts: result.conflicts,
    hypotheses: result.hypotheses,
    scenarios: result.scenarios,
    proposals: result.proposals,
    memoryProposals: result.memoryProposals,
    reviewActions: [],
    snapshotSignature: result.inputSnapshotSignature,
    planContentSignature: result.planContentSignature,
    dreamOutputSignature: result.dreamOutputSignature,
    auditSignature: genesisAudit,
  };
  return snapshotPlainData(projection, "projection");
}

async function assertProposalReady(
  projection: LabProjection,
  proposal: Proposal,
): Promise<{
  run: DreamRun;
  patchedPlan: PlanVersion;
  inversePatch: PlanPatchOperation[];
}> {
  await assertProjectionPlanIntegrity(projection);
  if (projection.activePlan.id !== proposal.basePlanVersionId) {
    throw new StaleProposalError("Proposal base plan head is stale.");
  }
  if (projection.snapshotSignature !== proposal.inputSnapshotSignature) {
    throw new StaleProposalError("Proposal input snapshot is stale.");
  }
  const run = runForProposal(projection, proposal);
  if (
    run.snapshotId !== projection.fixtureId ||
    run.inputSignature !== projection.snapshotSignature ||
    run.status !== "completed" ||
    run.newEventsPending
  ) {
    throw new StaleProposalError("Dream run snapshot is stale or has pending events.");
  }
  const stored = projection.proposals.find((item) => item.id === proposal.id);
  if (stored === undefined || !canonicalEqual(stored, proposal)) {
    throw new ReviewIntegrityError("Proposal input is tampered or stale.");
  }
  if (
    proposal.reviewStatus !== "ready" ||
    proposal.timeStatus !== "current"
  ) {
    throw new ReviewStateError("Proposal is not ready and current.");
  }
  const scenario = projection.scenarios.find(
    (item) => item.id === proposal.scenarioId,
  );
  if (
    scenario === undefined ||
    scenario.status !== "feasible" ||
    !scenario.feasible ||
    !scenario.zeroHardConflict ||
    scenario.hardViolations.length !== 0
  ) {
    throw new ReviewStateError("Proposal scenario is not feasible or has hard conflict.");
  }
  if (!canonicalEqual(scenario.patch, proposal.planDiff)) {
    throw new ReviewIntegrityError("Proposal patch does not match its scenario.");
  }
  assertSafePlanPatch(proposal.planDiff);

  const fixture = buildFixture(projection, run);
  const validation = validateScenarioPatch(fixture, proposal.planDiff);
  if (!validation.valid || validation.hardViolations.length !== 0) {
    throw new ReviewStateError("Proposal patch does not satisfy hard constraints.");
  }
  for (const [key, value] of Object.entries(validation.metrics)) {
    if (scenario.metrics[key] !== value) {
      throw new ReviewIntegrityError(`Scenario metric ${key} is tampered.`);
    }
  }
  if (!canonicalEqual(validation.hardViolations, scenario.hardViolations)) {
    throw new ReviewIntegrityError("Scenario hard violations are tampered.");
  }

  const expectedValidation = await computeProposalValidationSignature(proposal, {
    engineVersion: run.engineVersion,
    ruleVersion: run.ruleVersion,
    schemaVersion: run.schemaVersion,
    planContentSignature: projection.planContentSignature,
    scenarioMetrics: scenario.metrics,
    scenarioHardViolations: scenario.hardViolations,
  });
  if (expectedValidation !== proposal.validationSignature) {
    throw new ReviewIntegrityError("Proposal validation signature is tampered.");
  }
  const expectedIdempotency = await computeProposalIdempotencyKey(
    proposal,
    expectedValidation,
  );
  if (expectedIdempotency !== proposal.idempotencyKey) {
    throw new ReviewIntegrityError("Proposal idempotency key is tampered.");
  }

  const clock = requireInstant(run.fixedClock, "Dream run fixed clock");
  const proposalExpiry = requireInstant(proposal.expiresAt, "Proposal expiry");
  const premiseExpiryValue = requireInstant(
    proposal.earliestPremiseExpiry,
    "Earliest premise expiry",
  );
  if (proposalExpiry <= clock || premiseExpiryValue <= clock) {
    throw new StaleProposalError("Proposal or required premise is expired.");
  }
  if (
    proposal.requiredPremiseIds.length === 0 ||
    new Set(proposal.requiredPremiseIds).size !== proposal.requiredPremiseIds.length
  ) {
    throw new ReviewIntegrityError("Required premise closure is empty or duplicated.");
  }
  for (const premiseId of proposal.requiredPremiseIds) {
    assertPremiseCurrent(projection, run, premiseId, clock);
  }
  const expiries = proposal.requiredPremiseIds
    .map((id) => premiseExpiry(projection, id))
    .filter((value): value is string => value !== undefined)
    .map((value) => ({ value, instant: requireInstant(value, "Premise expiry") }))
    .sort(
      (left, right) =>
        left.instant - right.instant ||
        (left.value < right.value ? -1 : left.value > right.value ? 1 : 0),
    );
  if (
    expiries[0] === undefined ||
    expiries[0].value !== proposal.earliestPremiseExpiry ||
    proposal.expiresAt !== proposal.earliestPremiseExpiry
  ) {
    throw new ReviewIntegrityError("Proposal earliest premise expiry is tampered.");
  }
  assertEvidenceRefs(projection, proposal.evidenceRefs);

  return {
    run,
    patchedPlan: validation.patchedPlan,
    inversePatch: inversePlanPatch(projection.activePlan, proposal.planDiff),
  };
}

export async function acceptProposal(
  projectionInput: LabProjection,
  proposalInput: Proposal,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const proposal = snapshotPlainData(proposalInput, "proposal");
  const { run, patchedPlan, inversePatch } = await assertProposalReady(
    projection,
    proposal,
  );

  const planId = domainIds.planVersion("plan_version_tokyo_v4_draft");
  if (projection.planVersions.some((item) => item.id === planId)) {
    throw new StaleProposalError("Plan V4 draft already exists; proposal is stale.");
  }
  const planCore: PlanVersion = {
    ...patchedPlan,
    id: planId,
    version: projection.activePlan.version + 1,
    label: `${patchedPlan.destination}家庭行程 V${projection.activePlan.version + 1} Draft`,
    status: "draft",
    createdAt: run.fixedClock,
    parentVersionId: projection.activePlan.id,
    sourceProposalId: proposal.id,
    validationResult: {
      id: `validation_${proposal.id}`,
      valid: true,
      hardViolationIds: [],
      checkedAt: run.fixedClock,
    },
  };
  delete planCore.planContentSignature;
  delete planCore.dreamOutputSignature;
  delete planCore.auditSignature;
  const planContentSignature = await computePlanContentSignature(planCore);
  const reviewId = await nextReviewId(
    "accept_plan",
    proposal.idempotencyKey,
    projection.auditSignature,
  );
  const action: PlanReviewAction = {
    id: reviewId,
    targetKind: "plan",
    action: "accept_plan",
    actor: "user",
    occurredAt: run.fixedClock,
    idempotencyKey: proposal.idempotencyKey,
    deterministicForwardPatch: proposal.planDiff,
    deterministicInversePatch: inversePatch,
    proposalId: proposal.id,
    planVersionId: planId,
    beforePlanSignature: projection.planContentSignature,
    afterPlanSignature: planContentSignature,
  };
  const auditSignature = await nextAuditSignature(
    projection.auditSignature,
    action,
    planContentSignature,
    projection.dreamOutputSignature,
  );
  const activePlan: PlanVersion = {
    ...planCore,
    planContentSignature,
    ...(projection.dreamOutputSignature === undefined
      ? {}
      : { dreamOutputSignature: projection.dreamOutputSignature }),
    auditSignature,
  };
  const next: LabProjection = {
    ...projection,
    planVersions: [...projection.planVersions, activePlan],
    activePlan,
    proposals: projection.proposals.map((item) =>
      item.id === proposal.id ? { ...item, reviewStatus: "accepted" } : item,
    ),
    reviewActions: [...projection.reviewActions, action],
    planContentSignature,
    auditSignature,
  };
  return snapshotPlainData(withLastReview(next, action), "acceptedProjection");
}

function sameMemoryIdentity(left: MemoryProposal, right: MemoryProposal): boolean {
  return canonicalEqual(
    {
      id: left.id,
      candidateClaim: left.candidateClaim,
      supportEvidenceAnchors: left.supportEvidenceAnchors,
      counterEvidenceAnchors: left.counterEvidenceAnchors,
      scope: left.scope,
      allowedUses: left.allowedUses,
      proposedAt: left.proposedAt,
      expiresAt: left.expiresAt,
      idempotencyKey: left.idempotencyKey,
    },
    {
      id: right.id,
      candidateClaim: right.candidateClaim,
      supportEvidenceAnchors: right.supportEvidenceAnchors,
      counterEvidenceAnchors: right.counterEvidenceAnchors,
      scope: right.scope,
      allowedUses: right.allowedUses,
      proposedAt: right.proposedAt,
      expiresAt: right.expiresAt,
      idempotencyKey: right.idempotencyKey,
    },
  );
}

async function assertMemoryIntegrity(
  projection: LabProjection,
  proposal: MemoryProposal,
): Promise<{ stored: MemoryProposal; run: DreamRun; clock: number }> {
  const stored = projection.memoryProposals.find((item) => item.id === proposal.id);
  if (stored === undefined || !sameMemoryIdentity(stored, proposal)) {
    throw new ReviewIntegrityError("Memory proposal input is tampered or stale.");
  }
  const run = latestRunForProjection(projection);
  const clock = requireInstant(run.fixedClock, "Dream run fixed clock");
  const supportIds = proposal.supportEvidenceAnchors.map((item) => item.id);
  const counterIds = proposal.counterEvidenceAnchors.map((item) => item.id);
  if (
    supportIds.length === 0 ||
    new Set([...supportIds, ...counterIds]).size !==
      supportIds.length + counterIds.length
  ) {
    throw new ReviewIntegrityError("Memory evidence anchor closure is invalid.");
  }
  for (const anchor of [
    ...proposal.supportEvidenceAnchors,
    ...proposal.counterEvidenceAnchors,
  ]) {
    assertEvidenceAnchor(projection, anchor);
  }
  if (
    proposal.candidateClaim.evidenceRefs.length !== supportIds.length ||
    !proposal.candidateClaim.evidenceRefs.every((id) => supportIds.includes(id))
  ) {
    throw new ReviewIntegrityError("Candidate claim evidence closure is invalid.");
  }
  if (
    proposal.scope !== "family-trip" ||
    proposal.candidateClaim.scope !== "family-trip" ||
    proposal.candidateClaim.status !== "candidate" ||
    proposal.allowedUses.some((use) => memoryForbiddenUses.has(use)) ||
    proposal.candidateClaim.allowedUses.some((use) => memoryForbiddenUses.has(use)) ||
    !canonicalEqual(proposal.allowedUses, proposal.candidateClaim.allowedUses)
  ) {
    throw new ReviewIntegrityError("Candidate memory scope or allowed uses are unsafe.");
  }
  assertCurrentWindow(
    clock,
    `Memory proposal ${proposal.id}`,
    proposal.proposedAt,
    proposal.expiresAt,
  );
  assertCurrentWindow(
    clock,
    `Candidate claim ${proposal.candidateClaim.id}`,
    proposal.candidateClaim.validFrom,
    proposal.candidateClaim.validTo,
  );
  if (
    requireInstant(
      proposal.candidateClaim.recordedAt,
      "Candidate claim recordedAt",
    ) > clock
  ) {
    throw new ReviewIntegrityError("Candidate memory was recorded in the future.");
  }
  const expectedKey = await sha256({
    kind: "memory_proposal",
    inputSnapshotSignature: projection.snapshotSignature,
    candidateClaim: proposal.candidateClaim,
    supportEvidenceAnchorIds: supportIds,
    counterEvidenceAnchorIds: counterIds,
    status: "needs_confirmation",
  });
  if (expectedKey !== proposal.idempotencyKey) {
    throw new ReviewIntegrityError("Memory proposal idempotency integrity failed.");
  }
  return { stored, run, clock };
}

function memoryActionFor(
  projection: LabProjection,
  proposalId: MemoryProposal["id"],
  action: MemoryReviewAction["action"],
): MemoryReviewAction | undefined {
  return projection.reviewActions.find(
    (item): item is MemoryReviewAction =>
      item.targetKind === "memory" &&
      item.action === action &&
      item.memoryProposalId === proposalId,
  );
}

async function appendMemoryDecision(
  projection: LabProjection,
  proposal: MemoryProposal,
  nextStatus: MemoryProposalStatus,
  actionKind: MemoryReviewAction["action"],
  run: DreamRun,
  reason?: string,
  claim?: Claim,
): Promise<ReviewProjection> {
  const index = projection.memoryProposals.findIndex((item) => item.id === proposal.id);
  if (index < 0) throw new ReviewIntegrityError("Memory proposal is missing.");
  const prior = projection.memoryProposals[index]!;
  const reviewKey = await sha256({
    kind: actionKind,
    memoryProposalId: proposal.id,
    memoryIdempotencyKey: proposal.idempotencyKey,
    priorStatus: prior.status,
    nextStatus,
    ...(reason === undefined ? {} : { reason }),
  });
  const action: MemoryReviewAction = {
    id: await nextReviewId(actionKind, reviewKey, projection.auditSignature),
    targetKind: "memory",
    action: actionKind,
    actor: actionKind === "expire_memory" ? "system" : "user",
    ...(reason === undefined ? {} : { reason }),
    occurredAt: run.fixedClock,
    idempotencyKey: reviewKey,
    deterministicForwardPatch: [
      {
        id: `memory_${actionKind}_status`,
        op: "replace",
        path: `/memoryProposals/${index}/status`,
        value: nextStatus,
      },
    ],
    deterministicInversePatch: [
      {
        id: `memory_${actionKind}_inverse_status`,
        op: "replace",
        path: `/memoryProposals/${index}/status`,
        value: prior.status,
      },
    ],
    memoryProposalId: proposal.id,
  };
  const auditSignature = await nextAuditSignature(
    projection.auditSignature,
    action,
    projection.planContentSignature,
    projection.dreamOutputSignature,
  );
  const memoryProposals = projection.memoryProposals.slice();
  memoryProposals[index] = {
    ...prior,
    status: nextStatus,
    decidedAt: run.fixedClock,
    ...(reason === undefined ? {} : { decisionReason: reason }),
    ...(claim === undefined ? {} : { committedClaimId: claim.id }),
  };
  const claims = projection.claims.slice();
  if (claim !== undefined) {
    if (claims.some((item) => item.id === claim.id)) {
      throw new ReviewIntegrityError(`Committed claim ${claim.id} already exists.`);
    }
    claims.push(claim);
  }
  const next: LabProjection = {
    ...projection,
    memoryProposals,
    claims,
    reviewActions: [...projection.reviewActions, action],
    auditSignature,
  };
  return snapshotPlainData(withLastReview(next, action), "memoryProjection");
}

export async function confirmMemory(
  projectionInput: LabProjection,
  proposalInput: MemoryProposal,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const proposal = snapshotPlainData(proposalInput, "memoryProposal");
  const duplicate = memoryActionFor(projection, proposal.id, "confirm_memory");
  const stored = projection.memoryProposals.find((item) => item.id === proposal.id);
  if (
    duplicate !== undefined &&
    stored?.status === "confirmed" &&
    sameMemoryIdentity(stored, proposal)
  ) {
    return projection as ReviewProjection;
  }
  const integrity = await assertMemoryIntegrity(projection, proposal);
  if (integrity.stored.status !== "needs_confirmation") {
    throw new ReviewStateError("Memory confirmation requires needs_confirmation state.");
  }
  const claim: Claim = {
    ...proposal.candidateClaim,
    status: "confirmed",
    scope: "family-trip",
    allowedUses: proposal.allowedUses,
  };
  return appendMemoryDecision(
    projection,
    proposal,
    "confirmed",
    "confirm_memory",
    integrity.run,
    undefined,
    claim,
  );
}

async function decidePendingMemory(
  projectionInput: LabProjection,
  proposalInput: MemoryProposal,
  status: "rejected" | "deferred",
  action: "reject_memory" | "defer_memory",
  reason?: string,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const proposal = snapshotPlainData(proposalInput, "memoryProposal");
  const integrity = await assertMemoryIntegrity(projection, proposal);
  if (integrity.stored.status !== "needs_confirmation") {
    throw new ReviewStateError(`Memory ${action} requires needs_confirmation state.`);
  }
  return appendMemoryDecision(
    projection,
    proposal,
    status,
    action,
    integrity.run,
    reason,
  );
}

export function rejectMemory(
  projection: LabProjection,
  proposal: MemoryProposal,
  reason?: string,
): Promise<ReviewProjection> {
  return decidePendingMemory(projection, proposal, "rejected", "reject_memory", reason);
}

export function deferMemory(
  projection: LabProjection,
  proposal: MemoryProposal,
  reason?: string,
): Promise<ReviewProjection> {
  return decidePendingMemory(projection, proposal, "deferred", "defer_memory", reason);
}

export async function expireMemory(
  projectionInput: LabProjection,
  proposalInput: MemoryProposal,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const proposal = snapshotPlainData(proposalInput, "memoryProposal");
  const stored = projection.memoryProposals.find((item) => item.id === proposal.id);
  if (stored === undefined || !sameMemoryIdentity(stored, proposal)) {
    throw new ReviewIntegrityError("Memory proposal input is tampered or stale.");
  }
  if (stored.status !== "needs_confirmation" && stored.status !== "deferred") {
    throw new ReviewStateError("Only pending or deferred memory can expire.");
  }
  const run = latestRunForProjection(projection);
  const clock = requireInstant(run.fixedClock, "Dream run fixed clock");
  if (requireInstant(proposal.expiresAt, "Memory proposal expiry") > clock) {
    throw new ReviewStateError("Memory proposal is current and not expired.");
  }
  const expectedKey = await sha256({
    kind: "memory_proposal",
    inputSnapshotSignature: projection.snapshotSignature,
    candidateClaim: proposal.candidateClaim,
    supportEvidenceAnchorIds: proposal.supportEvidenceAnchors.map((item) => item.id),
    counterEvidenceAnchorIds: proposal.counterEvidenceAnchors.map((item) => item.id),
    status: "needs_confirmation",
  });
  if (expectedKey !== proposal.idempotencyKey) {
    throw new ReviewIntegrityError("Memory proposal idempotency integrity failed.");
  }
  return appendMemoryDecision(
    projection,
    proposal,
    "expired",
    "expire_memory",
    run,
    "deterministic_expiry",
  );
}

export async function deleteMemory(
  projectionInput: LabProjection,
  proposalInput: MemoryProposal,
  reason?: string,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const proposal = snapshotPlainData(proposalInput, "memoryProposal");
  const integrity = await assertMemoryIntegrity(projection, proposal);
  if (integrity.stored.status === "deleted" || integrity.stored.status === "undone") {
    throw new ReviewStateError("Memory proposal is already deleted or undone.");
  }
  const next = await appendMemoryDecision(
    projection,
    proposal,
    "deleted",
    "delete_memory",
    integrity.run,
    reason,
  );
  if (integrity.stored.committedClaimId === undefined) return next;
  const claimIndex = next.claims.findIndex(
    (item) => item.id === integrity.stored.committedClaimId,
  );
  if (claimIndex < 0) {
    throw new ReviewIntegrityError("Committed memory claim is missing during delete.");
  }
  const claims = next.claims.slice();
  claims[claimIndex] = {
    ...claims[claimIndex]!,
    status: "invalidated",
    invalidatedAt: integrity.run.fixedClock,
  };
  return snapshotPlainData({ ...next, claims }, "deletedMemoryProjection");
}

export async function undoPlanReview(
  projectionInput: LabProjection,
  reviewId: ReviewActionId,
): Promise<ReviewProjection | PlanUndoResolution> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const target = projection.reviewActions.find((item) => item.id === reviewId);
  if (
    target === undefined ||
    target.targetKind !== "plan" ||
    target.action !== "accept_plan" ||
    target.planVersionId === undefined
  ) {
    throw new ReviewStateError("Plan review is not undoable.");
  }
  const existing = projection.reviewActions.find(
    (item): item is PlanUndoReviewAction =>
      item.targetKind === "plan" &&
      item.action === "undo" &&
      item.reversalOf === reviewId,
  );
  if (existing !== undefined) return projection as ReviewProjection;
  if (
    projection.planVersions.some(
      (item) => item.parentVersionId === target.planVersionId,
    )
  ) {
    return {
      status: "requires_resolution",
      reviewId,
      options: ["cascade", "branch", "cancel"],
    };
  }
  await assertProjectionPlanIntegrity(projection);
  if (projection.activePlan.id !== target.planVersionId) {
    throw new StaleProposalError("Accepted plan is no longer the active head.");
  }
  const accepted = projection.planVersions.find(
    (item) => item.id === target.planVersionId,
  );
  const parent = projection.planVersions.find(
    (item) => item.id === accepted?.parentVersionId,
  );
  if (accepted === undefined || parent === undefined) {
    throw new ReviewIntegrityError("Undo parent plan is missing.");
  }
  const acceptedSignature = await computePlanContentSignature(accepted);
  const parentSignature = await computePlanContentSignature(parent);
  if (
    acceptedSignature !== projection.planContentSignature ||
    target.afterPlanSignature !== acceptedSignature ||
    target.beforePlanSignature !== parentSignature
  ) {
    throw new ReviewIntegrityError("Undo plan signatures are tampered.");
  }
  const run = latestRunForProjection(projection);
  const undoKey = await sha256({
    kind: "undo_plan_review",
    reviewId,
    acceptedSignature,
    parentSignature,
  });
  const action: PlanUndoReviewAction = {
    id: await nextReviewId("undo_plan", undoKey, projection.auditSignature),
    targetKind: "plan",
    action: "undo",
    actor: "user",
    occurredAt: run.fixedClock,
    idempotencyKey: undoKey,
    deterministicForwardPatch: target.deterministicInversePatch,
    deterministicInversePatch: target.deterministicForwardPatch,
    proposalId: target.proposalId,
    planVersionId: target.planVersionId,
    beforePlanSignature: acceptedSignature,
    afterPlanSignature: parentSignature,
    reversalOf: reviewId,
  };
  const auditSignature = await nextAuditSignature(
    projection.auditSignature,
    action,
    parentSignature,
    projection.dreamOutputSignature,
  );
  const activePlan: PlanVersion = {
    ...parent,
    planContentSignature: parentSignature,
    ...(projection.dreamOutputSignature === undefined
      ? {}
      : { dreamOutputSignature: projection.dreamOutputSignature }),
    auditSignature,
  };
  const next: LabProjection = {
    ...projection,
    activePlan,
    planVersions: projection.planVersions.map((item) =>
      item.id === parent.id ? activePlan : item,
    ),
    proposals: projection.proposals.map((item) =>
      item.id === target.proposalId ? { ...item, reviewStatus: "undone" } : item,
    ),
    reviewActions: [...projection.reviewActions, action],
    planContentSignature: parentSignature,
    auditSignature,
  };
  return snapshotPlainData(withLastReview(next, action), "undonePlanProjection");
}

function inverseMemoryStatus(action: MemoryReviewAction): MemoryProposalStatus {
  const operation = action.deterministicInversePatch.find((item) =>
    item.path.endsWith("/status"),
  );
  if (
    operation === undefined ||
    operation.op === "remove" ||
    typeof operation.value !== "string" ||
    ![
      "needs_confirmation",
      "confirmed",
      "rejected",
      "deferred",
      "expired",
      "deleted",
      "undone",
    ].includes(operation.value)
  ) {
    throw new ReviewIntegrityError("Memory review inverse status is invalid.");
  }
  return operation.value as MemoryProposalStatus;
}

export async function undoMemoryReview(
  projectionInput: LabProjection,
  reviewId: ReviewActionId,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  const targetIndex = projection.reviewActions.findIndex(
    (item) => item.id === reviewId,
  );
  const target = projection.reviewActions[targetIndex];
  if (
    target === undefined ||
    target.targetKind !== "memory" ||
    target.action === "undo"
  ) {
    throw new ReviewStateError("Memory review is not undoable.");
  }
  const existing = projection.reviewActions.find(
    (item) =>
      item.targetKind === "memory" &&
      item.action === "undo" &&
      item.reversalOf === reviewId,
  );
  if (existing !== undefined) return projection as ReviewProjection;
  if (
    projection.reviewActions
      .slice(targetIndex + 1)
      .some(
        (item) =>
          item.targetKind === "memory" &&
          item.memoryProposalId === target.memoryProposalId,
      )
  ) {
    throw new ReviewStateError("Memory review has a successor and cannot be undone directly.");
  }
  const proposalIndex = projection.memoryProposals.findIndex(
    (item) => item.id === target.memoryProposalId,
  );
  if (proposalIndex < 0) {
    throw new ReviewIntegrityError("Memory proposal is missing during undo.");
  }
  const run = latestRunForProjection(projection);
  const restoredStatus =
    target.action === "confirm_memory" ? "undone" : inverseMemoryStatus(target);
  const undoKey = await sha256({
    kind: "undo_memory_review",
    reviewId,
    memoryProposalId: target.memoryProposalId,
    restoredStatus,
  });
  const action = {
    id: await nextReviewId("undo_memory", undoKey, projection.auditSignature),
    targetKind: "memory" as const,
    action: "undo" as const,
    actor: "user" as const,
    occurredAt: run.fixedClock,
    idempotencyKey: undoKey,
    deterministicForwardPatch: target.deterministicInversePatch,
    deterministicInversePatch: target.deterministicForwardPatch,
    memoryProposalId: target.memoryProposalId,
    reversalOf: reviewId,
  };
  const memoryProposals = projection.memoryProposals.slice();
  memoryProposals[proposalIndex] = {
    ...memoryProposals[proposalIndex]!,
    status: restoredStatus,
    decidedAt: run.fixedClock,
    decisionReason: `reversed:${reviewId}`,
  };
  const claims = projection.claims.map((claim) => {
    if (claim.id !== memoryProposals[proposalIndex]!.committedClaimId) return claim;
    if (target.action === "confirm_memory") {
      return {
        ...claim,
        status: "invalidated" as const,
        invalidatedAt: run.fixedClock,
      };
    }
    if (restoredStatus === "confirmed") {
      const restored = { ...claim, status: "confirmed" as const };
      delete restored.invalidatedAt;
      return restored;
    }
    return claim;
  });
  const auditSignature = await nextAuditSignature(
    projection.auditSignature,
    action,
    projection.planContentSignature,
    projection.dreamOutputSignature,
  );
  const next: LabProjection = {
    ...projection,
    memoryProposals,
    claims,
    reviewActions: [...projection.reviewActions, action],
    auditSignature,
  };
  return snapshotPlainData(withLastReview(next, action), "undoneMemoryProjection");
}
