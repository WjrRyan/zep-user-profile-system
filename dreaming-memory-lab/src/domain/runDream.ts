import type {
  ClaimCandidate,
  DreamingAdapter,
  ExtractRequest,
  HypothesisCandidate,
  HypothesisRequest,
} from "../adapters/DreamingAdapter";
import {
  NarrativeValidationError,
  validateNarrativeOutput,
} from "../adapters/DreamingAdapter";
import { canonicalize, sha256 } from "./canonical";
import {
  detectConflicts,
  parseZonedTimestamp,
} from "./conflicts";
import {
  EvidenceError,
  type EvidencePolicy,
  validateClaimCandidate,
  validateHypothesisCandidate,
} from "./evidence";
import {
  compareScenarioRank,
  simulateScenarios,
  validateScenarioPatch,
} from "./simulator";
import type {
  AdapterMeta,
  AdapterResult,
  Claim,
  ClaimId,
  Conflict,
  DomainId,
  DreamFixture,
  DreamRun,
  DreamRunId,
  DreamStage,
  EvidenceAnchor,
  EvidenceAnchorId,
  FactualPremiseId,
  Hypothesis,
  MemoryProposal,
  PlanVersion,
  Proposal,
  Scenario,
  SourceRef,
  StageResult,
  WakeReportCounts,
  WakeReportModel,
} from "./types";
import { domainIds } from "./types";

const ENGINE_VERSION = "dream-kernel-v1";
const RULE_VERSION = "ota-golden-rules-v1";
const SCHEMA_VERSION = "1";
const DEFAULT_LOCALE = "zh-CN";

const stageOrder = [
  "freeze",
  "replay",
  "extract",
  "consolidate",
  "resolve",
  "incubate",
  "simulate",
  "critique",
  "rank",
  "wake",
  "review_ready",
] as const satisfies readonly DreamStage[];

const localPlanningPolicy: EvidencePolicy = {
  requestedUse: "planning",
  allowedConsentScopes: ["local_only", "trip", "account"],
  maxSensitivity: "sensitive",
  allowSynthetic: true,
  localOnly: true,
};

const fallbackAdapterMeta: AdapterMeta = {
  id: "unavailable",
  version: "unavailable",
  deterministic: true,
  network: false,
  synthetic: true,
};

type WatermarkValue = string | Promise<string>;

export interface DreamRunRepository {
  latestWatermark(): WatermarkValue;
}

export interface RunDreamOptions {
  signal?: AbortSignal;
  repository?: DreamRunRepository;
  latestWatermark?: () => WatermarkValue;
  inputWatermark?: string;
  locale?: string;
}

export interface DreamRunError {
  stage: DreamStage;
  code: string;
  message: string;
  retryable: boolean;
  source: "adapter" | "schema" | "kernel" | "cancellation";
}

export interface DreamRunSignatures {
  inputSnapshotSignature: string;
  planContentSignature: string;
  validationSignatures: string[];
  dreamOutputSignature?: string;
}

export interface DreamRunResult {
  run: DreamRun;
  stages: StageResult[];
  claims: Claim[];
  conflicts: Conflict[];
  hypotheses: Hypothesis[];
  scenarios: Scenario[];
  proposals: Proposal[];
  memoryProposals: MemoryProposal[];
  wakeReport: WakeReportModel | null;
  narration: string;
  counts: WakeReportCounts;
  signatures: DreamRunSignatures;
  inputSignature: string;
  inputSnapshotSignature: string;
  planContentSignature: string;
  validationSignatures: string[];
  outputSignature?: string;
  dreamOutputSignature?: string;
  inputWatermark: string;
  latestWatermark: string;
  newEventsPending: boolean;
  error?: DreamRunError;
}

export type ProposalIntegrityFields = Omit<
  Proposal,
  "validationSignature" | "idempotencyKey"
>;

export interface ProposalValidationContext {
  engineVersion: string;
  ruleVersion: string;
  schemaVersion: string;
  planContentSignature: string;
  scenarioMetrics: Readonly<Record<string, number>>;
  scenarioHardViolations: readonly string[];
}

export interface ProposalValidationPayload {
  kind: "plan_proposal_validation";
  payloadVersion: "1";
  context: {
    engineVersion: string;
    ruleVersion: string;
    schemaVersion: string;
    planContentSignature: string;
    scenarioMetrics: Readonly<Record<string, number>>;
    scenarioHardViolations: readonly string[];
  };
  proposal: ProposalIntegrityFields;
}

export interface ProposalIdempotencyPayload {
  kind: "plan_proposal_idempotency";
  payloadVersion: "1";
  proposal: ProposalIntegrityFields;
  validationSignature: string;
}

class PipelineError extends Error {
  readonly stage: DreamStage;
  readonly code: string;
  readonly retryable: boolean;
  readonly source: DreamRunError["source"];

  constructor(
    stage: DreamStage,
    code: string,
    message: string,
    retryable: boolean,
    source: DreamRunError["source"],
  ) {
    super(message);
    this.name = "PipelineError";
    this.stage = stage;
    this.code = code;
    this.retryable = retryable;
    this.source = source;
  }
}

class SnapshotDataError extends TypeError {
  constructor(path: string, reason: string) {
    super(`Cannot snapshot ${path}: ${reason}`);
    this.name = "SnapshotDataError";
  }
}

class CancellationError extends PipelineError {
  constructor(stage: DreamStage) {
    super(
      stage,
      "aborted",
      "Dream run canceled before commit.",
      false,
      "cancellation",
    );
    this.name = "CancellationError";
  }
}

const codePointCompare = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

function stableUnique<T extends string>(values: Iterable<T>): T[] {
  return [...new Set(values)].sort(codePointCompare);
}

function snapshotFailure(path: string, reason: string): TypeError {
  return new SnapshotDataError(path, reason);
}

function snapshotPlainData<T>(
  value: T,
  path: string,
  active = new WeakSet<object>(),
): T {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw snapshotFailure(path, "numbers must be finite");
    }
    return (Object.is(value, -0) ? 0 : value) as T;
  }
  if (typeof value !== "object") {
    throw snapshotFailure(path, `${typeof value} values are unsupported`);
  }
  if (active.has(value)) {
    throw snapshotFailure(path, "circular references are unsupported");
  }

  active.add(value);
  try {
    if (Array.isArray(value)) {
      let keys: PropertyKey[];
      let lengthDescriptor: PropertyDescriptor | undefined;
      try {
        keys = Reflect.ownKeys(value);
        lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
      } catch {
        throw snapshotFailure(path, "property descriptors are unavailable");
      }
      if (
        lengthDescriptor === undefined ||
        !("value" in lengthDescriptor) ||
        !Number.isSafeInteger(lengthDescriptor.value) ||
        lengthDescriptor.value < 0
      ) {
        throw snapshotFailure(path, "array length is invalid");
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
        throw snapshotFailure(path, "arrays must be dense data arrays");
      }

      const copy = new Array<unknown>(length);
      for (let index = 0; index < length; index += 1) {
        let descriptor: PropertyDescriptor | undefined;
        try {
          descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        } catch {
          throw snapshotFailure(path, "array descriptors are unavailable");
        }
        if (
          descriptor === undefined ||
          !("value" in descriptor) ||
          !descriptor.enumerable
        ) {
          throw snapshotFailure(path, "array accessors are unsupported");
        }
        copy[index] = snapshotPlainData(
          descriptor.value,
          `${path}[${index}]`,
          active,
        );
      }
      return Object.freeze(copy) as T;
    }

    let prototype: object | null;
    let keys: PropertyKey[];
    try {
      prototype = Object.getPrototypeOf(value);
      keys = Reflect.ownKeys(value);
    } catch {
      throw snapshotFailure(path, "object metadata is unavailable");
    }
    if (prototype !== Object.prototype) {
      throw snapshotFailure(path, "only plain objects are supported");
    }

    const copy: Record<string, unknown> = {};
    for (const key of keys) {
      if (typeof key !== "string") {
        throw snapshotFailure(path, "symbol keys are unsupported");
      }
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        throw snapshotFailure(path, "property descriptors are unavailable");
      }
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        !descriptor.enumerable
      ) {
        throw snapshotFailure(path, "accessor properties are unsupported");
      }
      Object.defineProperty(copy, key, {
        value: snapshotPlainData(descriptor.value, `${path}.${key}`, active),
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    return Object.freeze(copy) as T;
  } finally {
    active.delete(value);
  }
}

export function proposalIntegrityFields(
  proposal: ProposalIntegrityFields | Proposal,
): ProposalIntegrityFields {
  const safe = snapshotPlainData(proposal, "proposalIntegrityInput");
  return snapshotPlainData(
    {
      id: safe.id,
      scenarioId: safe.scenarioId,
      dreamRunId: safe.dreamRunId,
      basePlanVersionId: safe.basePlanVersionId,
      inputSnapshotSignature: safe.inputSnapshotSignature,
      requiredPremiseIds: safe.requiredPremiseIds,
      earliestPremiseExpiry: safe.earliestPremiseExpiry,
      planDiff: safe.planDiff,
      rationale: safe.rationale,
      evidenceRefs: safe.evidenceRefs,
      cognitiveConfidenceBand: safe.cognitiveConfidenceBand,
      sourceQualityBand: safe.sourceQualityBand,
      timeStatus: safe.timeStatus,
      risk: safe.risk,
      reviewStatus: safe.reviewStatus,
      expiresAt: safe.expiresAt,
    },
    "proposalIntegrityFields",
  );
}

export function proposalValidationPayload(
  proposal: ProposalIntegrityFields | Proposal,
  context: ProposalValidationContext,
): ProposalValidationPayload {
  const safeContext = snapshotPlainData(
    context,
    "proposalValidationContext",
  );
  return snapshotPlainData(
    {
      kind: "plan_proposal_validation" as const,
      payloadVersion: "1" as const,
      context: {
        engineVersion: safeContext.engineVersion,
        ruleVersion: safeContext.ruleVersion,
        schemaVersion: safeContext.schemaVersion,
        planContentSignature: safeContext.planContentSignature,
        scenarioMetrics: safeContext.scenarioMetrics,
        scenarioHardViolations: safeContext.scenarioHardViolations,
      },
      proposal: proposalIntegrityFields(proposal),
    },
    "proposalValidationPayload",
  );
}

export function proposalIdempotencyPayload(
  proposal: ProposalIntegrityFields | Proposal,
  validationSignature: string,
): ProposalIdempotencyPayload {
  if (
    typeof validationSignature !== "string" ||
    validationSignature.length === 0
  ) {
    throw new TypeError("Proposal validation signature is invalid.");
  }
  return snapshotPlainData(
    {
      kind: "plan_proposal_idempotency" as const,
      payloadVersion: "1" as const,
      proposal: proposalIntegrityFields(proposal),
      validationSignature,
    },
    "proposalIdempotencyPayload",
  );
}

export async function computeProposalValidationSignature(
  proposal: ProposalIntegrityFields | Proposal,
  context: ProposalValidationContext,
): Promise<string> {
  return sha256(proposalValidationPayload(proposal, context));
}

export async function computeProposalIdempotencyKey(
  proposal: ProposalIntegrityFields | Proposal,
  validationSignature: string,
): Promise<string> {
  return sha256(
    proposalIdempotencyPayload(proposal, validationSignature),
  );
}

function makeStages(): StageResult[] {
  return stageOrder.map((stage, index) => ({
    id: `stage_${String(index + 1).padStart(2, "0")}_${stage}`,
    stage,
    inputIds: [],
    outputIds: [],
    warnings: [],
    durationUnits: 0,
    status: "pending",
  }));
}

function stageIndex(stage: DreamStage): number {
  return stageOrder.indexOf(stage);
}

function beginStage(
  stages: StageResult[],
  stage: DreamStage,
  inputIds: DomainId[],
): void {
  const index = stageIndex(stage);
  const current = stages[index];
  if (current === undefined) throw new TypeError("dream stage is missing");
  stages[index] = {
    ...current,
    inputIds: inputIds.slice(),
    outputIds: [],
    warnings: [],
    durationUnits: 0,
    status: "running",
  };
}

function completeStage(
  stages: StageResult[],
  stage: DreamStage,
  inputIds: DomainId[],
  outputIds: DomainId[],
  warnings: string[] = [],
): StageResult {
  const index = stageIndex(stage);
  const current = stages[index];
  if (current === undefined) throw new TypeError("dream stage is missing");
  const result: StageResult = {
    id: current.id,
    stage,
    inputIds: inputIds.slice(),
    outputIds: outputIds.slice(),
    warnings: warnings.slice(),
    durationUnits: Math.max(1, inputIds.length + outputIds.length),
    status: "completed",
  };
  stages[index] = result;
  return result;
}

function stopStage(
  stages: StageResult[],
  stage: DreamStage,
  status: "failed" | "canceled",
): void {
  const index = stageIndex(stage);
  const current = stages[index];
  if (current === undefined) return;
  stages[index] = {
    ...current,
    outputIds: [],
    durationUnits: 0,
    status,
  };
}

function throwIfAborted(
  signal: AbortSignal | undefined,
  stage: DreamStage,
): void {
  if (signal?.aborted === true) throw new CancellationError(stage);
}

function invokeAdapterSync<T>(
  stage: DreamStage,
  signal: AbortSignal | undefined,
  operation: () => T,
): T {
  throwIfAborted(signal, stage);
  try {
    return operation();
  } catch {
    throwIfAborted(signal, stage);
    throw new PipelineError(
      stage,
      "adapter_exception",
      "Adapter invocation failed safely.",
      false,
      "adapter",
    );
  }
}

async function invokeAdapter<T>(
  stage: DreamStage,
  signal: AbortSignal | undefined,
  operation: () => Promise<T>,
): Promise<T> {
  throwIfAborted(signal, stage);
  try {
    return await operation();
  } catch {
    throwIfAborted(signal, stage);
    throw new PipelineError(
      stage,
      "adapter_exception",
      "Adapter invocation failed safely.",
      false,
      "adapter",
    );
  }
}

function snapshotIds(fixture: DreamFixture): DomainId[] {
  return [
    fixture.id,
    fixture.plan.id,
    ...fixture.episodes.map((item) => item.id),
    ...fixture.claims.map((item) => item.id),
    ...fixture.constraints.map((item) => item.id),
    ...fixture.inventory.map((item) => item.id),
    ...fixture.sources.map((item) => item.id),
    ...fixture.evidenceAnchors.map((item) => item.id),
  ];
}

function replayEpisodes(fixture: DreamFixture): DreamFixture["episodes"] {
  return fixture.episodes.slice().sort((left, right) => {
    const leftTime = parseZonedTimestamp(left.eventTime);
    const rightTime = parseZonedTimestamp(right.eventTime);
    if (leftTime !== undefined && rightTime !== undefined && leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    if (leftTime === undefined && rightTime !== undefined) return 1;
    if (leftTime !== undefined && rightTime === undefined) return -1;
    return codePointCompare(left.id, right.id);
  });
}

interface EpisodeWatermarkEntry {
  id: DreamFixture["episodes"][number]["id"];
  ingestedAt: string;
  contentHash: string;
}

interface EpisodeWatermarkSnapshot {
  fixtureId: DreamFixture["id"];
  episodes: readonly EpisodeWatermarkEntry[];
}

function readWatermarkDataProperty(
  object: object,
  key: string,
  path: string,
): unknown {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(object, key);
  } catch {
    throw snapshotFailure(path, "property descriptor is unavailable");
  }
  if (descriptor === undefined || !("value" in descriptor)) {
    throw snapshotFailure(path, "an own data property is required");
  }
  return descriptor.value;
}

function readWatermarkString(
  object: object,
  key: string,
  path: string,
): string {
  const value = readWatermarkDataProperty(object, key, path);
  if (typeof value !== "string" || value.length === 0) {
    throw snapshotFailure(path, "a non-empty string is required");
  }
  return value;
}

function snapshotEpisodeWatermark(
  fixture: DreamFixture,
  path: string,
): EpisodeWatermarkSnapshot {
  if (fixture === null || typeof fixture !== "object" || Array.isArray(fixture)) {
    throw snapshotFailure(path, "fixture metadata must be an object");
  }
  const fixtureId = readWatermarkString(
    fixture,
    "id",
    `${path}.id`,
  ) as DreamFixture["id"];
  const episodeValue = readWatermarkDataProperty(
    fixture,
    "episodes",
    `${path}.episodes`,
  );
  if (!Array.isArray(episodeValue)) {
    throw snapshotFailure(`${path}.episodes`, "episodes must be an array");
  }
  const lengthValue = readWatermarkDataProperty(
    episodeValue,
    "length",
    `${path}.episodes.length`,
  );
  if (
    typeof lengthValue !== "number" ||
    !Number.isSafeInteger(lengthValue) ||
    lengthValue < 0
  ) {
    throw snapshotFailure(`${path}.episodes.length`, "length is invalid");
  }

  const episodes: EpisodeWatermarkEntry[] = [];
  for (let index = 0; index < lengthValue; index += 1) {
    const episodePath = `${path}.episodes[${index}]`;
    const episode = readWatermarkDataProperty(
      episodeValue,
      String(index),
      episodePath,
    );
    if (episode === null || typeof episode !== "object" || Array.isArray(episode)) {
      throw snapshotFailure(episodePath, "episode metadata must be an object");
    }
    episodes.push(
      Object.freeze({
        id: readWatermarkString(
          episode,
          "id",
          `${episodePath}.id`,
        ) as EpisodeWatermarkEntry["id"],
        ingestedAt: readWatermarkString(
          episode,
          "ingestedAt",
          `${episodePath}.ingestedAt`,
        ),
        contentHash: readWatermarkString(
          episode,
          "contentHash",
          `${episodePath}.contentHash`,
        ),
      }),
    );
  }
  return Object.freeze({
    fixtureId,
    episodes: Object.freeze(episodes),
  });
}

function deriveFixtureWatermark(
  fixture: DreamFixture,
  path = "fixtureWatermark",
): string {
  const snapshot = snapshotEpisodeWatermark(fixture, path);
  const episodes = snapshot.episodes.slice().sort((left, right) => {
    const timeOrder = codePointCompare(left.ingestedAt, right.ingestedAt);
    return timeOrder || codePointCompare(left.id, right.id);
  });
  const latest = episodes[episodes.length - 1];
  return latest === undefined
    ? `${snapshot.fixtureId}:0`
    : `${snapshot.fixtureId}:${episodes.length}:${latest.ingestedAt}:${latest.contentHash}`;
}

function assertWatermark(value: unknown, stage: DreamStage): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new PipelineError(
      stage,
      "watermark_invalid",
      "Repository watermark is invalid.",
      true,
      "schema",
    );
  }
  return value;
}

function captureWatermarkReader(
  options: RunDreamOptions,
): (() => WatermarkValue) | undefined {
  if (options.latestWatermark !== undefined) {
    return options.latestWatermark;
  }
  if (options.repository !== undefined) {
    return options.repository.latestWatermark.bind(options.repository);
  }
  return undefined;
}

function validateAdapterMeta(
  value: unknown,
  stage: DreamStage,
): asserts value is AdapterMeta {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new PipelineError(
      stage,
      "adapter_meta_invalid",
      "Adapter metadata failed schema validation.",
      false,
      "schema",
    );
  }
  const meta = value as Partial<Record<keyof AdapterMeta, unknown>>;
  if (
    typeof meta.id !== "string" ||
    meta.id.length === 0 ||
    typeof meta.version !== "string" ||
    meta.version.length === 0 ||
    typeof meta.deterministic !== "boolean" ||
    typeof meta.network !== "boolean" ||
    typeof meta.synthetic !== "boolean" ||
    (meta.provider !== undefined && typeof meta.provider !== "string") ||
    (meta.model !== undefined && typeof meta.model !== "string")
  ) {
    throw new PipelineError(
      stage,
      "adapter_meta_invalid",
      "Adapter metadata failed schema validation.",
      false,
      "schema",
    );
  }
}

interface SuccessfulAdapterData<T> {
  data: T;
  meta: AdapterMeta;
  responseHash: string;
  warnings: string[];
}

function unwrapAdapterResult<T>(
  result: AdapterResult<T>,
  expectedMeta: AdapterMeta,
  stage: DreamStage,
): SuccessfulAdapterData<T> {
  if (result === null || typeof result !== "object") {
    throw new PipelineError(
      stage,
      "adapter_result_invalid",
      "Adapter response failed schema validation.",
      false,
      "schema",
    );
  }
  validateAdapterMeta(result.meta, stage);
  if (canonicalize(result.meta) !== canonicalize(expectedMeta)) {
    throw new PipelineError(
      stage,
      "adapter_meta_mismatch",
      "Adapter response metadata does not match the frozen manifest.",
      false,
      "schema",
    );
  }
  if (!Array.isArray(result.warnings) || result.warnings.some((item) => typeof item !== "string")) {
    throw new PipelineError(
      stage,
      "adapter_warnings_invalid",
      "Adapter warnings failed schema validation.",
      false,
      "schema",
    );
  }
  if (result.ok !== true && result.ok !== false) {
    throw new PipelineError(
      stage,
      "adapter_result_invalid",
      "Adapter response failed schema validation.",
      false,
      "schema",
    );
  }
  if (!result.ok) {
    const failure = result.error;
    if (
      failure === null ||
      typeof failure !== "object" ||
      typeof failure.code !== "string" ||
      failure.code.length === 0 ||
      typeof failure.message !== "string" ||
      typeof failure.retryable !== "boolean"
    ) {
      throw new PipelineError(
        stage,
        "adapter_failure_invalid",
        "Adapter failure response failed schema validation.",
        false,
        "schema",
      );
    }
    throw new PipelineError(
      stage,
      failure.code,
      failure.message,
      failure.retryable,
      "adapter",
    );
  }
  if (typeof result.responseHash !== "string" || result.responseHash.length === 0) {
    throw new PipelineError(
      stage,
      "adapter_hash_invalid",
      "Adapter response hash failed schema validation.",
      false,
      "schema",
    );
  }
  return {
    data: result.data,
    meta: result.meta,
    responseHash: result.responseHash,
    warnings: result.warnings.slice(),
  };
}

async function assertAdapterHash<T>(
  result: SuccessfulAdapterData<T>,
  stage: DreamStage,
): Promise<void> {
  const expected = await sha256({
    data: result.data,
    meta: result.meta,
    warnings: result.warnings,
  });
  if (expected !== result.responseHash) {
    throw new PipelineError(
      stage,
      "adapter_hash_mismatch",
      "Adapter response integrity check failed.",
      false,
      "schema",
    );
  }
}

function sensitivityRank(value: Claim["sensitivity"]): number {
  if (value === "sensitive") return 2;
  if (value === "personal") return 1;
  return 0;
}

function candidateSources(
  candidate: ClaimCandidate,
  anchors: readonly EvidenceAnchor[],
  sources: readonly SourceRef[],
): SourceRef[] {
  const sourceIds = new Set(
    candidate.evidenceRefs.map((reference) => {
      const anchor = anchors.find((item) => item.id === reference);
      if (anchor === undefined) {
        throw new PipelineError(
          "consolidate",
          "claim_anchor_missing",
          "Validated claim evidence is no longer available.",
          false,
          "kernel",
        );
      }
      return anchor.sourceRefId;
    }),
  );
  return [...sourceIds].map((sourceId) => {
    const source = sources.find((item) => item.id === sourceId);
    if (source === undefined) {
      throw new PipelineError(
        "consolidate",
        "claim_source_missing",
        "Validated claim source is no longer available.",
        false,
        "kernel",
      );
    }
    return source;
  });
}

function consolidateClaims(
  candidates: readonly ClaimCandidate[],
  fixture: DreamFixture,
): Claim[] {
  const seen = new Set<ClaimId>();
  return candidates.map((candidate) => {
    if (seen.has(candidate.id)) {
      throw new PipelineError(
        "consolidate",
        "duplicate_claim_id",
        "Claim candidates contain duplicate IDs.",
        false,
        "schema",
      );
    }
    seen.add(candidate.id);
    const sources = candidateSources(
      candidate,
      fixture.evidenceAnchors,
      fixture.sources,
    );
    const source = sources.slice().sort((left, right) =>
      codePointCompare(left.id, right.id),
    )[0];
    if (source === undefined) {
      throw new PipelineError(
        "consolidate",
        "claim_source_missing",
        "Claim candidate has no validated source.",
        false,
        "schema",
      );
    }
    const sensitivity = sources
      .map((item) => item.sensitivity)
      .sort((left, right) => sensitivityRank(right) - sensitivityRank(left))[0];
    if (sensitivity === undefined) {
      throw new PipelineError(
        "consolidate",
        "claim_sensitivity_missing",
        "Claim sensitivity could not be derived.",
        false,
        "schema",
      );
    }
    const allowedUses = stableUnique(
      sources.flatMap((item) => item.allowedUses),
    );
    return {
      id: candidate.id,
      subject: candidate.subject,
      predicate: candidate.predicate,
      value: candidate.value,
      kind: candidate.kind,
      scope: candidate.scope,
      evidenceRefs: candidate.evidenceRefs.slice(),
      cognitiveConfidence: candidate.kind === "inferred" ? 0.8 : 1,
      validFrom: source.asOf ?? source.capturedAt,
      ...(source.expiresAt === undefined ? {} : { validTo: source.expiresAt }),
      recordedAt: source.capturedAt,
      status: "active",
      sensitivity,
      allowedUses,
    };
  });
}

function consolidateHypotheses(
  candidates: readonly HypothesisCandidate[],
): Hypothesis[] {
  const seen = new Set<string>();
  return candidates.map((candidate) => {
    if (seen.has(candidate.id)) {
      throw new PipelineError(
        "incubate",
        "duplicate_hypothesis_id",
        "Hypothesis candidates contain duplicate IDs.",
        false,
        "schema",
      );
    }
    seen.add(candidate.id);
    return {
      id: candidate.id,
      premiseIds: candidate.premiseIds.slice(),
      question: candidate.question,
      expectedImpact: candidate.expectedImpact,
      evidenceRefs: candidate.evidenceRefs.slice(),
      status: "accepted",
    };
  });
}

function bindHypotheses(
  scenarios: readonly Scenario[],
  hypotheses: readonly Hypothesis[],
): Scenario[] {
  const hypothesisIds = hypotheses.map((item) => item.id);
  return scenarios.map((scenario) => ({
    ...scenario,
    hypothesisIds: hypothesisIds.slice(),
    assumptions: scenario.assumptions.map((item) => ({
      ...item,
      sourcePremiseIds: item.sourcePremiseIds.slice(),
    })),
    simulationValues: scenario.simulationValues.map((item) => ({
      ...item,
      sourcePremiseIds: item.sourcePremiseIds.slice(),
    })),
    patch: scenario.patch.map((item) => ({ ...item })),
    metrics: { ...scenario.metrics },
    hardViolations: scenario.hardViolations.slice(),
    warnings: scenario.warnings.slice(),
    rankKey: scenario.rankKey.slice(),
  }));
}

function critiqueScenarios(
  fixture: DreamFixture,
  scenarios: readonly Scenario[],
  hypotheses: readonly Hypothesis[],
): Scenario[] {
  const validHypothesisIds = new Set(hypotheses.map((item) => item.id));
  return scenarios.map((scenario) => {
    if (
      scenario.hypothesisIds.length !== hypotheses.length ||
      scenario.hypothesisIds.some((id) => !validHypothesisIds.has(id))
    ) {
      throw new PipelineError(
        "critique",
        "scenario_hypothesis_invalid",
        "Scenario hypothesis references are not closed.",
        false,
        "kernel",
      );
    }
    const validation = validateScenarioPatch(fixture, scenario.patch);
    if (
      validation.valid !== (scenario.hardViolations.length === 0) ||
      canonicalize(validation.hardViolations) !== canonicalize(scenario.hardViolations)
    ) {
      throw new PipelineError(
        "critique",
        "scenario_validation_mismatch",
        "Scenario validation did not match the deterministic patch result.",
        false,
        "kernel",
      );
    }
    if (
      scenario.status === "feasible" &&
      (!scenario.feasible || !scenario.zeroHardConflict || !validation.valid)
    ) {
      throw new PipelineError(
        "critique",
        "scenario_feasibility_invalid",
        "Feasible scenario did not pass deterministic validation.",
        false,
        "kernel",
      );
    }
    return scenario;
  });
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

function scenarioPremiseIds(
  scenario: Scenario,
  hypotheses: readonly Hypothesis[],
): FactualPremiseId[] {
  return stableUnique<FactualPremiseId>([
    ...scenario.assumptions.flatMap((item) => item.sourcePremiseIds),
    ...scenario.simulationValues.flatMap((item) => item.sourcePremiseIds),
    ...hypotheses
      .filter((item) => scenario.hypothesisIds.includes(item.id))
      .flatMap((item) => item.premiseIds),
  ]);
}

function premiseExpiry(
  premiseId: FactualPremiseId,
  fixture: DreamFixture,
  claims: readonly Claim[],
): string | undefined {
  if (premiseId.startsWith("claim_")) {
    return [...claims, ...fixture.claims].find((item) => item.id === premiseId)
      ?.validTo;
  }
  if (premiseId.startsWith("constraint_")) {
    return fixture.constraints.find((item) => item.id === premiseId)?.validTo;
  }
  if (premiseId.startsWith("inventory_")) {
    return fixture.inventory.find((item) => item.id === premiseId)?.expiresAt;
  }
  if (premiseId.startsWith("source_")) {
    return fixture.sources.find((item) => item.id === premiseId)?.expiresAt;
  }
  return undefined;
}

function earliestExpiry(
  premiseIds: readonly FactualPremiseId[],
  fixture: DreamFixture,
  claims: readonly Claim[],
): string {
  const expiries = premiseIds
    .map((item) => premiseExpiry(item, fixture, claims))
    .filter((item): item is string => item !== undefined)
    .map((value) => ({ value, instant: parseZonedTimestamp(value) }))
    .filter(
      (item): item is { value: string; instant: number } =>
        item.instant !== undefined,
    )
    .sort((left, right) => left.instant - right.instant || codePointCompare(left.value, right.value));
  const first = expiries[0];
  if (first === undefined) {
    throw new PipelineError(
      "wake",
      "proposal_expiry_missing",
      "Proposal dynamic premise expiry is missing.",
      false,
      "kernel",
    );
  }
  return first.value;
}

function assertPremiseClosure(
  premiseIds: readonly FactualPremiseId[],
  fixture: DreamFixture,
  claims: readonly Claim[],
): void {
  const known = new Set<FactualPremiseId>([
    fixture.plan.id,
    ...fixture.claims.map((item) => item.id),
    ...claims.map((item) => item.id),
    ...fixture.constraints.map((item) => item.id),
    ...fixture.inventory.map((item) => item.id),
    ...fixture.sources.map((item) => item.id),
  ]);
  if (premiseIds.some((item) => !known.has(item))) {
    throw new PipelineError(
      "wake",
      "proposal_premise_missing",
      "Proposal contains an unresolved factual premise.",
      false,
      "kernel",
    );
  }
}

function proposalEvidenceRefs(
  scenario: Scenario,
  conflicts: readonly Conflict[],
  hypotheses: readonly Hypothesis[],
  fixture: DreamFixture,
): EvidenceAnchorId[] {
  const refs = stableUnique<EvidenceAnchorId>([
    ...conflicts.flatMap((item) => item.evidenceRefs),
    ...hypotheses
      .filter((item) => scenario.hypothesisIds.includes(item.id))
      .flatMap((item) => item.evidenceRefs),
  ]);
  const known = new Set(fixture.evidenceAnchors.map((item) => item.id));
  if (refs.some((item) => !known.has(item))) {
    throw new PipelineError(
      "wake",
      "proposal_evidence_missing",
      "Proposal evidence references are not closed.",
      false,
      "kernel",
    );
  }
  return refs;
}

function proposalRationale(scenario: Scenario): string[] {
  if (scenario.id === domainIds.scenario("scenario_minimal_change")) {
    return [
      "在满足全部硬约束的前提下保留更多原行程。",
      "替换四人房、降低第二日步行并调整闭馆景点日期。",
    ];
  }
  return [
    "在满足全部硬约束的前提下降低步行和楼梯风险。",
    "使用无障碍友好住宿并增加休息留白。",
  ];
}

async function buildProposals(
  fixture: DreamFixture,
  runId: DreamRunId,
  inputSnapshotSignature: string,
  planContentSignature: string,
  claims: readonly Claim[],
  conflicts: readonly Conflict[],
  hypotheses: readonly Hypothesis[],
  scenarios: readonly Scenario[],
  signal: AbortSignal | undefined,
): Promise<Proposal[]> {
  const proposals: Proposal[] = [];
  for (const scenario of scenarios) {
    if (
      scenario.status !== "feasible" ||
      !scenario.feasible ||
      !scenario.zeroHardConflict ||
      scenario.hardViolations.length !== 0
    ) {
      continue;
    }
    throwIfAborted(signal, "wake");
    const requiredPremiseIds = scenarioPremiseIds(scenario, hypotheses);
    assertPremiseClosure(requiredPremiseIds, fixture, claims);
    const expiry = earliestExpiry(requiredPremiseIds, fixture, claims);
    const evidenceRefs = proposalEvidenceRefs(
      scenario,
      conflicts,
      hypotheses,
      fixture,
    );
    const suffix = scenario.id.replace(/^scenario_/u, "");
    const proposalCore = proposalIntegrityFields({
      id: domainIds.proposal(`proposal_${suffix}`),
      scenarioId: scenario.id,
      dreamRunId: runId,
      basePlanVersionId: fixture.plan.id,
      inputSnapshotSignature,
      requiredPremiseIds,
      earliestPremiseExpiry: expiry,
      planDiff: scenario.patch.map((item) => ({ ...item })),
      rationale: proposalRationale(scenario),
      evidenceRefs,
      cognitiveConfidenceBand: "high",
      sourceQualityBand: "high",
      timeStatus: "current",
      risk: "low",
      reviewStatus: "ready",
      expiresAt: expiry,
    });
    const validationSignature =
      await computeProposalValidationSignature(proposalCore, {
        engineVersion: ENGINE_VERSION,
        ruleVersion: RULE_VERSION,
        schemaVersion: SCHEMA_VERSION,
        planContentSignature,
        scenarioMetrics: scenario.metrics,
        scenarioHardViolations: scenario.hardViolations,
      });
    throwIfAborted(signal, "wake");
    const idempotencyKey = await computeProposalIdempotencyKey(
      proposalCore,
      validationSignature,
    );
    throwIfAborted(signal, "wake");
    proposals.push({
      ...proposalCore,
      validationSignature,
      idempotencyKey,
    });
  }
  return proposals;
}

function addReviewDays(fixedClock: string, days: number): string {
  const instant = parseZonedTimestamp(fixedClock);
  if (instant === undefined) {
    throw new PipelineError(
      "wake",
      "fixed_clock_invalid",
      "Fixed clock is invalid.",
      false,
      "kernel",
    );
  }
  return new Date(instant + days * 86_400_000).toISOString();
}

async function buildMemoryProposals(
  fixture: DreamFixture,
  claims: readonly Claim[],
  inputSnapshotSignature: string,
): Promise<MemoryProposal[]> {
  const supportIds = [
    domainIds.evidenceAnchor("anchor_osaka_feedback"),
    domainIds.evidenceAnchor("anchor_grandma_knee_discomfort"),
  ];
  const support = supportIds
    .map((id) => fixture.evidenceAnchors.find((item) => item.id === id))
    .filter((item): item is EvidenceAnchor => item !== undefined);
  const hasPacing = claims.some(
    (item) => item.predicate === "traveler.prefers_relaxed_pacing",
  );
  const hasKneeContext = claims.some(
    (item) => item.predicate === "traveler.knee_discomfort",
  );
  if (support.length !== supportIds.length || !hasPacing || !hasKneeContext) {
    return [];
  }
  const candidateClaim: Claim = {
    id: domainIds.claim("claim_candidate_family_trip_relaxed_pacing"),
    subject: "traveler_adult_primary",
    predicate: "traveler.prefers_relaxed_family_trip_pacing",
    value: "低步行强度与下午留白",
    kind: "inferred",
    scope: "family-trip",
    evidenceRefs: supportIds,
    cognitiveConfidence: 0.7,
    validFrom: fixture.fixedClock,
    recordedAt: fixture.fixedClock,
    status: "candidate",
    sensitivity: "sensitive",
    allowedUses: ["personalization", "narration"],
  };
  const expiresAt = addReviewDays(fixture.fixedClock, 30);
  const idempotencyKey = await sha256({
    kind: "memory_proposal",
    inputSnapshotSignature,
    candidateClaim,
    supportEvidenceAnchorIds: supportIds,
    counterEvidenceAnchorIds: [],
    status: "needs_confirmation",
  });
  return [
    {
      id: domainIds.memoryProposal(
        "memory_proposal_family_trip_relaxed_pacing",
      ),
      candidateClaim,
      supportEvidenceAnchors: support.map((item) => ({ ...item })),
      counterEvidenceAnchors: [],
      scope: "family-trip",
      allowedUses: ["personalization", "narration"],
      status: "needs_confirmation",
      proposedAt: fixture.fixedClock,
      expiresAt,
      idempotencyKey,
    },
  ];
}

function makeCounts(
  fixture: DreamFixture | null,
  claims: readonly Claim[],
  conflicts: readonly Conflict[],
  hypotheses: readonly Hypothesis[],
  scenarios: readonly Scenario[],
  proposals: readonly Proposal[],
): WakeReportCounts {
  return {
    episodes: fixture?.episodes.length ?? 0,
    claims: claims.length,
    conflicts: conflicts.length,
    hypotheses: hypotheses.length,
    scenarios: scenarios.length,
    proposals: proposals.length,
  };
}

function makeWakeReport(
  fixture: DreamFixture,
  runId: DreamRunId,
  counts: WakeReportCounts,
  conflicts: readonly Conflict[],
  proposals: readonly Proposal[],
  memoryProposals: readonly MemoryProposal[],
  scenarioWarnings: readonly string[],
): WakeReportModel {
  const hasReadyProposal = proposals.length > 0;
  const summaryLines = [
    hasReadyProposal
      ? `行程变化：发现 ${counts.conflicts} 个冲突，形成 ${counts.proposals} 个当前可审核方案。`
      : `行程变化：发现 ${counts.conflicts} 个冲突，当前没有可直接审核的可行方案。`,
    `候选记忆变化：${memoryProposals.length} 条待确认记忆；未确认前不参与方案验证与排序。`,
  ];
  const questions = hasReadyProposal
    ? ["请在接受任一行程变化前确认计划差异与证据。"]
    : ["请刷新动态前提或明确放宽硬约束；系统不会自动降低任何硬约束。"];
  return {
    id: `wake_report_${runId}`,
    runId,
    generatedAt: fixture.fixedClock,
    title: "东京家庭行程唤醒报告",
    summaryLines,
    counts,
    conflictIds: conflicts.map((item) => item.id),
    proposalIds: proposals.map((item) => item.id),
    memoryProposalIds: memoryProposals.map((item) => item.id),
    questions,
    warnings: stableUnique(scenarioWarnings),
  };
}

function safePipelineError(
  error: unknown,
  stage: DreamStage,
  signal: AbortSignal | undefined,
): PipelineError {
  if (signal?.aborted === true) return new CancellationError(stage);
  if (error instanceof PipelineError) return error;
  if (error instanceof EvidenceError) {
    return new PipelineError(
      stage,
      error.code,
      "Adapter output failed evidence and schema validation.",
      false,
      "schema",
    );
  }
  if (error instanceof NarrativeValidationError) {
    return new PipelineError(
      stage,
      error.code,
      "Adapter narration failed approved-model and token validation.",
      false,
      "schema",
    );
  }
  if (error instanceof SnapshotDataError) {
    return new PipelineError(
      stage,
      "snapshot_schema_invalid",
      "Input or adapter data could not be snapshotted safely.",
      false,
      "schema",
    );
  }
  return new PipelineError(
    stage,
    `${stage}_failed`,
    "Dream stage failed safely without producing derived proposals.",
    false,
    "kernel",
  );
}

function makeResult(
  state: {
    fixture: DreamFixture | null;
    adapterMeta: AdapterMeta;
    stages: StageResult[];
    claims: Claim[];
    conflicts: Conflict[];
    hypotheses: Hypothesis[];
    scenarios: Scenario[];
    proposals: Proposal[];
    memoryProposals: MemoryProposal[];
    wakeReport: WakeReportModel | null;
    narration: string;
    inputSnapshotSignature: string;
    planContentSignature: string;
    dreamOutputSignature?: string;
    inputWatermark: string;
    latestWatermark: string;
    newEventsPending: boolean;
    runId: DreamRunId;
    status: DreamRun["status"];
    error?: DreamRunError;
  },
): DreamRunResult {
  const counts = makeCounts(
    state.fixture,
    state.claims,
    state.conflicts,
    state.hypotheses,
    state.scenarios,
    state.proposals,
  );
  const validationSignatures = state.proposals.map(
    (item) => item.validationSignature,
  );
  const signatures: DreamRunSignatures = {
    inputSnapshotSignature: state.inputSnapshotSignature,
    planContentSignature: state.planContentSignature,
    validationSignatures,
    ...(state.dreamOutputSignature === undefined
      ? {}
      : { dreamOutputSignature: state.dreamOutputSignature }),
  };
  const fixture = state.fixture;
  const run: DreamRun = {
    id: state.runId,
    snapshotId:
      fixture?.id ?? domainIds.dreamFixture("fixture_unavailable"),
    fixedClock: fixture?.fixedClock ?? "1970-01-01T00:00:00Z",
    timezone: fixture?.timezone ?? "UTC",
    seed: fixture?.seed ?? "unavailable",
    engineVersion: ENGINE_VERSION,
    ruleVersion: RULE_VERSION,
    schemaVersion: SCHEMA_VERSION,
    adapterMeta: state.adapterMeta,
    stageResults: state.stages,
    inputSignature: state.inputSnapshotSignature,
    ...(state.dreamOutputSignature === undefined
      ? {}
      : { outputSignature: state.dreamOutputSignature }),
    status: state.status,
    inputWatermark: state.inputWatermark,
    latestWatermark: state.latestWatermark,
    newEventsPending: state.newEventsPending,
  };
  const result: DreamRunResult = {
    run,
    stages: state.stages,
    claims: state.claims,
    conflicts: state.conflicts,
    hypotheses: state.hypotheses,
    scenarios: state.scenarios,
    proposals: state.proposals,
    memoryProposals: state.memoryProposals,
    wakeReport: state.wakeReport,
    narration: state.narration,
    counts,
    signatures,
    inputSignature: state.inputSnapshotSignature,
    inputSnapshotSignature: state.inputSnapshotSignature,
    planContentSignature: state.planContentSignature,
    validationSignatures,
    ...(state.dreamOutputSignature === undefined
      ? {}
      : {
          outputSignature: state.dreamOutputSignature,
          dreamOutputSignature: state.dreamOutputSignature,
        }),
    inputWatermark: state.inputWatermark,
    latestWatermark: state.latestWatermark,
    newEventsPending: state.newEventsPending,
    ...(state.error === undefined ? {} : { error: state.error }),
  };
  return snapshotPlainData(result, "dreamRunResult");
}

export async function runDream(
  fixture: DreamFixture,
  adapter: DreamingAdapter,
  options: RunDreamOptions = {},
): Promise<DreamRunResult> {
  const stages = makeStages();
  const signal = options.signal;
  const locale = options.locale ?? DEFAULT_LOCALE;
  let currentStage: DreamStage = "freeze";
  let frozenFixture: DreamFixture | null = null;
  let adapterMeta = fallbackAdapterMeta;
  let inputSnapshotSignature = "";
  let planContentSignature = "";
  let inputWatermark = "unavailable";
  let latestWatermark = "unavailable";
  let runId = domainIds.dreamRun("run_unavailable");
  let claims: Claim[] = [];
  let conflicts: Conflict[] = [];
  let hypotheses: Hypothesis[] = [];
  let scenarios: Scenario[] = [];
  let proposals: Proposal[] = [];
  let memoryProposals: MemoryProposal[] = [];
  let wakeReport: WakeReportModel | null = null;
  let narration = "";
  let newEventsPending = false;
  let watermarkReader: (() => WatermarkValue) | undefined;

  beginStage(stages, "freeze", []);
  try {
    if (typeof locale !== "string" || locale.length === 0) {
      throw new PipelineError(
        "freeze",
        "locale_invalid",
        "Dream run locale is invalid.",
        false,
        "schema",
      );
    }
    frozenFixture = snapshotPlainData(fixture, "fixture");
    adapterMeta = snapshotPlainData(
      invokeAdapterSync("freeze", signal, () => adapter.describe()),
      "adapterMeta",
    );
    validateAdapterMeta(adapterMeta, "freeze");
    watermarkReader = captureWatermarkReader(options);
    const capturedWatermark =
      options.inputWatermark ??
      (watermarkReader === undefined
        ? deriveFixtureWatermark(frozenFixture)
        : watermarkReader());
    inputWatermark = assertWatermark(await capturedWatermark, "freeze");
    latestWatermark = inputWatermark;
    throwIfAborted(signal, "freeze");
    const manifest = {
      snapshotId: frozenFixture.id,
      fixedClock: frozenFixture.fixedClock,
      timezone: frozenFixture.timezone,
      seed: frozenFixture.seed,
      engineVersion: ENGINE_VERSION,
      ruleVersion: RULE_VERSION,
      schemaVersion: SCHEMA_VERSION,
      locale,
      adapterMeta,
      inputWatermark,
    };
    [inputSnapshotSignature, planContentSignature] = await Promise.all([
      sha256({ manifest, fixture: frozenFixture }),
      sha256(planContentValue(frozenFixture.plan)),
    ]);
    throwIfAborted(signal, "freeze");
    runId = domainIds.dreamRun(
      `run_${inputSnapshotSignature.slice(0, 24)}`,
    );
    completeStage(
      stages,
      "freeze",
      [frozenFixture.id],
      snapshotIds(frozenFixture),
    );

    currentStage = "replay";
    beginStage(
      stages,
      currentStage,
      frozenFixture.episodes.map((item) => item.id),
    );
    throwIfAborted(signal, currentStage);
    const replayedEpisodes = replayEpisodes(frozenFixture);
    completeStage(
      stages,
      currentStage,
      frozenFixture.episodes.map((item) => item.id),
      replayedEpisodes.map((item) => item.id),
    );

    currentStage = "extract";
    const extractInputs: DomainId[] = [
      frozenFixture.id,
      ...replayedEpisodes.map((item) => item.id),
      ...frozenFixture.sources.map((item) => item.id),
      ...frozenFixture.evidenceAnchors.map((item) => item.id),
    ];
    beginStage(stages, currentStage, extractInputs);
    throwIfAborted(signal, currentStage);
    const extractRequest: ExtractRequest = snapshotPlainData(
      {
        runId,
        fixedClock: frozenFixture.fixedClock,
        seed: frozenFixture.seed,
        locale,
        schemaVersion: SCHEMA_VERSION,
        snapshotRefs: [frozenFixture.id],
        sources: frozenFixture.sources,
        evidenceAnchors: frozenFixture.evidenceAnchors,
        policy: localPlanningPolicy,
      },
      "extractRequest",
    );
    const rawClaims = snapshotPlainData(
      await invokeAdapter(currentStage, signal, () =>
        adapter.extractClaims(extractRequest),
      ),
      "extractResult",
    );
    throwIfAborted(signal, currentStage);
    const extracted = unwrapAdapterResult(
      rawClaims,
      adapterMeta,
      currentStage,
    );
    if (!Array.isArray(extracted.data)) {
      throw new PipelineError(
        currentStage,
        "claim_candidates_invalid",
        "Claim candidate response failed schema validation.",
        false,
        "schema",
      );
    }
    await assertAdapterHash(extracted, currentStage);
    throwIfAborted(signal, currentStage);
    const claimCandidates = await Promise.all(
      extracted.data.map((candidate) =>
        validateClaimCandidate(
          candidate,
          frozenFixture?.evidenceAnchors ?? [],
          frozenFixture?.sources ?? [],
          localPlanningPolicy,
        ),
      ),
    );
    throwIfAborted(signal, currentStage);
    completeStage(
      stages,
      currentStage,
      extractInputs,
      claimCandidates.map((item) => item.id),
      extracted.warnings,
    );

    currentStage = "consolidate";
    beginStage(
      stages,
      currentStage,
      claimCandidates.map((item) => item.id),
    );
    throwIfAborted(signal, currentStage);
    claims = consolidateClaims(claimCandidates, frozenFixture);
    completeStage(
      stages,
      currentStage,
      claimCandidates.map((item) => item.id),
      claims.map((item) => item.id),
    );

    currentStage = "resolve";
    const resolveInputs: DomainId[] = [
      frozenFixture.plan.id,
      ...frozenFixture.claims.map((item) => item.id),
      ...frozenFixture.constraints.map((item) => item.id),
      ...frozenFixture.inventory.map((item) => item.id),
    ];
    beginStage(stages, currentStage, resolveInputs);
    throwIfAborted(signal, currentStage);
    conflicts = detectConflicts(frozenFixture);
    completeStage(
      stages,
      currentStage,
      resolveInputs,
      conflicts.map((item) => item.id),
    );

    currentStage = "incubate";
    const incubateInputs: DomainId[] = [
      ...claims.map((item) => item.id),
      ...conflicts.map((item) => item.id),
    ];
    beginStage(stages, currentStage, incubateInputs);
    throwIfAborted(signal, currentStage);
    const hypothesisRequest: HypothesisRequest = snapshotPlainData(
      {
        ...extractRequest,
        claimCandidates,
      },
      "hypothesisRequest",
    );
    const rawHypotheses = snapshotPlainData(
      await invokeAdapter(currentStage, signal, () =>
        adapter.generateHypotheses(hypothesisRequest),
      ),
      "hypothesisResult",
    );
    throwIfAborted(signal, currentStage);
    const generated = unwrapAdapterResult(
      rawHypotheses,
      adapterMeta,
      currentStage,
    );
    if (!Array.isArray(generated.data)) {
      throw new PipelineError(
        currentStage,
        "hypothesis_candidates_invalid",
        "Hypothesis candidate response failed schema validation.",
        false,
        "schema",
      );
    }
    await assertAdapterHash(generated, currentStage);
    throwIfAborted(signal, currentStage);
    const hypothesisCandidates = await Promise.all(
      generated.data.map((candidate) =>
        validateHypothesisCandidate(candidate, hypothesisRequest),
      ),
    );
    throwIfAborted(signal, currentStage);
    hypotheses = consolidateHypotheses(hypothesisCandidates);
    completeStage(
      stages,
      currentStage,
      incubateInputs,
      hypotheses.map((item) => item.id),
      generated.warnings,
    );

    currentStage = "simulate";
    const simulateInputs: DomainId[] = [
      frozenFixture.plan.id,
      ...conflicts.map((item) => item.id),
      ...hypotheses.map((item) => item.id),
    ];
    beginStage(stages, currentStage, simulateInputs);
    throwIfAborted(signal, currentStage);
    scenarios = bindHypotheses(
      simulateScenarios(frozenFixture, conflicts),
      hypotheses,
    );
    completeStage(
      stages,
      currentStage,
      simulateInputs,
      scenarios.map((item) => item.id),
      stableUnique(scenarios.flatMap((item) => item.warnings)),
    );

    currentStage = "critique";
    const critiqueInputs = scenarios.map((item) => item.id);
    beginStage(stages, currentStage, critiqueInputs);
    throwIfAborted(signal, currentStage);
    scenarios = critiqueScenarios(frozenFixture, scenarios, hypotheses);
    completeStage(
      stages,
      currentStage,
      critiqueInputs,
      scenarios.map((item) => item.id),
      stableUnique(scenarios.flatMap((item) => item.warnings)),
    );

    currentStage = "rank";
    const rankInputs = scenarios.map((item) => item.id);
    beginStage(stages, currentStage, rankInputs);
    throwIfAborted(signal, currentStage);
    scenarios = scenarios.slice().sort(compareScenarioRank);
    completeStage(
      stages,
      currentStage,
      rankInputs,
      scenarios.map((item) => item.id),
    );

    currentStage = "wake";
    const wakeInputs: DomainId[] = [
      ...conflicts.map((item) => item.id),
      ...hypotheses.map((item) => item.id),
      ...scenarios.map((item) => item.id),
    ];
    beginStage(stages, currentStage, wakeInputs);
    throwIfAborted(signal, currentStage);
    proposals = await buildProposals(
      frozenFixture,
      runId,
      inputSnapshotSignature,
      planContentSignature,
      claims,
      conflicts,
      hypotheses,
      scenarios,
      signal,
    );
    memoryProposals = await buildMemoryProposals(
      frozenFixture,
      claims,
      inputSnapshotSignature,
    );
    throwIfAborted(signal, currentStage);
    const counts = makeCounts(
      frozenFixture,
      claims,
      conflicts,
      hypotheses,
      scenarios,
      proposals,
    );
    const report = snapshotPlainData(
      makeWakeReport(
        frozenFixture,
        runId,
        counts,
        conflicts,
        proposals,
        memoryProposals,
        scenarios.flatMap((item) => item.warnings),
      ),
      "wakeReport",
    );
    wakeReport = report;
    const narrativeRequest = snapshotPlainData(
      {
        model: report,
        allowedTokens: [
          report.title,
          ...report.summaryLines,
          ...report.questions,
          ...report.warnings,
        ],
      },
      "narrativeRequest",
    );
    const validationAllowedTokens = snapshotPlainData(
      [
        report.title,
        ...report.summaryLines,
        ...report.questions,
        ...report.warnings,
      ],
      "narrativeValidationAllowedTokens",
    );
    const rawNarration = snapshotPlainData(
      await invokeAdapter(currentStage, signal, () =>
        adapter.narrate(narrativeRequest),
      ),
      "narrationResult",
    );
    throwIfAborted(signal, currentStage);
    const narrated = unwrapAdapterResult(
      rawNarration,
      adapterMeta,
      currentStage,
    );
    if (typeof narrated.data !== "string") {
      throw new PipelineError(
        currentStage,
        "narration_invalid",
        "Narration response failed schema validation.",
        false,
        "schema",
      );
    }
    await assertAdapterHash(narrated, currentStage);
    throwIfAborted(signal, currentStage);
    validateNarrativeOutput(narrated.data, validationAllowedTokens);
    narration = narrated.data;
    const wakeOutputs: DomainId[] = [
      ...proposals.map((item) => item.id),
      ...memoryProposals.map((item) => item.id),
    ];
    completeStage(
      stages,
      currentStage,
      wakeInputs,
      wakeOutputs,
      narrated.warnings,
    );

    currentStage = "review_ready";
    const reviewIds: DomainId[] = [
      ...proposals.map((item) => item.id),
      ...memoryProposals.map((item) => item.id),
    ];
    beginStage(stages, currentStage, reviewIds);
    throwIfAborted(signal, currentStage);
    latestWatermark =
      watermarkReader === undefined
        ? deriveFixtureWatermark(fixture, "latestFixtureWatermark")
        : assertWatermark(await watermarkReader(), currentStage);
    throwIfAborted(signal, currentStage);
    newEventsPending = latestWatermark !== inputWatermark;
    const completedReview = {
      ...stages[stageIndex(currentStage)],
      inputIds: reviewIds,
      outputIds: reviewIds,
      warnings: [],
      durationUnits: Math.max(1, reviewIds.length * 2),
      status: "completed" as const,
    };
    const signedStages = stages.map((stage, index) =>
      index === stageIndex(currentStage) ? completedReview : stage,
    );
    const dreamOutputSignature = await sha256({
      inputSnapshotSignature,
      planContentSignature,
      manifest: {
        snapshotId: frozenFixture.id,
        fixedClock: frozenFixture.fixedClock,
        timezone: frozenFixture.timezone,
        seed: frozenFixture.seed,
        engineVersion: ENGINE_VERSION,
        ruleVersion: RULE_VERSION,
        schemaVersion: SCHEMA_VERSION,
        adapterMeta,
        inputWatermark,
        locale,
      },
      stages: signedStages,
      claims,
      conflicts,
      hypotheses,
      scenarios,
      proposals,
      memoryProposals,
      wakeReport,
      narration,
      watermark: {
        inputWatermark,
        latestWatermark,
        newEventsPending,
      },
    });
    throwIfAborted(signal, currentStage);
    stages[stageIndex(currentStage)] = completedReview;
    return makeResult({
      fixture: frozenFixture,
      adapterMeta,
      stages,
      claims,
      conflicts,
      hypotheses,
      scenarios,
      proposals,
      memoryProposals,
      wakeReport,
      narration,
      inputSnapshotSignature,
      planContentSignature,
      dreamOutputSignature,
      inputWatermark,
      latestWatermark,
      newEventsPending,
      runId,
      status: "completed",
    });
  } catch (caught) {
    const error = safePipelineError(caught, currentStage, signal);
    stopStage(
      stages,
      error.stage,
      error instanceof CancellationError ? "canceled" : "failed",
    );
    proposals = [];
    memoryProposals = [];
    wakeReport = null;
    narration = "";
    if (inputSnapshotSignature.length === 0) {
      inputSnapshotSignature = await sha256({
        status: error instanceof CancellationError ? "canceled" : "failed",
        stage: error.stage,
        code: error.code,
      });
      runId = domainIds.dreamRun(
        `run_${inputSnapshotSignature.slice(0, 24)}`,
      );
    }
    if (planContentSignature.length === 0) {
      planContentSignature = await sha256({ plan: "unavailable" });
    }
    return makeResult({
      fixture: frozenFixture,
      adapterMeta,
      stages,
      claims,
      conflicts,
      hypotheses,
      scenarios,
      proposals,
      memoryProposals,
      wakeReport,
      narration,
      inputSnapshotSignature,
      planContentSignature,
      inputWatermark,
      latestWatermark,
      newEventsPending,
      runId,
      status: error instanceof CancellationError ? "canceled" : "failed",
      error: {
        stage: error.stage,
        code: error.code,
        message: error.message,
        retryable: error.retryable,
        source: error.source,
      },
    });
  }
}
