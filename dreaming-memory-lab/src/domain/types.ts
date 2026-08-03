export type JsonPrimitive = string | number | boolean | null;

export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];

export interface JsonObject {
  [key: string]: JsonValue;
}

declare const stableIdBrand: unique symbol;

export type StableId<Namespace extends string> = `${Namespace}_${string}` & {
  readonly [stableIdBrand]: Namespace;
};

export function createStableId<Namespace extends string>(
  namespace: Namespace,
  value: string,
): StableId<Namespace> {
  const prefix = `${namespace}_`;

  if (!value.startsWith(prefix)) {
    throw new TypeError(`stable ID must start with "${prefix}"`);
  }

  if (value.length === prefix.length) {
    throw new TypeError("stable ID must have a non-empty suffix");
  }

  return value as StableId<Namespace>;
}

function createIdFactory<Namespace extends string>(namespace: Namespace) {
  return (value: string): StableId<Namespace> => createStableId(namespace, value);
}

export const domainIds = {
  episode: createIdFactory("episode"),
  sourceRef: createIdFactory("source"),
  evidenceAnchor: createIdFactory("anchor"),
  claim: createIdFactory("claim"),
  constraint: createIdFactory("constraint"),
  inventorySnapshot: createIdFactory("inventory"),
  planVersion: createIdFactory("plan_version"),
  planDay: createIdFactory("plan_day"),
  dreamRun: createIdFactory("run"),
  conflict: createIdFactory("conflict"),
  hypothesis: createIdFactory("hypothesis"),
  scenario: createIdFactory("scenario"),
  proposal: createIdFactory("proposal"),
  memoryProposal: createIdFactory("memory_proposal"),
  reviewAction: createIdFactory("review"),
  labProjection: createIdFactory("projection"),
  dreamFixture: createIdFactory("fixture"),
  simulation: createIdFactory("sim"),
};

export type EpisodeId = StableId<"episode">;
export type SourceRefId = StableId<"source">;
export type EvidenceAnchorId = StableId<"anchor">;
export type ClaimId = StableId<"claim">;
export type ConstraintId = StableId<"constraint">;
export type InventorySnapshotId = StableId<"inventory">;
export type PlanVersionId = StableId<"plan_version">;
export type PlanDayId = StableId<"plan_day">;
export type DreamRunId = StableId<"run">;
export type ConflictId = StableId<"conflict">;
export type HypothesisId = StableId<"hypothesis">;
export type ScenarioId = StableId<"scenario">;
export type ProposalId = StableId<"proposal">;
export type MemoryProposalId = StableId<"memory_proposal">;
export type ReviewActionId = StableId<"review">;
export type LabProjectionId = StableId<"projection">;
export type DreamFixtureId = StableId<"fixture">;
export type SimulationId = StableId<"sim">;

export type DomainId =
  | EpisodeId
  | SourceRefId
  | EvidenceAnchorId
  | ClaimId
  | ConstraintId
  | InventorySnapshotId
  | PlanVersionId
  | PlanDayId
  | DreamRunId
  | ConflictId
  | HypothesisId
  | ScenarioId
  | ProposalId
  | MemoryProposalId
  | ReviewActionId
  | LabProjectionId
  | DreamFixtureId
  | SimulationId;

export type FactualPremiseId =
  | ClaimId
  | ConstraintId
  | InventorySnapshotId
  | SourceRefId
  | PlanVersionId;

export type ClaimKind = "declared" | "observed" | "inferred";

export type TimeStatus = "current" | "stale" | "expired" | "unknown";

export type Sensitivity = "public" | "personal" | "sensitive";

export type AllowedUse =
  | "constraint"
  | "personalization"
  | "planning"
  | "ranking"
  | "narration";

export type ConsentScope = "local_only" | "trip" | "account";

export type EpisodeType =
  | "chat"
  | "search"
  | "save"
  | "booking_snapshot"
  | "correction"
  | "feedback";

export interface Episode {
  id: EpisodeId;
  type: EpisodeType;
  eventTime: string;
  ingestedAt: string;
  subjectScope: string;
  payload: JsonObject;
  sourceRef: SourceRefId;
  contentHash: string;
  consentScope: ConsentScope;
  synthetic: boolean;
}

export type SourceType =
  | "chat"
  | "feedback"
  | "plan"
  | "inventory"
  | "search"
  | "system";

export type RedactionPolicy = "none" | "mask_personal" | "aggregate_only" | "local_only";

export interface SourceRef {
  id: SourceRefId;
  sourceType: SourceType;
  locator: string;
  capturedAt: string;
  asOf?: string;
  expiresAt?: string;
  content: JsonValue;
  synthetic: boolean;
  sensitivity: Sensitivity;
  redactionPolicy: RedactionPolicy;
  consentScope: ConsentScope;
  allowedUses: AllowedUse[];
}

interface EvidenceAnchorBase {
  id: EvidenceAnchorId;
  sourceRefId: SourceRefId;
  quoteHash: string;
  normalizedValue: string | number | boolean;
  predicate: string;
  parserVersion: string;
}

export type EvidenceAnchor = EvidenceAnchorBase &
  (
    | {
        jsonPointer: string;
        textSpan?: never;
      }
    | {
        jsonPointer?: never;
        textSpan: { start: number; end: number };
      }
  );

export type ClaimScope = "global" | "traveler" | "trip" | "session" | "family-trip";

export type ClaimStatus = "candidate" | "active" | "confirmed" | "superseded" | "invalidated";

export interface Claim {
  id: ClaimId;
  subject: string;
  predicate: string;
  value: JsonValue;
  kind: ClaimKind;
  scope: ClaimScope;
  evidenceRefs: EvidenceAnchorId[];
  cognitiveConfidence: number;
  validFrom?: string;
  validTo?: string;
  recordedAt: string;
  invalidatedAt?: string;
  status: ClaimStatus;
  supersedes?: ClaimId;
  sensitivity: Sensitivity;
  allowedUses: AllowedUse[];
}

export type ConstraintCategory =
  | "capacity"
  | "budget"
  | "mobility"
  | "accessibility"
  | "opening_hours"
  | "preference";

export type ConstraintOperator = "eq" | "neq" | "lt" | "lte" | "gt" | "gte";

export type ConfirmationStatus = "confirmed" | "needs_confirmation" | "rejected";

export interface Constraint {
  id: ConstraintId;
  hard: boolean;
  category: ConstraintCategory;
  target: string;
  scope: ClaimScope;
  appliesTo: string[];
  operator: ConstraintOperator;
  threshold: string | number | boolean;
  sourceClaimIds: ClaimId[];
  priority: number;
  validFrom?: string;
  validTo?: string;
  confirmationStatus: ConfirmationStatus;
  synthetic: boolean;
}

export type InventoryEntityType = "hotel" | "attraction" | "transport" | "activity";

export interface InventorySnapshot {
  id: InventorySnapshotId;
  entityId: string;
  entityType: InventoryEntityType;
  fields: JsonObject;
  currency?: string;
  taxIncluded?: boolean;
  capacityPolicy?: string;
  unit?: string;
  timezone: string;
  asOf: string;
  expiresAt: string;
  sourceRef: SourceRefId;
  synthetic: boolean;
}

export type TravelerKind = "adult" | "child" | "senior";

export interface Traveler {
  id: string;
  kind: TravelerKind;
  role: string;
  age?: number;
}

export interface PlanActivity {
  id: string;
  title: string;
  entityId?: string;
  startAt: string;
  endAt: string;
  walkingKm: number;
  unavoidableStairs: boolean;
  openAtScheduledTime?: boolean;
}

export interface PlanDay {
  id: PlanDayId;
  dayNumber: number;
  date: string;
  city: string;
  walkingKm: number;
  unavoidableStairs: boolean;
  activities: PlanActivity[];
}

export interface PlanAccommodation {
  id: string;
  inventoryEntityId: string;
  displayName: string;
  roomCapacity: number;
  checkIn: string;
  checkOut: string;
}

export interface PlanCostItem {
  id: string;
  category: string;
  amountCny: number;
}

export interface PlanValidationResult {
  id: string;
  valid: boolean;
  hardViolationIds: string[];
  checkedAt: string;
}

export type PlanStatus = "saved" | "draft" | "accepted" | "reversed";

export interface PlanVersion {
  id: PlanVersionId;
  version: number;
  label: string;
  status: PlanStatus;
  origin: string;
  destination: string;
  durationDays: number;
  travelers: Traveler[];
  totalCny: number;
  currency: "CNY";
  days: PlanDay[];
  accommodation: PlanAccommodation;
  costItems: PlanCostItem[];
  createdAt: string;
  parentVersionId?: PlanVersionId;
  sourceProposalId?: ProposalId;
  validationResult?: PlanValidationResult;
  planContentSignature?: string;
  dreamOutputSignature?: string;
  auditSignature?: string;
  synthetic: boolean;
}

export type DreamStage =
  | "freeze"
  | "replay"
  | "extract"
  | "consolidate"
  | "resolve"
  | "incubate"
  | "simulate"
  | "critique"
  | "rank"
  | "wake"
  | "review_ready";

export type StageStatus = "pending" | "running" | "completed" | "failed" | "canceled";

export interface StageResult {
  id: string;
  stage: DreamStage;
  inputIds: DomainId[];
  outputIds: DomainId[];
  warnings: string[];
  durationUnits: number;
  status: StageStatus;
}

export interface AdapterMeta {
  id: string;
  version: string;
  provider?: string;
  model?: string;
  deterministic: boolean;
  network: boolean;
  synthetic: boolean;
}

export type DreamRunStatus =
  | "idle"
  | "freezing"
  | "replaying"
  | "extracting"
  | "consolidating"
  | "resolving"
  | "incubating"
  | "simulating"
  | "critiquing"
  | "ranking"
  | "completed"
  | "failed"
  | "canceled"
  | "cancel_requested"
  | "retryable_failure"
  | "stale_snapshot";

export interface DreamRun {
  id: DreamRunId;
  snapshotId: DreamFixtureId;
  fixedClock: string;
  timezone: string;
  seed: string;
  engineVersion: string;
  ruleVersion: string;
  schemaVersion: string;
  adapterMeta: AdapterMeta;
  stageResults: StageResult[];
  inputSignature: string;
  outputSignature?: string;
  status: DreamRunStatus;
  inputWatermark: string;
  latestWatermark: string;
  newEventsPending: boolean;
}

export type ConflictCategory = "capacity" | "budget" | "mobility" | "opening_hours";

export type ConflictSeverity = "low" | "medium" | "high" | "blocking";

export interface Conflict {
  id: ConflictId;
  category: ConflictCategory;
  claimIds: ClaimId[];
  constraintIds: ConstraintId[];
  evidenceRefs: EvidenceAnchorId[];
  severity: ConflictSeverity;
  resolutionPolicy: string;
  status: "open" | "resolved" | "waived" | "invalidated";
  affectedPlanItems: string[];
}

export interface Hypothesis {
  id: HypothesisId;
  premiseIds: FactualPremiseId[];
  question: string;
  expectedImpact: string;
  evidenceRefs: EvidenceAnchorId[];
  status: "candidate" | "accepted" | "rejected" | "expired";
}

export interface ScenarioAssumption {
  id: SimulationId;
  scenarioId: ScenarioId;
  sourcePremiseIds: FactualPremiseId[];
  name: string;
  value: string | number | boolean;
  unit?: string;
  hypothetical: true;
  expiresWithRun: true;
}

export interface SimulationValue {
  id: SimulationId;
  scenarioId: ScenarioId;
  sourcePremiseIds: FactualPremiseId[];
  name: string;
  value: string | number | boolean;
  unit?: string;
  hypothetical: true;
  expiresWithRun: true;
}

interface PlanPatchOperationBase {
  id: string;
  path: string;
}

export type PlanPatchOperation =
  | (PlanPatchOperationBase & {
      op: "add" | "replace";
      value: JsonValue;
    })
  | (PlanPatchOperationBase & {
      op: "remove";
      value?: never;
    });

export type ScenarioStatus =
  | "candidate"
  | "feasible"
  | "not_feasible"
  | "needs_refresh"
  | "planning_only";

interface ScenarioBase {
  id: ScenarioId;
  hypothesisIds: HypothesisId[];
  assumptions: ScenarioAssumption[];
  simulationValues: SimulationValue[];
  patch: PlanPatchOperation[];
  metrics: Record<string, number>;
  hardViolations: string[];
  warnings: string[];
  rankKey: Array<string | number>;
  hypothetical: true;
}

export type Scenario =
  | (ScenarioBase & {
      status: "feasible";
      feasible: true;
      zeroHardConflict: true;
    })
  | (ScenarioBase & {
      status: Exclude<ScenarioStatus, "feasible">;
      feasible: false;
      zeroHardConflict: false;
    });

export type ConfidenceBand = "low" | "medium" | "high";

export type ProposalReviewStatus =
  | "proposed"
  | "editing"
  | "validating"
  | "ready"
  | "accepted"
  | "rejected"
  | "deferred"
  | "expired"
  | "stale"
  | "undone";

export interface Proposal {
  id: ProposalId;
  scenarioId: ScenarioId;
  dreamRunId: DreamRunId;
  basePlanVersionId: PlanVersionId;
  inputSnapshotSignature: string;
  requiredPremiseIds: FactualPremiseId[];
  earliestPremiseExpiry: string;
  validationSignature: string;
  planDiff: PlanPatchOperation[];
  rationale: string[];
  evidenceRefs: EvidenceAnchorId[];
  cognitiveConfidenceBand: ConfidenceBand;
  sourceQualityBand: ConfidenceBand;
  timeStatus: TimeStatus;
  risk: "low" | "medium" | "high";
  reviewStatus: ProposalReviewStatus;
  expiresAt: string;
  idempotencyKey: string;
}

export type MemoryProposalStatus =
  | "needs_confirmation"
  | "confirmed"
  | "rejected"
  | "deferred"
  | "expired"
  | "deleted"
  | "undone";

export interface MemoryProposal {
  id: MemoryProposalId;
  candidateClaim: Claim;
  supportEvidenceAnchors: EvidenceAnchor[];
  counterEvidenceAnchors: EvidenceAnchor[];
  scope: ClaimScope;
  allowedUses: AllowedUse[];
  status: MemoryProposalStatus;
  proposedAt: string;
  decidedAt?: string;
  expiresAt: string;
  decisionReason?: string;
  committedClaimId?: ClaimId;
  idempotencyKey: string;
  reversalOf?: MemoryProposalId;
}

export type PlanReviewActionKind =
  | "accept_plan"
  | "edit_plan"
  | "reject_plan"
  | "defer_plan";

export type MemoryReviewActionKind =
  | "confirm_memory"
  | "reject_memory"
  | "defer_memory"
  | "expire_memory"
  | "delete_memory";

export type ReviewActionKind = PlanReviewActionKind | MemoryReviewActionKind | "undo";

interface ReviewActionBase {
  id: ReviewActionId;
  actor: "user" | "system";
  reason?: string;
  occurredAt: string;
  idempotencyKey: string;
  deterministicForwardPatch: PlanPatchOperation[];
  deterministicInversePatch: PlanPatchOperation[];
}

export interface PlanReviewAction extends ReviewActionBase {
  targetKind: "plan";
  action: PlanReviewActionKind;
  proposalId: ProposalId;
  memoryProposalId?: never;
  planVersionId?: PlanVersionId;
  beforePlanSignature?: string;
  afterPlanSignature?: string;
  reversalOf?: never;
}

export interface MemoryReviewAction extends ReviewActionBase {
  targetKind: "memory";
  action: MemoryReviewActionKind;
  proposalId?: never;
  memoryProposalId: MemoryProposalId;
  planVersionId?: never;
  beforePlanSignature?: never;
  afterPlanSignature?: never;
  reversalOf?: never;
}

export interface PlanUndoReviewAction extends ReviewActionBase {
  targetKind: "plan";
  action: "undo";
  proposalId: ProposalId;
  memoryProposalId?: never;
  planVersionId?: PlanVersionId;
  beforePlanSignature?: string;
  afterPlanSignature?: string;
  reversalOf: ReviewActionId;
}

export interface MemoryUndoReviewAction extends ReviewActionBase {
  targetKind: "memory";
  action: "undo";
  proposalId?: never;
  memoryProposalId: MemoryProposalId;
  planVersionId?: never;
  beforePlanSignature?: never;
  afterPlanSignature?: never;
  reversalOf: ReviewActionId;
}

export type ReviewAction =
  | PlanReviewAction
  | MemoryReviewAction
  | PlanUndoReviewAction
  | MemoryUndoReviewAction;

export interface LabProjection {
  id: LabProjectionId;
  fixtureId: DreamFixtureId;
  episodes: Episode[];
  sources: SourceRef[];
  evidenceAnchors: EvidenceAnchor[];
  claims: Claim[];
  constraints: Constraint[];
  inventory: InventorySnapshot[];
  planVersions: PlanVersion[];
  activePlan: PlanVersion;
  dreamRuns: DreamRun[];
  conflicts: Conflict[];
  hypotheses: Hypothesis[];
  scenarios: Scenario[];
  proposals: Proposal[];
  memoryProposals: MemoryProposal[];
  reviewActions: ReviewAction[];
  snapshotSignature: string;
  planContentSignature: string;
  dreamOutputSignature?: string;
  auditSignature: string;
}

export interface AdapterFailure {
  code: string;
  message: string;
  retryable: boolean;
}

export type AdapterResult<T> =
  | {
      ok: true;
      data: T;
      meta: AdapterMeta;
      responseHash: string;
      warnings: string[];
    }
  | {
      ok: false;
      error: AdapterFailure;
      meta: AdapterMeta;
      responseHash?: string;
      warnings: string[];
    };

export interface WakeReportCounts {
  episodes: number;
  claims: number;
  conflicts: number;
  hypotheses: number;
  scenarios: number;
  proposals: number;
}

export interface WakeReportModel {
  id: string;
  runId: DreamRunId;
  generatedAt: string;
  title: string;
  summaryLines: string[];
  counts: WakeReportCounts;
  conflictIds: ConflictId[];
  proposalIds: ProposalId[];
  memoryProposalIds: MemoryProposalId[];
  questions: string[];
  warnings: string[];
}

export interface DreamFixture {
  id: DreamFixtureId;
  fixedClock: string;
  timezone: string;
  seed: string;
  synthetic: true;
  plan: PlanVersion;
  episodes: Episode[];
  claims: Claim[];
  constraints: Constraint[];
  inventory: InventorySnapshot[];
  sources: SourceRef[];
  evidenceAnchors: EvidenceAnchor[];
}
