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
import { validateEvidenceAnchor } from "./evidence";
import { validateScenarioPatch } from "./simulator";
import type {
  AllowedUse,
  Claim,
  Conflict,
  DreamFixture,
  DreamRun,
  EvidenceAnchor,
  FactualPremiseId,
  Hypothesis,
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
  Scenario,
  SourceRef,
} from "./types";
import { domainIds } from "./types";

const forbiddenObjectKeys = new Set(["__proto__", "prototype", "constructor"]);
const memoryAllowedUses = new Set<AllowedUse>([
  "personalization",
  "narration",
]);

function hasOnlyAllowedMemoryUses(uses: readonly unknown[]): boolean {
  return (
    new Set(uses).size === uses.length &&
    uses.every(
      (use) =>
        typeof use === "string" &&
        memoryAllowedUses.has(use as AllowedUse),
    )
  );
}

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
  /**
   * Review-local signed baseline.  Task 6 deliberately exposes several
   * duplicated signatures but does not retain the locale or a replayable
   * output payload on LabProjection.  Keeping the exact, defensive snapshots
   * here lets every later transition verify the bytes that were actually
   * signed instead of trusting those duplicate strings.
   */
  reviewIntegrity: ReviewIntegrityEnvelope;
  lastReview?: ReviewAction;
}

export interface ReviewIntegrityEnvelope {
  version: "1";
  locale: "zh-CN";
  fixture: DreamFixture;
  result: DreamRunResult;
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

function stableUnique<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values)].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
}

function reviewProjectionOf(projection: LabProjection): ReviewProjection {
  const candidate = projection as Partial<ReviewProjection>;
  if (
    candidate.reviewIntegrity === undefined ||
    candidate.reviewIntegrity.version !== "1" ||
    candidate.reviewIntegrity.locale !== "zh-CN"
  ) {
    throw new ReviewIntegrityError(
      "Review projection is missing its signed baseline envelope.",
    );
  }
  return projection as ReviewProjection;
}

async function validateFixtureEvidence(fixture: DreamFixture): Promise<void> {
  const policy = {
    requestedUse: "planning" as const,
    allowedConsentScopes: ["local_only", "trip", "account"] as const,
    maxSensitivity: "sensitive" as const,
    allowSynthetic: true,
    localOnly: true,
  };
  try {
    for (const anchor of fixture.evidenceAnchors) {
      await validateEvidenceAnchor(anchor, fixture.sources, {
        ...policy,
        allowedConsentScopes: [...policy.allowedConsentScopes],
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown evidence error";
    throw new ReviewIntegrityError(`Evidence anchor validation failed: ${message}`);
  }
}

function expectedScenarioPremises(
  proposal: Proposal,
  result: DreamRunResult,
): FactualPremiseId[] {
  const scenario = result.scenarios.find((item) => item.id === proposal.scenarioId);
  if (scenario === undefined) {
    throw new ReviewIntegrityError(`Proposal scenario ${proposal.scenarioId} is missing.`);
  }
  const linkedHypotheses = result.hypotheses.filter((item) =>
    scenario.hypothesisIds.includes(item.id),
  );
  return stableUnique<FactualPremiseId>([
    ...scenario.assumptions.flatMap((item) => item.sourcePremiseIds),
    ...scenario.simulationValues.flatMap((item) => item.sourcePremiseIds),
    ...linkedHypotheses.flatMap((item) => item.premiseIds),
  ]);
}

function expectedProposalEvidence(
  proposal: Proposal,
  result: DreamRunResult,
): Proposal["evidenceRefs"] {
  const scenario = result.scenarios.find((item) => item.id === proposal.scenarioId);
  if (scenario === undefined) {
    throw new ReviewIntegrityError(`Proposal scenario ${proposal.scenarioId} is missing.`);
  }
  const linkedHypotheses = result.hypotheses.filter((item) =>
    scenario.hypothesisIds.includes(item.id),
  );
  return stableUnique<Proposal["evidenceRefs"][number]>([
    ...result.conflicts.flatMap((item) => item.evidenceRefs),
    ...linkedHypotheses.flatMap((item) => item.evidenceRefs),
  ]);
}

async function assertSignedProposal(
  fixture: DreamFixture,
  result: DreamRunResult,
  proposal: Proposal,
): Promise<void> {
  const scenario = result.scenarios.find((item) => item.id === proposal.scenarioId);
  if (scenario === undefined) {
    throw new ReviewIntegrityError(`Proposal scenario ${proposal.scenarioId} is missing.`);
  }
  if (!canonicalEqual(proposal.requiredPremiseIds, expectedScenarioPremises(proposal, result))) {
    throw new ReviewIntegrityError("Proposal premise closure is not the exact scenario closure.");
  }
  if (!canonicalEqual(proposal.evidenceRefs, expectedProposalEvidence(proposal, result))) {
    throw new ReviewIntegrityError("Proposal evidence closure is not the exact relevant evidence closure.");
  }
  if (
    proposal.evidenceRefs.some(
      (id) => !fixture.evidenceAnchors.some((anchor) => anchor.id === id),
    )
  ) {
    throw new ReviewIntegrityError("Proposal evidence closure references a missing anchor.");
  }
  if (
    proposal.dreamRunId !== result.run.id ||
    proposal.basePlanVersionId !== fixture.plan.id ||
    proposal.inputSnapshotSignature !== result.inputSnapshotSignature
  ) {
    throw new ReviewIntegrityError("Proposal signed snapshot references are inconsistent.");
  }
  if (!canonicalEqual(proposal.planDiff, scenario.patch)) {
    throw new ReviewIntegrityError("Proposal patch does not match its signed scenario.");
  }
  assertSafePlanPatch(proposal.planDiff);
  const expectedValidation = await computeProposalValidationSignature(proposal, {
    engineVersion: result.run.engineVersion,
    ruleVersion: result.run.ruleVersion,
    schemaVersion: result.run.schemaVersion,
    planContentSignature: result.planContentSignature,
    scenarioMetrics: scenario.metrics,
    scenarioHardViolations: scenario.hardViolations,
  });
  if (expectedValidation !== proposal.validationSignature) {
    throw new ReviewIntegrityError("Proposal validation signature is tampered.");
  }
  if (
    (await computeProposalIdempotencyKey(proposal, expectedValidation)) !==
    proposal.idempotencyKey
  ) {
    throw new ReviewIntegrityError("Proposal idempotency key is tampered.");
  }
}

async function assertSignedMemoryProposal(
  fixture: DreamFixture,
  result: DreamRunResult,
  proposal: MemoryProposal,
): Promise<void> {
  const supportIds = proposal.supportEvidenceAnchors.map((item) => item.id);
  const counterIds = proposal.counterEvidenceAnchors.map((item) => item.id);
  if (
    supportIds.length === 0 ||
    new Set([...supportIds, ...counterIds]).size !==
      supportIds.length + counterIds.length ||
    !canonicalEqual(proposal.candidateClaim.evidenceRefs, supportIds)
  ) {
    throw new ReviewIntegrityError("Candidate memory evidence closure is invalid.");
  }
  for (const anchor of [
    ...proposal.supportEvidenceAnchors,
    ...proposal.counterEvidenceAnchors,
  ]) {
    const signedAnchor = fixture.evidenceAnchors.find((item) => item.id === anchor.id);
    if (signedAnchor === undefined || !canonicalEqual(signedAnchor, anchor)) {
      throw new ReviewIntegrityError(
        `Candidate memory evidence anchor ${anchor.id} failed exact closure.`,
      );
    }
  }
  if (
    proposal.status !== "needs_confirmation" ||
    proposal.scope !== "family-trip" ||
    proposal.candidateClaim.scope !== "family-trip" ||
    proposal.candidateClaim.status !== "candidate" ||
    !hasOnlyAllowedMemoryUses(proposal.allowedUses) ||
    !hasOnlyAllowedMemoryUses(proposal.candidateClaim.allowedUses) ||
    !canonicalEqual(proposal.allowedUses, proposal.candidateClaim.allowedUses) ||
    proposal.committedClaimId !== undefined
  ) {
    throw new ReviewIntegrityError("Candidate memory scope, state, or allowed uses are unsafe.");
  }
  const expectedKey = await sha256({
    kind: "memory_proposal",
    inputSnapshotSignature: result.inputSnapshotSignature,
    candidateClaim: proposal.candidateClaim,
    supportEvidenceAnchorIds: supportIds,
    counterEvidenceAnchorIds: counterIds,
    status: "needs_confirmation",
  });
  if (expectedKey !== proposal.idempotencyKey) {
    throw new ReviewIntegrityError("Memory proposal idempotency integrity failed.");
  }
}

async function validateSignedBaseline(
  fixture: DreamFixture,
  result: DreamRunResult,
  locale: "zh-CN",
): Promise<void> {
  // Evidence is checked before signatures so a maliciously re-signed bad
  // locator/hash is reported as the evidence-integrity failure it is.
  await validateFixtureEvidence(fixture);
  if (
    result.run.status !== "completed" ||
    result.dreamOutputSignature === undefined ||
    result.wakeReport === null ||
    result.error !== undefined
  ) {
    throw new ReviewStateError("Only a completed, successful dream can initialize review.");
  }
  if (
    result.run.engineVersion !== "dream-kernel-v1" ||
    result.run.ruleVersion !== "ota-golden-rules-v1" ||
    result.run.schemaVersion !== "1"
  ) {
    throw new ReviewIntegrityError("Dream engine, rule, or schema version is unsupported.");
  }
  const manifest = {
    snapshotId: fixture.id,
    fixedClock: fixture.fixedClock,
    timezone: fixture.timezone,
    seed: fixture.seed,
    engineVersion: result.run.engineVersion,
    ruleVersion: result.run.ruleVersion,
    schemaVersion: result.run.schemaVersion,
    locale,
    adapterMeta: result.run.adapterMeta,
    inputWatermark: result.run.inputWatermark,
  };
  const expectedInputSignature = await sha256({ manifest, fixture });
  if (
    result.run.snapshotId !== fixture.id ||
    result.run.fixedClock !== fixture.fixedClock ||
    result.run.timezone !== fixture.timezone ||
    result.run.seed !== fixture.seed ||
    result.run.id !==
      domainIds.dreamRun(`run_${expectedInputSignature.slice(0, 24)}`) ||
    result.run.inputSignature !== expectedInputSignature ||
    result.inputSignature !== expectedInputSignature ||
    result.inputSnapshotSignature !== expectedInputSignature ||
    result.signatures.inputSnapshotSignature !== expectedInputSignature ||
    result.run.inputWatermark !== result.inputWatermark
  ) {
    throw new ReviewIntegrityError("Dream input snapshot signature failed exact recomputation.");
  }
  if (
    result.run.latestWatermark !== result.latestWatermark ||
    result.run.newEventsPending !== result.newEventsPending ||
    typeof result.latestWatermark !== "string" ||
    result.latestWatermark.length === 0 ||
    result.newEventsPending !==
      (result.latestWatermark !== result.inputWatermark)
  ) {
    throw new ReviewIntegrityError(
      "Dream final watermark and pending-event integrity failed exact validation.",
    );
  }
  const expectedPlanSignature = await computePlanContentSignature(fixture.plan);
  if (
    result.planContentSignature !== expectedPlanSignature ||
    result.signatures.planContentSignature !== expectedPlanSignature
  ) {
    throw new ReviewIntegrityError("Fixture plan signature does not match the dream result.");
  }
  if (!canonicalEqual(result.stages, result.run.stageResults)) {
    throw new ReviewIntegrityError("Dream stage result mirrors are inconsistent.");
  }
  const validationSignatures = result.proposals.map(
    (proposal) => proposal.validationSignature,
  );
  if (
    !canonicalEqual(result.validationSignatures, validationSignatures) ||
    !canonicalEqual(result.signatures.validationSignatures, validationSignatures)
  ) {
    throw new ReviewIntegrityError("Proposal validation signature mirrors are inconsistent.");
  }
  const counts = {
    episodes: fixture.episodes.length,
    claims: result.claims.length,
    conflicts: result.conflicts.length,
    hypotheses: result.hypotheses.length,
    scenarios: result.scenarios.length,
    proposals: result.proposals.length,
  };
  if (
    !canonicalEqual(result.counts, counts) ||
    !canonicalEqual(result.wakeReport.counts, counts) ||
    result.wakeReport.runId !== result.run.id ||
    !canonicalEqual(
      result.wakeReport.conflictIds,
      result.conflicts.map((item) => item.id),
    ) ||
    !canonicalEqual(
      result.wakeReport.proposalIds,
      result.proposals.map((item) => item.id),
    ) ||
    !canonicalEqual(
      result.wakeReport.memoryProposalIds,
      result.memoryProposals.map((item) => item.id),
    )
  ) {
    throw new ReviewIntegrityError("Dream wake report mirrors are inconsistent.");
  }
  for (const proposal of result.proposals) {
    await assertSignedProposal(fixture, result, proposal);
  }
  for (const proposal of result.memoryProposals) {
    await assertSignedMemoryProposal(fixture, result, proposal);
  }
  const expectedDreamSignature = await sha256({
    inputSnapshotSignature: expectedInputSignature,
    planContentSignature: expectedPlanSignature,
    manifest: {
      snapshotId: fixture.id,
      fixedClock: fixture.fixedClock,
      timezone: fixture.timezone,
      seed: fixture.seed,
      engineVersion: result.run.engineVersion,
      ruleVersion: result.run.ruleVersion,
      schemaVersion: result.run.schemaVersion,
      adapterMeta: result.run.adapterMeta,
      inputWatermark: result.run.inputWatermark,
      locale,
    },
    stages: result.stages,
    claims: result.claims,
    conflicts: result.conflicts,
    hypotheses: result.hypotheses,
    scenarios: result.scenarios,
    proposals: result.proposals,
    memoryProposals: result.memoryProposals,
    wakeReport: result.wakeReport,
    narration: result.narration,
    watermark: {
      inputWatermark: result.inputWatermark,
      latestWatermark: result.latestWatermark,
      newEventsPending: result.newEventsPending,
    },
  });
  if (
    result.dreamOutputSignature !== expectedDreamSignature ||
    result.outputSignature !== expectedDreamSignature ||
    result.run.outputSignature !== expectedDreamSignature ||
    result.signatures.dreamOutputSignature !== expectedDreamSignature
  ) {
    throw new ReviewIntegrityError("Dream output signature failed exact recomputation.");
  }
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
  return { ...reviewProjectionOf(projection), lastReview };
}

export async function createLabProjection(
  fixtureInput: DreamFixture,
  resultInput: DreamRunResult,
): Promise<ReviewProjection> {
  const fixture = snapshotPlainData(fixtureInput, "fixture");
  const result = snapshotPlainData(resultInput, "dreamRunResult");
  await validateSignedBaseline(fixture, result, "zh-CN");
  // validateSignedBaseline guarantees this field, but retaining the guard keeps
  // TypeScript and hostile runtime input aligned.
  if (result.dreamOutputSignature === undefined) {
    throw new ReviewIntegrityError("Completed dream output signature is missing.");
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
  const projection: ReviewProjection = {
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
    reviewIntegrity: {
      version: "1",
      locale: "zh-CN",
      fixture,
      result,
    },
  };
  return snapshotPlainData(projection, "projection");
}

function jsonPatchValue(value: unknown, path: string): JsonValue {
  return snapshotPlainData(value, path) as JsonValue;
}

function mergedBaselineClaims(
  fixture: DreamFixture,
  result: DreamRunResult,
): Claim[] {
  return [
    ...fixture.claims,
    ...result.claims.filter(
      (claim) => !fixture.claims.some((item) => item.id === claim.id),
    ),
  ];
}

async function genesisAuditFor(
  fixture: DreamFixture,
  result: DreamRunResult,
): Promise<string> {
  if (result.dreamOutputSignature === undefined) {
    throw new ReviewIntegrityError("Signed baseline dream output is missing.");
  }
  return sha256({
    kind: "lab_projection_genesis",
    version: "1",
    fixtureId: fixture.id,
    snapshotSignature: result.inputSnapshotSignature,
    planContentSignature: result.planContentSignature,
    dreamOutputSignature: result.dreamOutputSignature,
  });
}

function memoryStatePatch(
  beforeProposal: MemoryProposal,
  afterProposal: MemoryProposal,
  beforeClaims: readonly Claim[],
  afterClaims: readonly Claim[],
  proposalIndex: number,
  prefix: string,
): PlanPatchOperation[] {
  const operations: PlanPatchOperation[] = [];
  if (!canonicalEqual(beforeProposal, afterProposal)) {
    operations.push({
      id: `${prefix}_proposal`,
      op: "replace",
      path: `/memoryProposals/${proposalIndex}`,
      value: jsonPatchValue(afterProposal, `${prefix}.memoryProposal`),
    });
  }
  const length = Math.max(beforeClaims.length, afterClaims.length);
  for (let index = 0; index < length; index += 1) {
    const before = beforeClaims[index];
    const after = afterClaims[index];
    if (before === undefined && after !== undefined) {
      operations.push({
        id: `${prefix}_claim_${index}`,
        op: "add",
        path: `/claims/${index}`,
        value: jsonPatchValue(after, `${prefix}.claim[${index}]`),
      });
    } else if (before !== undefined && after === undefined) {
      operations.push({
        id: `${prefix}_claim_${index}`,
        op: "remove",
        path: `/claims/${index}`,
      });
    } else if (
      before !== undefined &&
      after !== undefined &&
      !canonicalEqual(before, after)
    ) {
      operations.push({
        id: `${prefix}_claim_${index}`,
        op: "replace",
        path: `/claims/${index}`,
        value: jsonPatchValue(after, `${prefix}.claim[${index}]`),
      });
    }
  }
  return operations;
}

interface MemoryMutation {
  memoryProposal: MemoryProposal;
  claims: Claim[];
  forwardPatch: PlanPatchOperation[];
  inversePatch: PlanPatchOperation[];
}

function makeMemoryMutation(
  prior: MemoryProposal,
  next: MemoryProposal,
  priorClaims: readonly Claim[],
  nextClaims: readonly Claim[],
  proposalIndex: number,
  actionKind: string,
): MemoryMutation {
  return {
    memoryProposal: next,
    claims: nextClaims.slice(),
    forwardPatch: memoryStatePatch(
      prior,
      next,
      priorClaims,
      nextClaims,
      proposalIndex,
      `memory_${actionKind}`,
    ),
    inversePatch: memoryStatePatch(
      next,
      prior,
      nextClaims,
      priorClaims,
      proposalIndex,
      `memory_${actionKind}_inverse`,
    ),
  };
}

function nextAcceptedPlanId(
  planVersions: readonly PlanVersion[],
  proposal: Proposal,
): PlanVersion["id"] {
  const standard = domainIds.planVersion("plan_version_tokyo_v4_draft");
  if (!planVersions.some((plan) => plan.id === standard)) return standard;
  const proposalSuffix = proposal.id
    .replace(/^proposal_/u, "")
    .replace(/[^a-zA-Z0-9_]/gu, "_");
  const proposalId = domainIds.planVersion(
    `plan_version_tokyo_v4_draft_${proposalSuffix}`,
  );
  if (!planVersions.some((plan) => plan.id === proposalId)) return proposalId;
  return domainIds.planVersion(
    `${proposalId}_${proposal.idempotencyKey.slice(0, 12)}`,
  );
}

function fixtureForPlan(
  projection: ReviewProjection,
  plan: PlanVersion,
): DreamFixture {
  return {
    ...projection.reviewIntegrity.fixture,
    plan,
  };
}

function expectedActivePlanView(
  stored: PlanVersion,
  planContentSignature: string,
  dreamOutputSignature: string | undefined,
  auditSignature: string,
): PlanVersion {
  return {
    ...stored,
    planContentSignature,
    ...(dreamOutputSignature === undefined ? {} : { dreamOutputSignature }),
    auditSignature,
  };
}

interface PlanReplayEffect {
  action: PlanReviewAction;
  plan: PlanVersion;
  parent: PlanVersion;
}

interface MemoryReplayEffect {
  action: MemoryReviewAction;
  beforeProposal: MemoryProposal;
  afterProposal: MemoryProposal;
  beforeClaims: Claim[];
  afterClaims: Claim[];
}

interface ReviewReplayState {
  planVersions: PlanVersion[];
  activePlan: PlanVersion;
  dreamRuns: DreamRun[];
  conflicts: Conflict[];
  hypotheses: Hypothesis[];
  scenarios: Scenario[];
  proposals: Proposal[];
  memoryProposals: MemoryProposal[];
  claims: Claim[];
  planContentSignature: string;
  auditSignature: string;
  planEffects: Map<string, PlanReplayEffect>;
  memoryEffects: Map<string, MemoryReplayEffect>;
  reversedReviews: Set<string>;
}

interface ArtifactDependencyState {
  dreamRuns: DreamRun[];
  conflicts: Conflict[];
  hypotheses: Hypothesis[];
  scenarios: Scenario[];
  proposals: Proposal[];
}

interface DependencyInvalidationResult extends ArtifactDependencyState {
  forwardPatch: PlanPatchOperation[];
  inversePatch: PlanPatchOperation[];
}

function dependencyPatch(
  id: string,
  path: string,
  value: JsonValue,
): PlanPatchOperation {
  return { id, op: "replace", path, value };
}

/**
 * Invalidates only artifacts that can be reached from the withdrawn plan head.
 * The accepted proposal and its scenario are review-source artifacts, so they
 * are closed explicitly. Sibling branches from the same frozen run remain
 * reviewable. A later run is stale only when one of its proposals names the
 * withdrawn version as its base; its stage outputs provide the exact closure
 * for conflicts, hypotheses, scenarios, and proposals.
 */
function invalidatePlanDependencies(
  input: ArtifactDependencyState,
  withdrawnPlanId: PlanVersion["id"],
  sourceProposalId: Proposal["id"],
): DependencyInvalidationResult {
  const dreamRuns = input.dreamRuns.slice();
  const conflicts = input.conflicts.slice();
  const hypotheses = input.hypotheses.slice();
  const scenarios = input.scenarios.slice();
  const proposals = input.proposals.slice();
  const forwardPatch: PlanPatchOperation[] = [];
  const inversePatch: PlanPatchOperation[] = [];

  const record = (
    collection: string,
    index: number,
    field: string,
    before: JsonValue,
    after: JsonValue,
  ): void => {
    if (canonicalEqual(before, after)) return;
    const suffix = `${collection}_${index}_${field}`;
    const path = `/${collection}/${index}/${field}`;
    forwardPatch.push(
      dependencyPatch(`dependency_undo_${suffix}`, path, after),
    );
    inversePatch.unshift(
      dependencyPatch(`dependency_restore_${suffix}`, path, before),
    );
  };

  const sourceIndex = proposals.findIndex(
    (proposal) => proposal.id === sourceProposalId,
  );
  const sourceProposal = proposals[sourceIndex];
  if (sourceProposal === undefined) {
    throw new ReviewIntegrityError(
      `Undo source proposal ${sourceProposalId} is missing.`,
    );
  }
  record(
    "proposals",
    sourceIndex,
    "reviewStatus",
    sourceProposal.reviewStatus,
    "undone",
  );
  proposals[sourceIndex] = { ...sourceProposal, reviewStatus: "undone" };

  const sourceScenarioIndex = scenarios.findIndex(
    (scenario) => scenario.id === sourceProposal.scenarioId,
  );
  const sourceScenario = scenarios[sourceScenarioIndex];
  if (sourceScenario === undefined) {
    throw new ReviewIntegrityError(
      `Undo source scenario ${sourceProposal.scenarioId} is missing.`,
    );
  }
  record(
    "scenarios",
    sourceScenarioIndex,
    "status",
    sourceScenario.status,
    "needs_refresh",
  );
  record(
    "scenarios",
    sourceScenarioIndex,
    "feasible",
    sourceScenario.feasible,
    false,
  );
  record(
    "scenarios",
    sourceScenarioIndex,
    "zeroHardConflict",
    sourceScenario.zeroHardConflict,
    false,
  );
  scenarios[sourceScenarioIndex] = {
    ...sourceScenario,
    status: "needs_refresh",
    feasible: false,
    zeroHardConflict: false,
  };

  const dependentProposals = proposals.filter(
    (proposal) => proposal.basePlanVersionId === withdrawnPlanId,
  );
  const dependentRunIds = new Set(
    dependentProposals.map((proposal) => proposal.dreamRunId),
  );
  const dependentOutputIds = new Set<string>();
  for (let index = 0; index < dreamRuns.length; index += 1) {
    const run = dreamRuns[index]!;
    if (!dependentRunIds.has(run.id)) continue;
    for (const stage of run.stageResults) {
      for (const id of stage.outputIds) dependentOutputIds.add(id);
    }
    record("dreamRuns", index, "status", run.status, "stale_snapshot");
    dreamRuns[index] = { ...run, status: "stale_snapshot" };
  }

  for (let index = 0; index < conflicts.length; index += 1) {
    const conflict = conflicts[index]!;
    if (!dependentOutputIds.has(conflict.id)) continue;
    record("conflicts", index, "status", conflict.status, "invalidated");
    conflicts[index] = { ...conflict, status: "invalidated" };
  }
  for (let index = 0; index < hypotheses.length; index += 1) {
    const hypothesis = hypotheses[index]!;
    if (!dependentOutputIds.has(hypothesis.id)) continue;
    record("hypotheses", index, "status", hypothesis.status, "expired");
    hypotheses[index] = { ...hypothesis, status: "expired" };
  }
  for (let index = 0; index < scenarios.length; index += 1) {
    const scenario = scenarios[index]!;
    if (
      scenario.id === sourceScenario.id ||
      !dependentOutputIds.has(scenario.id)
    ) {
      continue;
    }
    record("scenarios", index, "status", scenario.status, "needs_refresh");
    record("scenarios", index, "feasible", scenario.feasible, false);
    record(
      "scenarios",
      index,
      "zeroHardConflict",
      scenario.zeroHardConflict,
      false,
    );
    scenarios[index] = {
      ...scenario,
      status: "needs_refresh",
      feasible: false,
      zeroHardConflict: false,
    };
  }
  for (let index = 0; index < proposals.length; index += 1) {
    const proposal = proposals[index]!;
    if (
      proposal.id === sourceProposal.id ||
      (!dependentOutputIds.has(proposal.id) &&
        proposal.basePlanVersionId !== withdrawnPlanId)
    ) {
      continue;
    }
    record(
      "proposals",
      index,
      "reviewStatus",
      proposal.reviewStatus,
      "stale",
    );
    proposals[index] = { ...proposal, reviewStatus: "stale" };
  }

  return {
    dreamRuns,
    conflicts,
    hypotheses,
    scenarios,
    proposals,
    forwardPatch,
    inversePatch,
  };
}

function assertReplayAction(
  actual: ReviewAction,
  expected: ReviewAction,
): void {
  if (!canonicalEqual(actual, expected)) {
    throw new ReviewIntegrityError(
      `Review audit ledger action ${actual.id} failed semantic replay.`,
    );
  }
}

function replayProposal(
  state: ReviewReplayState,
  proposalId: Proposal["id"],
): { proposal: Proposal; index: number } {
  const index = state.proposals.findIndex((proposal) => proposal.id === proposalId);
  const proposal = state.proposals[index];
  if (proposal === undefined) {
    throw new ReviewIntegrityError(`Review proposal ${proposalId} is missing.`);
  }
  return { proposal, index };
}

function replayMemoryProposal(
  state: ReviewReplayState,
  proposalId: MemoryProposal["id"],
): { proposal: MemoryProposal; index: number } {
  const index = state.memoryProposals.findIndex(
    (proposal) => proposal.id === proposalId,
  );
  const proposal = state.memoryProposals[index];
  if (proposal === undefined) {
    throw new ReviewIntegrityError(`Review memory proposal ${proposalId} is missing.`);
  }
  return { proposal, index };
}

async function replayAcceptPlan(
  projection: ReviewProjection,
  state: ReviewReplayState,
  action: PlanReviewAction,
): Promise<void> {
  const { proposal, index } = replayProposal(state, action.proposalId);
  if (
    proposal.reviewStatus !== "ready" ||
    proposal.basePlanVersionId !== state.activePlan.id
  ) {
    throw new ReviewIntegrityError("Accepted proposal was not ready at its replay point.");
  }
  const scenario = state.scenarios.find(
    (item) => item.id === proposal.scenarioId,
  );
  if (
    scenario === undefined ||
    scenario.status !== "feasible" ||
    !scenario.feasible ||
    !scenario.zeroHardConflict ||
    scenario.hardViolations.length !== 0
  ) {
    throw new ReviewIntegrityError("Accepted proposal scenario failed replay feasibility.");
  }
  assertSafePlanPatch(proposal.planDiff);
  const validation = validateScenarioPatch(
    fixtureForPlan(projection, state.activePlan),
    proposal.planDiff,
  );
  if (!validation.valid || validation.hardViolations.length !== 0) {
    throw new ReviewIntegrityError("Accepted plan patch failed deterministic replay.");
  }
  const inversePatch = inversePlanPatch(state.activePlan, proposal.planDiff);
  const planId = nextAcceptedPlanId(state.planVersions, proposal);
  const planCore: PlanVersion = {
    ...validation.patchedPlan,
    id: planId,
    version: state.activePlan.version + 1,
    label: `${validation.patchedPlan.destination}家庭行程 V${state.activePlan.version + 1} Draft`,
    status: "draft",
    createdAt: action.occurredAt,
    parentVersionId: state.activePlan.id,
    sourceProposalId: proposal.id,
    validationResult: {
      id: `validation_${proposal.id}`,
      valid: true,
      hardViolationIds: [],
      checkedAt: action.occurredAt,
    },
  };
  delete planCore.planContentSignature;
  delete planCore.dreamOutputSignature;
  delete planCore.auditSignature;
  const afterSignature = await computePlanContentSignature(planCore);
  const expected: PlanReviewAction = {
    id: await nextReviewId(
      "accept_plan",
      proposal.idempotencyKey,
      state.auditSignature,
    ),
    targetKind: "plan",
    action: "accept_plan",
    actor: "user",
    occurredAt: projection.reviewIntegrity.result.run.fixedClock,
    idempotencyKey: proposal.idempotencyKey,
    deterministicForwardPatch: proposal.planDiff,
    deterministicInversePatch: inversePatch,
    proposalId: proposal.id,
    planVersionId: planId,
    beforePlanSignature: state.planContentSignature,
    afterPlanSignature: afterSignature,
  };
  assertReplayAction(action, expected);
  const auditSignature = await nextAuditSignature(
    state.auditSignature,
    expected,
    afterSignature,
    projection.dreamOutputSignature,
  );
  const acceptedPlan: PlanVersion = {
    ...planCore,
    planContentSignature: afterSignature,
    ...(projection.dreamOutputSignature === undefined
      ? {}
      : { dreamOutputSignature: projection.dreamOutputSignature }),
    auditSignature,
  };
  state.planVersions.push(acceptedPlan);
  state.activePlan = acceptedPlan;
  state.proposals[index] = { ...proposal, reviewStatus: "accepted" };
  state.planContentSignature = afterSignature;
  state.auditSignature = auditSignature;
  state.planEffects.set(action.id, {
    action: expected,
    plan: acceptedPlan,
    parent: state.planVersions.find((plan) => plan.id === planCore.parentVersionId)!,
  });
}

async function replayEditPlan(
  projection: ReviewProjection,
  state: ReviewReplayState,
  action: PlanReviewAction,
): Promise<void> {
  if (
    action.planVersionId === undefined ||
    action.beforePlanSignature === undefined ||
    action.afterPlanSignature === undefined
  ) {
    throw new ReviewIntegrityError("Edited plan action is incomplete.");
  }
  const { proposal } = replayProposal(state, action.proposalId);
  assertSafePlanPatch(action.deterministicForwardPatch);
  const inversePatch = inversePlanPatch(
    state.activePlan,
    action.deterministicForwardPatch,
  );
  const validation = validateScenarioPatch(
    fixtureForPlan(projection, state.activePlan),
    action.deterministicForwardPatch,
  );
  if (!validation.valid || validation.hardViolations.length !== 0) {
    throw new ReviewIntegrityError("Edited plan failed deterministic replay.");
  }
  const planCore: PlanVersion = {
    ...validation.patchedPlan,
    id: action.planVersionId,
    version: state.activePlan.version + 1,
    label: `${validation.patchedPlan.destination}家庭行程 V${state.activePlan.version + 1} Draft`,
    status: "draft",
    createdAt: action.occurredAt,
    parentVersionId: state.activePlan.id,
    sourceProposalId: proposal.id,
    validationResult: {
      id: `validation_${proposal.id}`,
      valid: true,
      hardViolationIds: [],
      checkedAt: action.occurredAt,
    },
  };
  delete planCore.planContentSignature;
  delete planCore.dreamOutputSignature;
  delete planCore.auditSignature;
  const afterSignature = await computePlanContentSignature(planCore);
  const expected: PlanReviewAction = {
    ...action,
    id: await nextReviewId("edit_plan", action.idempotencyKey, state.auditSignature),
    targetKind: "plan",
    action: "edit_plan",
    actor: "user",
    occurredAt: projection.reviewIntegrity.result.run.fixedClock,
    deterministicInversePatch: inversePatch,
    beforePlanSignature: state.planContentSignature,
    afterPlanSignature: afterSignature,
  };
  assertReplayAction(action, expected);
  const auditSignature = await nextAuditSignature(
    state.auditSignature,
    expected,
    afterSignature,
    projection.dreamOutputSignature,
  );
  const editedPlan: PlanVersion = {
    ...planCore,
    planContentSignature: afterSignature,
    ...(projection.dreamOutputSignature === undefined
      ? {}
      : { dreamOutputSignature: projection.dreamOutputSignature }),
    auditSignature,
  };
  const parent = state.activePlan;
  state.planVersions.push(editedPlan);
  state.activePlan = editedPlan;
  state.planContentSignature = afterSignature;
  state.auditSignature = auditSignature;
  state.planEffects.set(action.id, { action: expected, plan: editedPlan, parent });
}

async function replayUndoPlan(
  projection: ReviewProjection,
  state: ReviewReplayState,
  action: PlanUndoReviewAction,
): Promise<void> {
  if (state.reversedReviews.has(action.reversalOf)) {
    throw new ReviewIntegrityError("Plan review has more than one reversal.");
  }
  const effect = state.planEffects.get(action.reversalOf);
  if (
    effect === undefined ||
    effect.action.action !== "accept_plan" ||
    state.activePlan.id !== effect.plan.id
  ) {
    throw new ReviewIntegrityError("Plan reversal target is missing or is not the active leaf.");
  }
  const acceptedSignature = await computePlanContentSignature(effect.plan);
  const parentSignature = await computePlanContentSignature(effect.parent);
  const undoKey = await sha256({
    kind: "undo_plan_review",
    reviewId: action.reversalOf,
    acceptedSignature,
    parentSignature,
  });
  const invalidation = invalidatePlanDependencies(
    state,
    effect.plan.id,
    effect.action.proposalId,
  );
  const expected: PlanUndoReviewAction = {
    id: await nextReviewId("undo_plan", undoKey, state.auditSignature),
    targetKind: "plan",
    action: "undo",
    actor: "user",
    occurredAt: projection.reviewIntegrity.result.run.fixedClock,
    idempotencyKey: undoKey,
    deterministicForwardPatch: [
      ...effect.action.deterministicInversePatch,
      ...invalidation.forwardPatch,
    ],
    deterministicInversePatch: [
      ...invalidation.inversePatch,
      ...effect.action.deterministicForwardPatch,
    ],
    proposalId: effect.action.proposalId,
    planVersionId: effect.action.planVersionId,
    beforePlanSignature: acceptedSignature,
    afterPlanSignature: parentSignature,
    reversalOf: action.reversalOf,
  };
  assertReplayAction(action, expected);
  const auditSignature = await nextAuditSignature(
    state.auditSignature,
    expected,
    parentSignature,
    projection.dreamOutputSignature,
  );
  state.dreamRuns = invalidation.dreamRuns;
  state.conflicts = invalidation.conflicts;
  state.hypotheses = invalidation.hypotheses;
  state.scenarios = invalidation.scenarios;
  state.proposals = invalidation.proposals;
  state.activePlan = expectedActivePlanView(
    effect.parent,
    parentSignature,
    projection.dreamOutputSignature,
    auditSignature,
  );
  state.planContentSignature = parentSignature;
  state.auditSignature = auditSignature;
  state.reversedReviews.add(action.reversalOf);
}

function decisionStatus(action: MemoryReviewAction["action"]): MemoryProposalStatus {
  switch (action) {
    case "confirm_memory":
      return "confirmed";
    case "reject_memory":
      return "rejected";
    case "defer_memory":
      return "deferred";
    case "expire_memory":
      return "expired";
    case "delete_memory":
      return "deleted";
  }
}

function claimForConfirmedMemory(proposal: MemoryProposal): Claim {
  return {
    ...proposal.candidateClaim,
    status: "confirmed",
    scope: "family-trip",
    allowedUses: proposal.allowedUses,
  };
}

function materializeMemoryDecision(
  proposal: MemoryProposal,
  proposalIndex: number,
  claimsInput: readonly Claim[],
  actionKind: MemoryReviewAction["action"],
  occurredAt: string,
  reason?: string,
): MemoryMutation {
  const nextStatus = decisionStatus(actionKind);
  const next: MemoryProposal = {
    ...proposal,
    status: nextStatus,
    decidedAt: occurredAt,
    ...(reason === undefined ? {} : { decisionReason: reason }),
  };
  const claims = claimsInput.slice();
  if (actionKind === "confirm_memory") {
    const claim = claimForConfirmedMemory(proposal);
    if (claims.some((item) => item.id === claim.id)) {
      throw new ReviewIntegrityError(`Committed claim ${claim.id} already exists.`);
    }
    next.committedClaimId = proposal.candidateClaim.id;
    claims.push(claim);
  } else if (actionKind === "delete_memory" && proposal.committedClaimId !== undefined) {
    if (proposal.committedClaimId !== proposal.candidateClaim.id) {
      throw new ReviewIntegrityError("Committed memory claim identity was hijacked.");
    }
    const claimIndex = claims.findIndex(
      (claim) => claim.id === proposal.candidateClaim.id,
    );
    if (claimIndex < 0) {
      throw new ReviewIntegrityError("Committed memory claim is missing during delete.");
    }
    claims[claimIndex] = {
      ...claims[claimIndex]!,
      status: "invalidated",
      invalidatedAt: occurredAt,
    };
  }
  return makeMemoryMutation(
    proposal,
    next,
    claimsInput,
    claims,
    proposalIndex,
    actionKind,
  );
}

async function replayMemoryDecision(
  projection: ReviewProjection,
  state: ReviewReplayState,
  action: MemoryReviewAction,
): Promise<void> {
  const beforeClaims = state.claims.slice();
  const { proposal, index } = replayMemoryProposal(state, action.memoryProposalId);
  const signed = projection.reviewIntegrity.result.memoryProposals.find(
    (item) => item.id === proposal.id,
  );
  if (signed === undefined || !sameMemoryIdentity(proposal, signed)) {
    throw new ReviewIntegrityError("Memory review no longer matches its signed candidate.");
  }
  if (
    ["confirm_memory", "reject_memory", "defer_memory"].includes(action.action) &&
    proposal.status !== "needs_confirmation"
  ) {
    throw new ReviewIntegrityError("Memory decision did not start from needs_confirmation.");
  }
  const clock = requireInstant(
    projection.reviewIntegrity.result.run.fixedClock,
    "Dream run fixed clock",
  );
  const requiresCurrent = [
    "confirm_memory",
    "reject_memory",
    "defer_memory",
  ].includes(action.action);
  if (
    requiresCurrent &&
    projection.reviewIntegrity.result.run.newEventsPending
  ) {
    throw new ReviewIntegrityError(
      "Current memory review cannot replay while new events are pending.",
    );
  }
  if (requiresCurrent) {
    try {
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
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown time-window error";
      throw new ReviewIntegrityError(
        `Memory semantic replay violated its current-window gate: ${message}`,
      );
    }
  }
  if (
    action.action === "expire_memory" &&
    (proposal.status !== "needs_confirmation" && proposal.status !== "deferred")
  ) {
    throw new ReviewIntegrityError("Expired memory did not start pending or deferred.");
  }
  if (
    action.action === "expire_memory" &&
    requireInstant(proposal.expiresAt, "Memory proposal expiry") > clock
  ) {
    throw new ReviewIntegrityError("Memory expiration action ran before its TTL.");
  }
  if (
    action.action === "delete_memory" &&
    (proposal.status === "deleted" || proposal.status === "undone")
  ) {
    throw new ReviewIntegrityError("Deleted memory was already terminal.");
  }
  const reason =
    action.action === "expire_memory" ? "deterministic_expiry" : action.reason;
  const mutation = materializeMemoryDecision(
    proposal,
    index,
    state.claims,
    action.action,
    projection.reviewIntegrity.result.run.fixedClock,
    reason,
  );
  const nextStatus = decisionStatus(action.action);
  const reviewKey = await sha256({
    kind: action.action,
    memoryProposalId: proposal.id,
    memoryIdempotencyKey: signed.idempotencyKey,
    priorStatus: proposal.status,
    nextStatus,
    ...(reason === undefined ? {} : { reason }),
  });
  const expected: MemoryReviewAction = {
    id: await nextReviewId(action.action, reviewKey, state.auditSignature),
    targetKind: "memory",
    action: action.action,
    actor: action.action === "expire_memory" ? "system" : "user",
    ...(reason === undefined ? {} : { reason }),
    occurredAt: projection.reviewIntegrity.result.run.fixedClock,
    idempotencyKey: reviewKey,
    deterministicForwardPatch: mutation.forwardPatch,
    deterministicInversePatch: mutation.inversePatch,
    memoryProposalId: proposal.id,
  };
  assertReplayAction(action, expected);
  const auditSignature = await nextAuditSignature(
    state.auditSignature,
    expected,
    state.planContentSignature,
    projection.dreamOutputSignature,
  );
  state.memoryProposals[index] = mutation.memoryProposal;
  state.claims = mutation.claims;
  state.auditSignature = auditSignature;
  state.memoryEffects.set(action.id, {
    action: expected,
    beforeProposal: proposal,
    afterProposal: mutation.memoryProposal,
    beforeClaims,
    afterClaims: mutation.claims,
  });
}

async function replayUndoMemory(
  projection: ReviewProjection,
  state: ReviewReplayState,
  action: Extract<ReviewAction, { targetKind: "memory"; action: "undo" }>,
): Promise<void> {
  if (state.reversedReviews.has(action.reversalOf)) {
    throw new ReviewIntegrityError("Memory review has more than one reversal.");
  }
  const effect = state.memoryEffects.get(action.reversalOf);
  if (effect === undefined || effect.action.memoryProposalId !== action.memoryProposalId) {
    throw new ReviewIntegrityError("Memory reversal target is missing or mismatched.");
  }
  const { proposal, index } = replayMemoryProposal(state, action.memoryProposalId);
  if (!canonicalEqual(proposal, effect.afterProposal)) {
    throw new ReviewIntegrityError("Memory reversal target has a successor.");
  }
  const clock = requireInstant(
    projection.reviewIntegrity.result.run.fixedClock,
    "Dream run fixed clock",
  );
  let restored: MemoryProposal;
  let claims: Claim[];
  if (effect.action.action === "confirm_memory") {
    restored = {
      ...proposal,
      status: "undone",
      decidedAt: projection.reviewIntegrity.result.run.fixedClock,
      decisionReason: `reversed:${action.reversalOf}`,
    };
    claims = state.claims.map((claim) =>
      claim.id === proposal.candidateClaim.id
        ? {
            ...claim,
            status: "invalidated" as const,
            invalidatedAt: projection.reviewIntegrity.result.run.fixedClock,
          }
        : claim,
    );
  } else {
    if (
      (effect.beforeProposal.status === "needs_confirmation" ||
        effect.beforeProposal.status === "deferred") &&
      requireInstant(effect.beforeProposal.expiresAt, "Memory proposal expiry") <= clock
    ) {
      throw new ReviewIntegrityError(
        "Memory cannot be reversed into an already-expired pending state.",
      );
    }
    restored = effect.beforeProposal;
    claims = effect.beforeClaims;
  }
  const mutation = makeMemoryMutation(
    proposal,
    restored,
    state.claims,
    claims,
    index,
    "undo",
  );
  const restoredStatus = restored.status;
  const undoKey = await sha256({
    kind: "undo_memory_review",
    reviewId: action.reversalOf,
    memoryProposalId: proposal.id,
    restoredStatus,
  });
  const expected: Extract<ReviewAction, { targetKind: "memory"; action: "undo" }> = {
    id: await nextReviewId("undo_memory", undoKey, state.auditSignature),
    targetKind: "memory",
    action: "undo",
    actor: "user",
    occurredAt: projection.reviewIntegrity.result.run.fixedClock,
    idempotencyKey: undoKey,
    deterministicForwardPatch: mutation.forwardPatch,
    deterministicInversePatch: mutation.inversePatch,
    memoryProposalId: proposal.id,
    reversalOf: action.reversalOf,
  };
  assertReplayAction(action, expected);
  const auditSignature = await nextAuditSignature(
    state.auditSignature,
    expected,
    state.planContentSignature,
    projection.dreamOutputSignature,
  );
  state.memoryProposals[index] = mutation.memoryProposal;
  state.claims = mutation.claims;
  state.auditSignature = auditSignature;
  state.reversedReviews.add(action.reversalOf);
}

function assertUniqueIds(
  values: readonly { id: string }[],
  label: string,
): void {
  if (new Set(values.map((item) => item.id)).size !== values.length) {
    throw new ReviewIntegrityError(`${label} contains duplicate IDs.`);
  }
}

export async function verifyReviewProjection(
  projectionInput: LabProjection,
): Promise<void> {
  const projection = reviewProjectionOf(
    snapshotPlainData(projectionInput, "projection"),
  );
  const { fixture, result, locale } = projection.reviewIntegrity;
  await validateSignedBaseline(fixture, result, locale);
  if (result.dreamOutputSignature === undefined) {
    throw new ReviewIntegrityError("Signed baseline dream output is missing.");
  }
  if (
    projection.id !==
      domainIds.labProjection(`projection_${fixture.id.replace(/^fixture_/u, "")}`) ||
    projection.fixtureId !== fixture.id ||
    !canonicalEqual(projection.episodes, fixture.episodes) ||
    !canonicalEqual(projection.sources, fixture.sources) ||
    !canonicalEqual(projection.evidenceAnchors, fixture.evidenceAnchors) ||
    !canonicalEqual(projection.constraints, fixture.constraints) ||
    !canonicalEqual(projection.inventory, fixture.inventory) ||
    projection.snapshotSignature !== result.inputSnapshotSignature ||
    projection.dreamOutputSignature !== result.dreamOutputSignature
  ) {
    throw new ReviewIntegrityError(
      "Projection immutable signed snapshot payload failed baseline integrity validation.",
    );
  }
  assertUniqueIds(projection.planVersions, "Plan history");
  assertUniqueIds(projection.proposals, "Proposal projection");
  assertUniqueIds(projection.memoryProposals, "Memory proposal projection");
  assertUniqueIds(projection.reviewActions, "Review audit ledger");

  const genesisAudit = await genesisAuditFor(fixture, result);
  const basePlan: PlanVersion = {
    ...fixture.plan,
    planContentSignature: result.planContentSignature,
    dreamOutputSignature: result.dreamOutputSignature,
    auditSignature: genesisAudit,
  };
  const state: ReviewReplayState = {
    planVersions: [basePlan],
    activePlan: basePlan,
    dreamRuns: snapshotPlainData([result.run], "replay.dreamRuns"),
    conflicts: snapshotPlainData(result.conflicts, "replay.conflicts"),
    hypotheses: snapshotPlainData(result.hypotheses, "replay.hypotheses"),
    scenarios: snapshotPlainData(result.scenarios, "replay.scenarios"),
    proposals: snapshotPlainData(result.proposals, "replay.proposals"),
    memoryProposals: snapshotPlainData(
      result.memoryProposals,
      "replay.memoryProposals",
    ),
    claims: snapshotPlainData(
      mergedBaselineClaims(fixture, result),
      "replay.claims",
    ),
    planContentSignature: result.planContentSignature,
    auditSignature: genesisAudit,
    planEffects: new Map(),
    memoryEffects: new Map(),
    reversedReviews: new Set(),
  };
  for (const action of projection.reviewActions) {
    if (action.targetKind === "plan") {
      if (action.action === "accept_plan") {
        await replayAcceptPlan(projection, state, action);
      } else if (action.action === "edit_plan") {
        throw new ReviewIntegrityError(
          "Plan edit ledger actions are unsupported until a signed public edit API exists.",
        );
      } else if (action.action === "undo") {
        await replayUndoPlan(projection, state, action);
      } else {
        throw new ReviewIntegrityError(
          `Unsupported plan ledger action ${action.action}.`,
        );
      }
    } else if (action.action === "undo") {
      await replayUndoMemory(projection, state, action);
    } else {
      await replayMemoryDecision(projection, state, action);
    }
  }
  const tail = projection.reviewActions.at(-1);
  if (
    !canonicalEqual(projection.planVersions, state.planVersions) ||
    !canonicalEqual(projection.activePlan, state.activePlan) ||
    !canonicalEqual(projection.dreamRuns, state.dreamRuns) ||
    !canonicalEqual(projection.conflicts, state.conflicts) ||
    !canonicalEqual(projection.hypotheses, state.hypotheses) ||
    !canonicalEqual(projection.scenarios, state.scenarios) ||
    !canonicalEqual(projection.proposals, state.proposals) ||
    !canonicalEqual(projection.memoryProposals, state.memoryProposals) ||
    !canonicalEqual(projection.claims, state.claims) ||
    projection.planContentSignature !== state.planContentSignature ||
    projection.auditSignature !== state.auditSignature ||
    (tail === undefined
      ? projection.lastReview !== undefined
      : !canonicalEqual(projection.lastReview, tail))
  ) {
    throw new ReviewIntegrityError(
      "Review audit integrity replay does not reproduce the materialized projection.",
    );
  }
}

async function assertProposalReady(
  projection: LabProjection,
  proposal: Proposal,
): Promise<{
  run: DreamRun;
  patchedPlan: PlanVersion;
  inversePatch: PlanPatchOperation[];
}> {
  await verifyReviewProjection(projection);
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

  const fixture = fixtureForPlan(reviewProjectionOf(projection), projection.activePlan);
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

  const planId = nextAcceptedPlanId(projection.planVersions, proposal);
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
  requireCurrent = true,
): Promise<{ stored: MemoryProposal; run: DreamRun; clock: number }> {
  await verifyReviewProjection(projection);
  const stored = projection.memoryProposals.find((item) => item.id === proposal.id);
  if (stored === undefined || !sameMemoryIdentity(stored, proposal)) {
    throw new ReviewIntegrityError("Memory proposal input is tampered or stale.");
  }
  const run = latestRunForProjection(projection);
  const clock = requireInstant(run.fixedClock, "Dream run fixed clock");
  if (requireCurrent && run.newEventsPending) {
    throw new StaleProposalError(
      "Candidate memory requires refresh because new events are pending.",
    );
  }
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
    !hasOnlyAllowedMemoryUses(proposal.allowedUses) ||
    !hasOnlyAllowedMemoryUses(proposal.candidateClaim.allowedUses) ||
    !canonicalEqual(proposal.allowedUses, proposal.candidateClaim.allowedUses)
  ) {
    throw new ReviewIntegrityError("Candidate memory scope or allowed uses are unsafe.");
  }
  if (requireCurrent) {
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
  }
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
): Promise<ReviewProjection> {
  const index = projection.memoryProposals.findIndex((item) => item.id === proposal.id);
  if (index < 0) throw new ReviewIntegrityError("Memory proposal is missing.");
  const prior = projection.memoryProposals[index]!;
  if (decisionStatus(actionKind) !== nextStatus) {
    throw new ReviewIntegrityError("Memory decision status does not match its action.");
  }
  const mutation = materializeMemoryDecision(
    prior,
    index,
    projection.claims,
    actionKind,
    run.fixedClock,
    reason,
  );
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
    deterministicForwardPatch: mutation.forwardPatch,
    deterministicInversePatch: mutation.inversePatch,
    memoryProposalId: proposal.id,
  };
  const auditSignature = await nextAuditSignature(
    projection.auditSignature,
    action,
    projection.planContentSignature,
    projection.dreamOutputSignature,
  );
  const memoryProposals = projection.memoryProposals.slice();
  memoryProposals[index] = mutation.memoryProposal;
  const next: LabProjection = {
    ...projection,
    memoryProposals,
    claims: mutation.claims,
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
  const integrity = await assertMemoryIntegrity(projection, proposal);
  const duplicate = memoryActionFor(projection, proposal.id, "confirm_memory");
  if (
    duplicate !== undefined &&
    integrity.stored.status === "confirmed"
  ) {
    return projection as ReviewProjection;
  }
  if (integrity.stored.status !== "needs_confirmation") {
    throw new ReviewStateError("Memory confirmation requires needs_confirmation state.");
  }
  return appendMemoryDecision(
    projection,
    proposal,
    "confirmed",
    "confirm_memory",
    integrity.run,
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
  const integrity = await assertMemoryIntegrity(projection, proposal, false);
  if (
    integrity.stored.status !== "needs_confirmation" &&
    integrity.stored.status !== "deferred"
  ) {
    throw new ReviewStateError("Only pending or deferred memory can expire.");
  }
  if (
    requireInstant(proposal.expiresAt, "Memory proposal expiry") >
    integrity.clock
  ) {
    throw new ReviewStateError("Memory proposal is current and not expired.");
  }
  return appendMemoryDecision(
    projection,
    proposal,
    "expired",
    "expire_memory",
    integrity.run,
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
  const integrity = await assertMemoryIntegrity(projection, proposal, false);
  if (integrity.stored.status === "deleted" || integrity.stored.status === "undone") {
    throw new ReviewStateError("Memory proposal is already deleted or undone.");
  }
  return appendMemoryDecision(
    projection,
    proposal,
    "deleted",
    "delete_memory",
    integrity.run,
    reason,
  );
}

export async function undoPlanReview(
  projectionInput: LabProjection,
  reviewId: ReviewActionId,
): Promise<ReviewProjection | PlanUndoResolution> {
  const projection = snapshotPlainData(projectionInput, "projection");
  await verifyReviewProjection(projection);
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
  const invalidation = invalidatePlanDependencies(
    {
      dreamRuns: projection.dreamRuns,
      conflicts: projection.conflicts,
      hypotheses: projection.hypotheses,
      scenarios: projection.scenarios,
      proposals: projection.proposals,
    },
    accepted.id,
    target.proposalId,
  );
  const action: PlanUndoReviewAction = {
    id: await nextReviewId("undo_plan", undoKey, projection.auditSignature),
    targetKind: "plan",
    action: "undo",
    actor: "user",
    occurredAt: run.fixedClock,
    idempotencyKey: undoKey,
    deterministicForwardPatch: [
      ...target.deterministicInversePatch,
      ...invalidation.forwardPatch,
    ],
    deterministicInversePatch: [
      ...invalidation.inversePatch,
      ...target.deterministicForwardPatch,
    ],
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
    planVersions: projection.planVersions,
    dreamRuns: invalidation.dreamRuns,
    conflicts: invalidation.conflicts,
    hypotheses: invalidation.hypotheses,
    scenarios: invalidation.scenarios,
    proposals: invalidation.proposals,
    reviewActions: [...projection.reviewActions, action],
    planContentSignature: parentSignature,
    auditSignature,
  };
  return snapshotPlainData(withLastReview(next, action), "undonePlanProjection");
}

function memoryProposalFromInverse(
  action: MemoryReviewAction,
  proposalIndex: number,
): MemoryProposal {
  const operation = action.deterministicInversePatch.find(
    (item) => item.path === `/memoryProposals/${proposalIndex}`,
  );
  if (operation === undefined || operation.op === "remove") {
    throw new ReviewIntegrityError("Memory review inverse proposal is invalid.");
  }
  return snapshotPlainData(
    operation.value as unknown as MemoryProposal,
    "memoryInverse.proposal",
  );
}

function applyClaimPatch(
  claimsInput: readonly Claim[],
  patch: readonly PlanPatchOperation[],
): Claim[] {
  const claims = claimsInput.slice();
  for (const operation of patch) {
    if (!operation.path.startsWith("/claims/")) continue;
    const index = Number(operation.path.split("/").at(-1));
    if (!Number.isSafeInteger(index) || index < 0 || index > claims.length) {
      throw new ReviewIntegrityError("Memory claim patch index is invalid.");
    }
    if (operation.op === "remove") {
      if (index >= claims.length) {
        throw new ReviewIntegrityError("Memory claim removal is out of bounds.");
      }
      claims.splice(index, 1);
    } else if (operation.op === "add") {
      claims.splice(index, 0, operation.value as unknown as Claim);
    } else {
      if (index >= claims.length) {
        throw new ReviewIntegrityError("Memory claim replacement is out of bounds.");
      }
      claims[index] = operation.value as unknown as Claim;
    }
  }
  return snapshotPlainData(claims, "patchedClaims");
}

export async function undoMemoryReview(
  projectionInput: LabProjection,
  reviewId: ReviewActionId,
): Promise<ReviewProjection> {
  const projection = snapshotPlainData(projectionInput, "projection");
  await verifyReviewProjection(projection);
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
  const current = projection.memoryProposals[proposalIndex]!;
  let restored: MemoryProposal;
  let claims: Claim[];
  if (target.action === "confirm_memory") {
    restored = {
      ...current,
      status: "undone",
      decidedAt: run.fixedClock,
      decisionReason: `reversed:${reviewId}`,
    };
    claims = projection.claims.map((claim) =>
      claim.id === current.candidateClaim.id
        ? {
            ...claim,
            status: "invalidated" as const,
            invalidatedAt: run.fixedClock,
          }
        : claim,
    );
  } else {
    restored = memoryProposalFromInverse(target, proposalIndex);
    if (
      (restored.status === "needs_confirmation" ||
        restored.status === "deferred") &&
      requireInstant(restored.expiresAt, "Memory proposal expiry") <=
        requireInstant(run.fixedClock, "Dream run fixed clock")
    ) {
      throw new ReviewStateError(
        "Memory cannot be restored to an already-expired pending state.",
      );
    }
    claims = applyClaimPatch(projection.claims, target.deterministicInversePatch);
  }
  const restoredStatus = restored.status;
  const mutation = makeMemoryMutation(
    current,
    restored,
    projection.claims,
    claims,
    proposalIndex,
    "undo",
  );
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
    deterministicForwardPatch: mutation.forwardPatch,
    deterministicInversePatch: mutation.inversePatch,
    memoryProposalId: target.memoryProposalId,
    reversalOf: reviewId,
  };
  const memoryProposals = projection.memoryProposals.slice();
  memoryProposals[proposalIndex] = mutation.memoryProposal;
  const auditSignature = await nextAuditSignature(
    projection.auditSignature,
    action,
    projection.planContentSignature,
    projection.dreamOutputSignature,
  );
  const next: LabProjection = {
    ...projection,
    memoryProposals,
    claims: mutation.claims,
    reviewActions: [...projection.reviewActions, action],
    auditSignature,
  };
  return snapshotPlainData(withLastReview(next, action), "undoneMemoryProjection");
}
