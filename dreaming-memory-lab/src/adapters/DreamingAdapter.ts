import type { EvidencePolicy } from "../domain/evidence";
import { sha256 } from "../domain/canonical";
import type {
  AdapterFailure,
  AdapterMeta,
  AdapterResult,
  ClaimId,
  ClaimKind,
  ClaimScope,
  DreamFixtureId,
  DreamRunId,
  EvidenceAnchor,
  EvidenceAnchorId,
  FactualPremiseId,
  HypothesisId,
  JsonValue,
  SourceRef,
  WakeReportModel,
} from "../domain/types";

export type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface ClaimCandidate {
  id: ClaimId;
  subject: string;
  predicate: string;
  value: JsonValue;
  kind: ClaimKind;
  scope: ClaimScope;
  evidenceRefs: EvidenceAnchorId[];
  premiseIds: FactualPremiseId[];
}

export interface HypothesisCandidate {
  id: HypothesisId;
  premiseIds: FactualPremiseId[];
  question: string;
  expectedImpact: string;
  evidenceRefs: EvidenceAnchorId[];
}

export interface ExtractRequest {
  runId: DreamRunId;
  fixedClock: string;
  seed: string;
  locale: string;
  schemaVersion: string;
  snapshotRefs: DreamFixtureId[];
  sources: SourceRef[];
  evidenceAnchors: EvidenceAnchor[];
  policy: EvidencePolicy;
}

export interface HypothesisRequest extends ExtractRequest {
  claimCandidates: ClaimCandidate[];
}

export interface NarrativeRequest {
  model: WakeReportModel;
  allowedTokens: string[];
}

export interface DreamingAdapter {
  describe(): AdapterMeta;
  extractClaims(
    request: ExtractRequest,
  ): Promise<AdapterResult<ClaimCandidate[]>>;
  generateHypotheses(
    request: HypothesisRequest,
  ): Promise<AdapterResult<HypothesisCandidate[]>>;
  narrate(request: NarrativeRequest): Promise<AdapterResult<string>>;
}

export type NarrativeErrorCode =
  | "narrative_request_invalid"
  | "narrative_model_invalid"
  | "narrative_markup_forbidden"
  | "narrative_token_forbidden";

export class NarrativeValidationError extends Error {
  readonly code: NarrativeErrorCode;
  readonly path: string;

  constructor(code: NarrativeErrorCode, path: string) {
    const messages: Record<NarrativeErrorCode, string> = {
      narrative_request_invalid: "narrative request invalid",
      narrative_model_invalid: "approved wake report model required",
      narrative_markup_forbidden: "narrative markup forbidden",
      narrative_token_forbidden: "narrative token forbidden",
    };
    super(`${messages[code]} at ${path}`);
    this.name = "NarrativeValidationError";
    this.code = code;
    this.path = path;
  }
}

const hasOwn = (value: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

function readExactDataRecord(
  value: unknown,
  expectedKeys: readonly string[],
  code: NarrativeErrorCode,
  path: string,
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new NarrativeValidationError(code, path);
  }

  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== expectedKeys.length ||
    keys.some(
      (key) => typeof key !== "string" || !expectedKeys.includes(key),
    )
  ) {
    throw new NarrativeValidationError(code, path);
  }

  const snapshot: Record<string, unknown> = {};
  for (const key of expectedKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !hasOwn(descriptor, "value")) {
      throw new NarrativeValidationError(code, path);
    }
    snapshot[key] = descriptor.value;
  }

  return snapshot;
}

function snapshotStringArray(
  value: unknown,
  code: NarrativeErrorCode,
  path: string,
): string[] {
  if (!Array.isArray(value)) {
    throw new NarrativeValidationError(code, path);
  }

  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== value.length + 1 ||
    keys.some(
      (key) =>
        key !== "length" &&
        (typeof key !== "string" || !/^(?:0|[1-9][0-9]*)$/u.test(key)),
    )
  ) {
    throw new NarrativeValidationError(code, path);
  }

  const snapshot: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (
      descriptor === undefined ||
      !hasOwn(descriptor, "value") ||
      typeof descriptor.value !== "string"
    ) {
      throw new NarrativeValidationError(code, `${path}[${index}]`);
    }
    snapshot.push(descriptor.value);
  }
  return snapshot;
}

function isFiniteCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function validateWakeReportModel(value: unknown): WakeReportModel {
  const model = readExactDataRecord(
    value,
    [
      "id",
      "runId",
      "generatedAt",
      "title",
      "summaryLines",
      "counts",
      "conflictIds",
      "proposalIds",
      "memoryProposalIds",
      "questions",
      "warnings",
    ],
    "narrative_model_invalid",
    "model",
  );

  const summaryLines = snapshotStringArray(
    model.summaryLines,
    "narrative_model_invalid",
    "model.summaryLines",
  );
  const conflictIds = snapshotStringArray(
    model.conflictIds,
    "narrative_model_invalid",
    "model.conflictIds",
  );
  const proposalIds = snapshotStringArray(
    model.proposalIds,
    "narrative_model_invalid",
    "model.proposalIds",
  );
  const memoryProposalIds = snapshotStringArray(
    model.memoryProposalIds,
    "narrative_model_invalid",
    "model.memoryProposalIds",
  );
  const questions = snapshotStringArray(
    model.questions,
    "narrative_model_invalid",
    "model.questions",
  );
  const warnings = snapshotStringArray(
    model.warnings,
    "narrative_model_invalid",
    "model.warnings",
  );

  if (
    typeof model.id !== "string" ||
    typeof model.runId !== "string" ||
    !model.runId.startsWith("run_") ||
    typeof model.generatedAt !== "string" ||
    typeof model.title !== "string" ||
    model.counts === null ||
    typeof model.counts !== "object"
  ) {
    throw new NarrativeValidationError("narrative_model_invalid", "model");
  }

  const countKeys = [
    "episodes",
    "claims",
    "conflicts",
    "hypotheses",
    "scenarios",
    "proposals",
  ] as const;
  const runtimeCounts = readExactDataRecord(
    model.counts,
    countKeys,
    "narrative_model_invalid",
    "model.counts",
  );
  for (const key of countKeys) {
    if (!isFiniteCount(runtimeCounts[key])) {
      throw new NarrativeValidationError(
        "narrative_model_invalid",
        `model.counts.${key}`,
      );
    }
  }

  return {
    id: model.id,
    runId: model.runId,
    generatedAt: model.generatedAt,
    title: model.title,
    summaryLines,
    counts: {
      episodes: runtimeCounts.episodes,
      claims: runtimeCounts.claims,
      conflicts: runtimeCounts.conflicts,
      hypotheses: runtimeCounts.hypotheses,
      scenarios: runtimeCounts.scenarios,
      proposals: runtimeCounts.proposals,
    },
    conflictIds,
    proposalIds,
    memoryProposalIds,
    questions,
    warnings,
  } as WakeReportModel;
}

export function validateNarrativeRequest(value: unknown): NarrativeRequest {
  const request = readExactDataRecord(
    value,
    ["model", "allowedTokens"],
    "narrative_request_invalid",
    "request",
  );

  const allowedTokens = snapshotStringArray(
    request.allowedTokens,
    "narrative_request_invalid",
    "request.allowedTokens",
  );

  return {
    model: validateWakeReportModel(request.model),
    allowedTokens,
  };
}

const fixedTemplateTokens = ["唤醒报告"] as const;

function assertApprovedTokenComposition(
  text: string,
  allowedTokens: readonly string[],
): void {
  const remainingUses = new Map<string, number>();
  for (const fragment of [...allowedTokens, ...fixedTemplateTokens]) {
    if (fragment.length > 0) {
      remainingUses.set(fragment, (remainingUses.get(fragment) ?? 0) + 1);
    }
  }

  const lines = text.split("\n");
  for (const line of lines) {
    const remaining = remainingUses.get(line) ?? 0;
    if (remaining === 0) {
      throw new NarrativeValidationError(
        "narrative_token_forbidden",
        "narrative",
      );
    }
    remainingUses.set(line, remaining - 1);
  }
}

export function validateNarrativeOutput(
  text: string,
  allowedTokens: readonly string[],
): void {
  if (typeof text !== "string") {
    throw new NarrativeValidationError("narrative_request_invalid", "narrative");
  }
  const approvedTokens = snapshotStringArray(
    allowedTokens,
    "narrative_request_invalid",
    "allowedTokens",
  );

  if (/<\/?[A-Za-z][^>]*>/u.test(text) || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(text)) {
    throw new NarrativeValidationError(
      "narrative_markup_forbidden",
      "narrative",
    );
  }

  const urls = text.match(/https?:\/\/[^\s<>"']+/giu) ?? [];
  if (
    urls.some(
      (url) => !approvedTokens.some((allowedToken) => allowedToken.includes(url)),
    )
  ) {
    throw new NarrativeValidationError(
      "narrative_token_forbidden",
      "narrative",
    );
  }

  assertApprovedTokenComposition(text, approvedTokens);
}

export function renderWakeTemplate(request: NarrativeRequest): string {
  const validated = validateNarrativeRequest(request);
  const modelFragments = [
    validated.model.title,
    ...validated.model.summaryLines,
    ...validated.model.questions,
    ...validated.model.warnings,
  ];
  const approvedFragments = modelFragments.filter((fragment) => {
    try {
      validateNarrativeOutput(fragment, validated.allowedTokens);
      return true;
    } catch {
      return false;
    }
  });
  const output = [fixedTemplateTokens[0], ...approvedFragments].join("\n");

  validateNarrativeOutput(output, validated.allowedTokens);
  return output;
}

function resultSnapshotError(root: string, reason: string): TypeError {
  return new TypeError(`Cannot snapshot adapter result ${root}: ${reason}`);
}

function snapshotResultValue<T>(
  value: T,
  root: string,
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
      throw resultSnapshotError(root, "numbers must be finite");
    }
    return value;
  }
  if (typeof value !== "object") {
    throw resultSnapshotError(root, `${typeof value} values are unsupported`);
  }
  if (active.has(value)) {
    throw resultSnapshotError(root, "circular references are unsupported");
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
        throw resultSnapshotError(root, "property descriptors are unavailable");
      }
      if (
        lengthDescriptor === undefined ||
        !hasOwn(lengthDescriptor, "value") ||
        !Number.isSafeInteger(lengthDescriptor.value) ||
        lengthDescriptor.value < 0
      ) {
        throw resultSnapshotError(root, "array length is invalid");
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
        throw resultSnapshotError(root, "arrays must be dense data arrays");
      }

      const snapshot = new Array<unknown>(length);
      for (let index = 0; index < length; index += 1) {
        let descriptor: PropertyDescriptor | undefined;
        try {
          descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        } catch {
          throw resultSnapshotError(root, "property descriptors are unavailable");
        }
        if (
          descriptor === undefined ||
          !hasOwn(descriptor, "value") ||
          !descriptor.enumerable
        ) {
          throw resultSnapshotError(root, "accessor array items are unsupported");
        }
        Object.defineProperty(snapshot, String(index), {
          value: snapshotResultValue(descriptor.value, root, active),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      return Object.freeze(snapshot) as T;
    }

    let prototype: object | null;
    let keys: PropertyKey[];
    try {
      prototype = Object.getPrototypeOf(value);
      keys = Reflect.ownKeys(value);
    } catch {
      throw resultSnapshotError(root, "object metadata is unavailable");
    }
    if (prototype !== Object.prototype) {
      throw resultSnapshotError(root, "only plain objects are supported");
    }

    const snapshot: Record<string, unknown> = {};
    for (const key of keys) {
      if (typeof key !== "string") {
        throw resultSnapshotError(root, "symbol keys are unsupported");
      }
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        throw resultSnapshotError(root, "property descriptors are unavailable");
      }
      if (
        descriptor === undefined ||
        !hasOwn(descriptor, "value") ||
        !descriptor.enumerable
      ) {
        throw resultSnapshotError(root, "accessor properties are unsupported");
      }
      Object.defineProperty(snapshot, key, {
        value: snapshotResultValue(descriptor.value, root, active),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return Object.freeze(snapshot) as T;
  } finally {
    active.delete(value);
  }
}

function snapshotWarnings(warnings: string[]): string[] {
  const snapshot = snapshotResultValue(warnings, "warnings");
  if (snapshot.some((warning) => typeof warning !== "string")) {
    throw resultSnapshotError("warnings", "warning codes must be strings");
  }
  return snapshot;
}

export async function adapterSuccess<T>(
  data: T,
  meta: AdapterMeta,
  warnings: string[] = [],
): Promise<AdapterResult<T>> {
  const dataSnapshot = snapshotResultValue(data, "data");
  const metaSnapshot = snapshotResultValue(meta, "meta");
  const warningSnapshot = snapshotWarnings(warnings);
  const responseHash = await sha256({
    data: dataSnapshot,
    meta: metaSnapshot,
    warnings: warningSnapshot,
  });

  return Object.freeze({
    ok: true,
    data: dataSnapshot,
    meta: metaSnapshot,
    responseHash,
    warnings: warningSnapshot,
  });
}

export function adapterFailure<T>(
  meta: AdapterMeta,
  failure: AdapterFailure,
  warnings: string[] = [],
): AdapterResult<T> {
  const errorSnapshot = snapshotResultValue(failure, "error");
  const metaSnapshot = snapshotResultValue(meta, "meta");
  const warningSnapshot = snapshotWarnings(warnings);

  return Object.freeze({
    ok: false,
    error: errorSnapshot,
    meta: metaSnapshot,
    warnings: warningSnapshot,
  });
}
