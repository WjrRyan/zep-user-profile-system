import { canonicalize } from "../domain/canonical";
import {
  EvidenceError,
  validateClaimCandidate,
  validateEvidenceAnchor,
  validateHypothesisCandidate,
  validateSourcePolicy,
} from "../domain/evidence";
import type {
  AdapterFailure,
  AdapterMeta,
  AdapterResult,
  ClaimScope,
  EvidenceAnchor,
  JsonValue,
  SourceRef,
} from "../domain/types";
import {
  adapterFailure,
  adapterSuccess,
  type ClaimCandidate,
  type DreamingAdapter,
  type ExtractRequest,
  type FetchLike,
  type HypothesisCandidate,
  type HypothesisRequest,
  type NarrativeRequest,
  validateNarrativeOutput,
  validateNarrativeRequest,
} from "./DreamingAdapter";

const DEFAULT_MAX_REQUEST_BYTES = 64 * 1024;
const DEFAULT_MAX_RESPONSE_BYTES = 256 * 1024;

const metadata: AdapterMeta = {
  id: "sidecar-v1",
  version: "local",
  provider: "local-sidecar",
  model: "sidecar",
  deterministic: false,
  network: true,
  synthetic: false,
};

export interface SidecarAdapterOptions {
  endpoint: string;
  fetch: FetchLike;
  timeoutMs: number;
  sessionToken: string;
  maxRequestBytes?: number;
  maxResponseBytes?: number;
}

export type SidecarConfigurationErrorCode =
  | "sidecar_endpoint_forbidden"
  | "sidecar_fetch_required"
  | "sidecar_timeout_invalid"
  | "sidecar_session_invalid"
  | "sidecar_size_limit_invalid";

export class SidecarConfigurationError extends Error {
  readonly code: SidecarConfigurationErrorCode;

  constructor(code: SidecarConfigurationErrorCode) {
    const messages: Record<SidecarConfigurationErrorCode, string> = {
      sidecar_endpoint_forbidden: "sidecar endpoint must use literal loopback HTTP",
      sidecar_fetch_required: "sidecar fetch dependency is required",
      sidecar_timeout_invalid: "sidecar timeout is invalid",
      sidecar_session_invalid: "sidecar local session is invalid",
      sidecar_size_limit_invalid: "sidecar size limit is invalid",
    };
    super(messages[code]);
    this.name = "SidecarConfigurationError";
    this.code = code;
  }
}

type SidecarOperation = "extractClaims" | "generateHypotheses" | "narrate";

type WireSuccess = {
  ok: true;
  data: unknown;
  warnings: string[];
};

type WireFailure = {
  ok: false;
  failure: AdapterFailure;
};

type WireResult = WireSuccess | WireFailure;

class SidecarTransportError extends Error {
  readonly code:
    | "sidecar_timeout"
    | "sidecar_network_error"
    | "sidecar_response_too_large";

  constructor(code: SidecarTransportError["code"]) {
    super(code);
    this.name = "SidecarTransportError";
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readOwnData(
  value: object,
  key: string,
  path: string,
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (
    descriptor === undefined ||
    !Object.prototype.hasOwnProperty.call(descriptor, "value")
  ) {
    throw new EvidenceError("candidate_invalid", path);
  }
  return descriptor.value;
}

function snapshotArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new EvidenceError("candidate_invalid", path);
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
    throw new EvidenceError("candidate_invalid", path);
  }
  return Array.from({ length: value.length }, (_unused, index) =>
    readOwnData(value, String(index), `${path}[${index}]`),
  );
}

function snapshotStringArray(value: unknown, path: string): string[] {
  const snapshot = snapshotArray(value, path);
  if (snapshot.some((item) => typeof item !== "string")) {
    throw new EvidenceError("candidate_invalid", path);
  }
  return snapshot as string[];
}

function readExactRecord(
  value: unknown,
  expectedKeys: readonly string[],
  path: string,
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new EvidenceError("candidate_invalid", path);
  }
  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== expectedKeys.length ||
    keys.some(
      (key) => typeof key !== "string" || !expectedKeys.includes(key),
    )
  ) {
    throw new EvidenceError("candidate_invalid", path);
  }

  return Object.fromEntries(
    expectedKeys.map((key) => [key, readOwnData(value, key, path)]),
  );
}

function safeJsonClone(value: unknown, path = "json"): JsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "object") {
    throw new EvidenceError("candidate_invalid", path);
  }

  if (Array.isArray(value)) {
    const result: JsonValue[] = [];
    for (let index = 0; index < value.length; index += 1) {
      result.push(
        safeJsonClone(
          readOwnData(value, String(index), `${path}[${index}]`),
          `${path}[${index}]`,
        ),
      );
    }
    return result;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new EvidenceError("candidate_invalid", path);
  }

  const result: Record<string, JsonValue> = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") {
      throw new EvidenceError("candidate_invalid", path);
    }
    Object.defineProperty(result, key, {
      value: safeJsonClone(
        readOwnData(value, key, `${path}.${key}`),
        `${path}.${key}`,
      ),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return result;
}

function snapshotSource(source: SourceRef): SourceRef {
  if (!isRecord(source)) {
    throw new EvidenceError("candidate_invalid", "source");
  }
  const requiredKeys = [
    "id",
    "sourceType",
    "locator",
    "capturedAt",
    "content",
    "synthetic",
    "sensitivity",
    "redactionPolicy",
    "consentScope",
    "allowedUses",
  ];
  const optionalKeys = ["asOf", "expiresAt"];
  const allowedKeys = new Set([...requiredKeys, ...optionalKeys]);
  const keys = Reflect.ownKeys(source);
  if (
    keys.some((key) => typeof key !== "string" || !allowedKeys.has(key)) ||
    requiredKeys.some(
      (key) => !Object.prototype.hasOwnProperty.call(source, key),
    )
  ) {
    throw new EvidenceError("candidate_invalid", "source");
  }

  const snapshot = Object.fromEntries(
    requiredKeys.map((key) => [key, readOwnData(source, key, `source.${key}`)]),
  ) as Record<string, unknown>;
  for (const key of optionalKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      snapshot[key] = readOwnData(source, key, `source.${key}`);
    }
  }

  const sourceTypes = new Set(["chat", "feedback", "plan", "inventory", "search", "system"]);
  const sensitivities = new Set(["public", "personal", "sensitive"]);
  const redactionPolicies = new Set([
    "none",
    "mask_personal",
    "aggregate_only",
    "local_only",
  ]);
  const consentScopes = new Set(["local_only", "trip", "account"]);
  const allowedUses = new Set([
    "constraint",
    "personalization",
    "planning",
    "ranking",
    "narration",
  ]);
  if (
    typeof snapshot.id !== "string" ||
    !snapshot.id.startsWith("source_") ||
    typeof snapshot.sourceType !== "string" ||
    !sourceTypes.has(snapshot.sourceType) ||
    typeof snapshot.locator !== "string" ||
    typeof snapshot.capturedAt !== "string" ||
    typeof snapshot.synthetic !== "boolean" ||
    typeof snapshot.sensitivity !== "string" ||
    !sensitivities.has(snapshot.sensitivity) ||
    typeof snapshot.redactionPolicy !== "string" ||
    !redactionPolicies.has(snapshot.redactionPolicy) ||
    typeof snapshot.consentScope !== "string" ||
    !consentScopes.has(snapshot.consentScope)
  ) {
    throw new EvidenceError("candidate_invalid", "source");
  }
  for (const key of optionalKeys) {
    if (key in snapshot && typeof snapshot[key] !== "string") {
      throw new EvidenceError("candidate_invalid", `source.${key}`);
    }
  }
  const sourceAllowedUses = snapshotStringArray(
    snapshot.allowedUses,
    "source.allowedUses",
  );
  if (
    sourceAllowedUses.length === 0 ||
    sourceAllowedUses.some((item) => !allowedUses.has(item))
  ) {
    throw new EvidenceError("candidate_invalid", "source.allowedUses");
  }
  snapshot.allowedUses = sourceAllowedUses;
  snapshot.content = safeJsonClone(snapshot.content, "source.content");
  return snapshot as unknown as SourceRef;
}

function snapshotAnchor(anchor: EvidenceAnchor): EvidenceAnchor {
  if (!isRecord(anchor)) {
    throw new EvidenceError("candidate_invalid", "anchor");
  }
  const hasPointer = Object.prototype.hasOwnProperty.call(anchor, "jsonPointer");
  const hasSpan = Object.prototype.hasOwnProperty.call(anchor, "textSpan");
  if (hasPointer === hasSpan) {
    throw new EvidenceError("candidate_invalid", "anchor");
  }

  const keys = [
    "id",
    "sourceRefId",
    hasPointer ? "jsonPointer" : "textSpan",
    "quoteHash",
    "normalizedValue",
    "predicate",
    "parserVersion",
  ];
  const snapshot = readExactRecord(anchor, keys, "anchor");
  if (hasSpan) {
    const span = readExactRecord(
      snapshot.textSpan,
      ["start", "end"],
      "anchor.textSpan",
    );
    snapshot.textSpan = { start: span.start, end: span.end };
  }
  if (
    typeof snapshot.id !== "string" ||
    !snapshot.id.startsWith("anchor_") ||
    typeof snapshot.sourceRefId !== "string" ||
    !snapshot.sourceRefId.startsWith("source_") ||
    typeof snapshot.quoteHash !== "string" ||
    typeof snapshot.predicate !== "string" ||
    typeof snapshot.parserVersion !== "string" ||
    !(
      typeof snapshot.normalizedValue === "string" ||
      typeof snapshot.normalizedValue === "number" ||
      typeof snapshot.normalizedValue === "boolean"
    ) ||
    (hasPointer && typeof snapshot.jsonPointer !== "string") ||
    (hasSpan &&
      (!Number.isSafeInteger((snapshot.textSpan as Record<string, unknown>).start) ||
        !Number.isSafeInteger((snapshot.textSpan as Record<string, unknown>).end)))
  ) {
    throw new EvidenceError("candidate_invalid", "anchor");
  }
  return snapshot as unknown as EvidenceAnchor;
}

function snapshotPolicy(policy: ExtractRequest["policy"]): ExtractRequest["policy"] {
  const snapshot = readExactRecord(
    policy,
    [
      "requestedUse",
      "allowedConsentScopes",
      "maxSensitivity",
      "allowSynthetic",
      "localOnly",
    ],
    "policy",
  );
  const allowedUses = new Set([
    "constraint",
    "personalization",
    "planning",
    "ranking",
    "narration",
  ]);
  const consentScopes = new Set(["local_only", "trip", "account"]);
  const sensitivities = new Set(["public", "personal", "sensitive"]);
  const policyConsentScopes = snapshotStringArray(
    snapshot.allowedConsentScopes,
    "policy.allowedConsentScopes",
  );
  if (
    typeof snapshot.requestedUse !== "string" ||
    !allowedUses.has(snapshot.requestedUse) ||
    policyConsentScopes.length === 0 ||
    policyConsentScopes.some((item) => !consentScopes.has(item)) ||
    typeof snapshot.maxSensitivity !== "string" ||
    !sensitivities.has(snapshot.maxSensitivity) ||
    typeof snapshot.allowSynthetic !== "boolean" ||
    typeof snapshot.localOnly !== "boolean"
  ) {
    throw new EvidenceError("candidate_invalid", "policy");
  }
  snapshot.allowedConsentScopes = policyConsentScopes;
  return snapshot as unknown as ExtractRequest["policy"];
}

function snapshotExtractRequest(
  request: ExtractRequest,
  includeClaimCandidates = false,
): ExtractRequest {
  const expectedKeys = [
    "runId",
    "fixedClock",
    "seed",
    "locale",
    "schemaVersion",
    "snapshotRefs",
    "sources",
    "evidenceAnchors",
    "policy",
    ...(includeClaimCandidates ? ["claimCandidates"] : []),
  ];
  const raw = readExactRecord(request, expectedKeys, "request");
  const snapshotRefs = snapshotStringArray(raw.snapshotRefs, "request.snapshotRefs");
  const sources = snapshotArray(raw.sources, "request.sources");
  const evidenceAnchors = snapshotArray(
    raw.evidenceAnchors,
    "request.evidenceAnchors",
  );
  if (
    typeof raw.runId !== "string" ||
    !raw.runId.startsWith("run_") ||
    typeof raw.fixedClock !== "string" ||
    typeof raw.seed !== "string" ||
    typeof raw.locale !== "string" ||
    typeof raw.schemaVersion !== "string" ||
    snapshotRefs.length === 0 ||
    snapshotRefs.some((item) => !item.startsWith("fixture_"))
  ) {
    throw new EvidenceError("candidate_invalid", "request");
  }

  return {
    runId: raw.runId as ExtractRequest["runId"],
    fixedClock: raw.fixedClock,
    seed: raw.seed,
    locale: raw.locale,
    schemaVersion: raw.schemaVersion,
    snapshotRefs: snapshotRefs as ExtractRequest["snapshotRefs"],
    sources: sources.map((source) => snapshotSource(source as SourceRef)),
    evidenceAnchors: evidenceAnchors.map((anchor) =>
      snapshotAnchor(anchor as EvidenceAnchor),
    ),
    policy: snapshotPolicy(raw.policy as ExtractRequest["policy"]),
  };
}

function minimizeSource(source: SourceRef): Record<string, unknown> {
  let content: JsonValue;

  switch (source.redactionPolicy) {
    case "mask_personal":
    case "aggregate_only":
      content = { redacted: true };
      break;
    case "local_only":
    case "none":
      content = safeJsonClone(source.content, "source.content");
      break;
  }

  return {
    id: source.id,
    sourceType: source.sourceType,
    content,
  };
}

function minimizeAnchor(
  anchor: EvidenceAnchor,
  sources: readonly SourceRef[],
): Record<string, unknown> {
  const source = sources.find((item) => item.id === anchor.sourceRefId);
  if (source === undefined) {
    throw new EvidenceError("source_missing", "anchor.sourceRefId");
  }

  if (
    source.redactionPolicy === "mask_personal" ||
    source.redactionPolicy === "aggregate_only"
  ) {
    return {
      id: anchor.id,
      sourceRefId: anchor.sourceRefId,
      predicate: anchor.predicate,
      redacted: true,
    };
  }

  const locator = "jsonPointer" in anchor
    ? { jsonPointer: anchor.jsonPointer }
    : { textSpan: { start: anchor.textSpan.start, end: anchor.textSpan.end } };

  return {
    id: anchor.id,
    sourceRefId: anchor.sourceRefId,
    ...locator,
    quoteHash: anchor.quoteHash,
    normalizedValue: anchor.normalizedValue,
    predicate: anchor.predicate,
    parserVersion: anchor.parserVersion,
  };
}

function minimizeExtractRequest(request: ExtractRequest): Record<string, unknown> {
  request.sources.forEach((source) => validateSourcePolicy(source, request.policy));

  return {
    runId: request.runId,
    fixedClock: request.fixedClock,
    seed: request.seed,
    locale: request.locale,
    schemaVersion: request.schemaVersion,
    snapshotRefs: [...request.snapshotRefs],
    requestedUse: request.policy.requestedUse,
    sources: request.sources.map(minimizeSource),
    evidenceAnchors: request.evidenceAnchors.map((anchor) =>
      minimizeAnchor(anchor, request.sources),
    ),
  };
}

function assertClaimsMayLeaveRedactedBoundary(
  candidates: readonly ClaimCandidate[],
  anchors: readonly EvidenceAnchor[],
  sources: readonly SourceRef[],
): void {
  for (const candidate of candidates) {
    for (const reference of candidate.evidenceRefs) {
      const anchor = anchors.find((item) => item.id === reference);
      const source =
        anchor === undefined
          ? undefined
          : sources.find((item) => item.id === anchor.sourceRefId);
      if (
        source === undefined ||
        source.redactionPolicy === "mask_personal" ||
        source.redactionPolicy === "aggregate_only"
      ) {
        throw new EvidenceError("redaction_forbidden", "claim.evidenceRefs");
      }
    }
  }
}

function isJsonValue(value: unknown): value is JsonValue {
  try {
    safeJsonClone(value);
    return true;
  } catch {
    return false;
  }
}

const claimScopes: ReadonlySet<ClaimScope> = new Set([
  "global",
  "traveler",
  "trip",
  "session",
  "family-trip",
]);

const sidecarEligiblePredicates = new Set([
  "traveler.prefers_relaxed_pacing",
]);

function parseClaimCandidate(value: unknown): ClaimCandidate {
  const candidate = readExactRecord(
    value,
    [
      "id",
      "subject",
      "predicate",
      "value",
      "kind",
      "scope",
      "evidenceRefs",
      "premiseIds",
    ],
    "candidate",
  );

  if (
    typeof candidate.id !== "string" ||
    typeof candidate.subject !== "string" ||
    typeof candidate.predicate !== "string" ||
    typeof candidate.kind !== "string" ||
    typeof candidate.scope !== "string" ||
    !claimScopes.has(candidate.scope as ClaimScope) ||
    !isJsonValue(candidate.value)
  ) {
    throw new EvidenceError("candidate_invalid", "candidate");
  }
  const evidenceRefs = snapshotStringArray(
    candidate.evidenceRefs,
    "candidate.evidenceRefs",
  );
  const premiseIds = snapshotStringArray(
    candidate.premiseIds,
    "candidate.premiseIds",
  );

  return {
    id: candidate.id,
    subject: candidate.subject,
    predicate: candidate.predicate,
    value: safeJsonClone(candidate.value, "candidate.value"),
    kind: candidate.kind,
    scope: candidate.scope,
    evidenceRefs,
    premiseIds,
  } as ClaimCandidate;
}

async function parseHypothesisCandidate(
  value: unknown,
  request: HypothesisRequest,
): Promise<HypothesisCandidate> {
  const hypothesis = readExactRecord(
    value,
    ["id", "premiseIds", "question", "expectedImpact", "evidenceRefs"],
    "hypothesis",
  );
  if (
    typeof hypothesis.id !== "string" ||
    typeof hypothesis.question !== "string" ||
    typeof hypothesis.expectedImpact !== "string"
  ) {
    throw new EvidenceError("candidate_invalid", "hypothesis");
  }
  const premiseIds = snapshotStringArray(
    hypothesis.premiseIds,
    "hypothesis.premiseIds",
  );
  const evidenceRefs = snapshotStringArray(
    hypothesis.evidenceRefs,
    "hypothesis.evidenceRefs",
  );

  const projected = {
    id: hypothesis.id,
    premiseIds,
    question: hypothesis.question,
    expectedImpact: hypothesis.expectedImpact,
    evidenceRefs,
  } as HypothesisCandidate;
  return validateHypothesisCandidate(projected, request);
}

function assertUniqueIds(values: Array<{ id: string }>): void {
  const ids = new Set<string>();
  for (const value of values) {
    if (ids.has(value.id)) {
      throw new EvidenceError("candidate_invalid", "candidate.id");
    }
    ids.add(value.id);
  }
}

async function readResponseTextCapped(
  response: Response,
  maximumBytes: number,
  controller: AbortController,
  deadline: number,
  registerReaderCancel: (cancel: () => void) => void,
): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > maximumBytes) {
      controller.abort();
      void response.body?.cancel().catch(() => undefined);
      throw new SidecarTransportError("sidecar_response_too_large");
    }
  }

  if (response.body === null) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maximumBytes) {
      throw new SidecarTransportError("sidecar_response_too_large");
    }
    return text;
  }

  const reader = response.body.getReader();
  const cancelReader = () => {
    controller.abort();
    void reader.cancel().catch(() => undefined);
  };
  registerReaderCancel(cancelReader);
  const decoder = new TextDecoder();
  let byteLength = 0;
  let text = "";

  try {
    while (true) {
      if (globalThis.performance.now() >= deadline) {
        cancelReader();
        throw new SidecarTransportError("sidecar_timeout");
      }
      const result = await reader.read();
      if (globalThis.performance.now() >= deadline) {
        cancelReader();
        throw new SidecarTransportError("sidecar_timeout");
      }
      if (result.done) break;

      byteLength += result.value.byteLength;
      if (byteLength > maximumBytes) {
        controller.abort();
        void reader.cancel().catch(() => undefined);
        throw new SidecarTransportError("sidecar_response_too_large");
      }

      text += decoder.decode(result.value, { stream: true });
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // A hostile stream may already have invalidated its reader.
    }
  }

  return text + decoder.decode();
}

const allowedWarningCodes = new Set([
  "LOCAL_ONLY",
  "MODEL_DEGRADED",
  "TRUNCATED",
]);

function parseWireEnvelope(value: unknown): WireResult {
  if (!isRecord(value)) {
    return {
      ok: false,
      failure: {
        code: "sidecar_schema_error",
        message: "sidecar response schema is invalid",
        retryable: false,
      },
    };
  }

  const keys = Reflect.ownKeys(value);
  const hasWarnings = Object.prototype.hasOwnProperty.call(value, "warnings");
  const expectedKeys = hasWarnings
    ? ["ok", "data", "warnings"]
    : ["ok", "data"];
  if (
    keys.length !== expectedKeys.length ||
    keys.some(
      (key) => typeof key !== "string" || !expectedKeys.includes(key),
    ) ||
    readOwnData(value, "ok", "response") !== true
  ) {
    return {
      ok: false,
      failure: {
        code: "sidecar_schema_error",
        message: "sidecar response schema is invalid",
        retryable: false,
      },
    };
  }

  const warnings = hasWarnings
    ? readOwnData(value, "warnings", "response")
    : [];
  let warningSnapshot: string[];
  try {
    warningSnapshot = snapshotStringArray(warnings, "response.warnings");
  } catch {
    return {
      ok: false,
      failure: {
        code: "sidecar_schema_error",
        message: "sidecar response schema is invalid",
        retryable: false,
      },
    };
  }
  if (
    warningSnapshot.length > 8 ||
    new Set(warningSnapshot).size !== warningSnapshot.length ||
    warningSnapshot.some(
      (warning) => warning.length > 32 || !allowedWarningCodes.has(warning),
    )
  ) {
    return {
      ok: false,
      failure: {
        code: "sidecar_schema_error",
        message: "sidecar response schema is invalid",
        retryable: false,
      },
    };
  }

  return {
    ok: true,
    data: readOwnData(value, "data", "response"),
    warnings: warningSnapshot,
  };
}

function containsString(value: unknown, sought: string): boolean {
  const stack: unknown[] = [value];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current === "string" && current.includes(sought)) return true;
    if (
      current === null ||
      typeof current !== "object" ||
      seen.has(current)
    ) {
      continue;
    }
    seen.add(current);
    for (const key of Reflect.ownKeys(current)) {
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (descriptor !== undefined && "value" in descriptor) {
        stack.push(descriptor.value);
      }
    }
  }
  return false;
}

function validateEndpoint(endpoint: string): string {
  if (
    !/^http:\/\/127\.0\.0\.1(?::[0-9]{1,5})?(?:\/[^?#]*)?$/u.test(endpoint)
  ) {
    throw new SidecarConfigurationError("sidecar_endpoint_forbidden");
  }

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new SidecarConfigurationError("sidecar_endpoint_forbidden");
  }

  const port = url.port === "" ? 80 : Number(url.port);
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    url.username !== "" ||
    url.password !== "" ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65_535
  ) {
    throw new SidecarConfigurationError("sidecar_endpoint_forbidden");
  }

  return url.href;
}

function requestTooLargeFailure(): WireFailure {
  return {
    ok: false,
    failure: {
      code: "sidecar_request_too_large",
      message: "sidecar request exceeds byte limit",
      retryable: false,
    },
  };
}

export class SidecarAdapter implements DreamingAdapter {
  readonly #endpointHref: string;
  readonly #fetch: FetchLike;
  readonly #timeoutMs: number;
  readonly #sessionToken: string;
  readonly #maxRequestBytes: number;
  readonly #maxResponseBytes: number;

  constructor(options: SidecarAdapterOptions) {
    this.#endpointHref = validateEndpoint(options.endpoint);

    if (typeof options.fetch !== "function") {
      throw new SidecarConfigurationError("sidecar_fetch_required");
    }
    if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
      throw new SidecarConfigurationError("sidecar_timeout_invalid");
    }
    if (
      typeof options.sessionToken !== "string" ||
      options.sessionToken.length === 0 ||
      options.sessionToken.length > 512 ||
      /[\r\n]/u.test(options.sessionToken)
    ) {
      throw new SidecarConfigurationError("sidecar_session_invalid");
    }

    const maxRequestBytes =
      options.maxRequestBytes ?? DEFAULT_MAX_REQUEST_BYTES;
    const maxResponseBytes =
      options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
    if (
      !Number.isSafeInteger(maxRequestBytes) ||
      maxRequestBytes <= 0 ||
      !Number.isSafeInteger(maxResponseBytes) ||
      maxResponseBytes <= 0
    ) {
      throw new SidecarConfigurationError("sidecar_size_limit_invalid");
    }

    this.#fetch = options.fetch;
    this.#timeoutMs = options.timeoutMs;
    this.#sessionToken = options.sessionToken;
    this.#maxRequestBytes = maxRequestBytes;
    this.#maxResponseBytes = maxResponseBytes;
  }

  describe(): AdapterMeta {
    return { ...metadata };
  }

  async #request(operation: SidecarOperation, request: unknown): Promise<WireResult> {
    let body: string;
    try {
      body = canonicalize({ operation, request });
    } catch {
      return {
        ok: false,
        failure: {
          code: "sidecar_schema_error",
          message: "sidecar request schema is invalid",
          retryable: false,
        },
      };
    }

    if (new TextEncoder().encode(body).byteLength > this.#maxRequestBytes) {
      return requestTooLargeFailure();
    }

    const controller = new AbortController();
    let timedOut = false;
    let timeoutHandle: number | undefined;
    let cancelResponseReader: (() => void) | undefined;
    const deadline = globalThis.performance.now() + this.#timeoutMs;

    const timeout = new Promise<never>((_resolve, reject) => {
      timeoutHandle = globalThis.setTimeout(() => {
        timedOut = true;
        controller.abort();
        cancelResponseReader?.();
        reject(new SidecarTransportError("sidecar_timeout"));
      }, this.#timeoutMs);
    });

    let fetchPromise: Promise<Response> | undefined;
    let response: Response;
    try {
      fetchPromise = this.#fetch(new URL(this.#endpointHref), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-local-session": this.#sessionToken,
        },
        body,
        signal: controller.signal,
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      });
      response = await Promise.race([
        fetchPromise,
        timeout,
      ]);
    } catch (error) {
      if (timeoutHandle !== undefined) globalThis.clearTimeout(timeoutHandle);

      const isTimeout =
        timedOut ||
        (error instanceof SidecarTransportError &&
          error.code === "sidecar_timeout");
      if (isTimeout && fetchPromise !== undefined) {
        void fetchPromise.then(
          (lateResponse) => {
            try {
              void lateResponse.body?.cancel().catch(() => undefined);
            } catch {
              // Late cleanup must never delay or replace the public timeout.
            }
          },
          () => undefined,
        );
      }
      return {
        ok: false,
        failure: {
          code: isTimeout ? "sidecar_timeout" : "sidecar_network_error",
          message: isTimeout
            ? "local sidecar timed out"
            : "local sidecar request failed",
          retryable: true,
        },
      };
    }

    if (!response.ok) {
      if (timeoutHandle !== undefined) globalThis.clearTimeout(timeoutHandle);
      controller.abort();
      void response.body?.cancel().catch(() => undefined);
      return {
        ok: false,
        failure: {
          code: "sidecar_http_error",
          message: `local sidecar returned HTTP ${response.status}`,
          retryable: response.status === 429 || response.status >= 500,
        },
      };
    }

    let responseText: string;
    try {
      responseText = await Promise.race([
        readResponseTextCapped(
          response,
          this.#maxResponseBytes,
          controller,
          deadline,
          (cancel) => {
            cancelResponseReader = cancel;
          },
        ),
        timeout,
      ]);
    } catch (error) {
      if (timeoutHandle !== undefined) globalThis.clearTimeout(timeoutHandle);
      controller.abort();
      cancelResponseReader?.();
      if (response.body !== null && !response.body.locked) {
        void response.body.cancel().catch(() => undefined);
      }
      const isTimeout =
        timedOut ||
        (error instanceof SidecarTransportError &&
          error.code === "sidecar_timeout");
      const oversize =
        error instanceof SidecarTransportError &&
        error.code === "sidecar_response_too_large";
      return {
        ok: false,
        failure: {
          code: isTimeout
            ? "sidecar_timeout"
            : oversize
            ? "sidecar_response_too_large"
            : "sidecar_network_error",
          message: isTimeout
            ? "local sidecar timed out"
            : oversize
            ? "sidecar response exceeds byte limit"
            : "sidecar response could not be read",
          retryable: isTimeout || !oversize,
        },
      };
    }
    if (timeoutHandle !== undefined) globalThis.clearTimeout(timeoutHandle);

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText) as unknown;
    } catch {
      return {
        ok: false,
        failure: {
          code: "sidecar_invalid_json",
          message: "sidecar response is not valid JSON",
          retryable: false,
        },
      };
    }

    try {
      if (containsString(parsed, this.#sessionToken)) {
        return {
          ok: false,
          failure: {
            code: "sidecar_schema_error",
            message: "sidecar response schema is invalid",
            retryable: false,
          },
        };
      }

      return parseWireEnvelope(parsed);
    } catch {
      return {
        ok: false,
        failure: {
          code: "sidecar_schema_error",
          message: "sidecar response schema is invalid",
          retryable: false,
        },
      };
    }
  }

  async extractClaims(
    request: ExtractRequest,
  ): Promise<AdapterResult<ClaimCandidate[]>> {
    let minimized: Record<string, unknown>;
    let snapshot: ExtractRequest;
    try {
      snapshot = snapshotExtractRequest(request);
      await Promise.all(
        snapshot.evidenceAnchors.map((anchor) =>
          validateEvidenceAnchor(anchor, snapshot.sources, snapshot.policy),
        ),
      );
      minimized = minimizeExtractRequest(snapshot);
    } catch {
      return adapterFailure(metadata, {
        code: "sidecar_policy_error",
        message: "source policy forbids sidecar extraction",
        retryable: false,
      });
    }

    const wire = await this.#request("extractClaims", minimized);
    if (!wire.ok) return adapterFailure(metadata, wire.failure);

    try {
      if (!Array.isArray(wire.data) || wire.data.length === 0) {
        return adapterFailure(metadata, {
          code: "sidecar_empty_output",
          message: "sidecar returned no claim candidates",
          retryable: false,
        });
      }

      const candidates = wire.data.map(parseClaimCandidate);
      assertUniqueIds(candidates);

      if (
        candidates.some(
          (candidate) => !sidecarEligiblePredicates.has(candidate.predicate),
        )
      ) {
        return adapterFailure(metadata, {
          code: "hard_fact_forbidden",
          message: "sidecar cannot emit deterministic-only hard facts",
          retryable: false,
        });
      }

      const validatedCandidates = await Promise.all(
        candidates.map((candidate) =>
          validateClaimCandidate(
            candidate,
            snapshot.evidenceAnchors,
            snapshot.sources,
            snapshot.policy,
          ),
        ),
      );

      return adapterSuccess(validatedCandidates, metadata, wire.warnings);
    } catch {
      return adapterFailure(metadata, {
        code: "sidecar_schema_error",
        message: "sidecar claim candidates failed schema or grounding",
        retryable: false,
      });
    }
  }

  async generateHypotheses(
    request: HypothesisRequest,
  ): Promise<AdapterResult<HypothesisCandidate[]>> {
    let minimized: Record<string, unknown>;
    let snapshot: HypothesisRequest;
    try {
      const extractSnapshot = snapshotExtractRequest(request, true);
      const rawCandidates = readOwnData(
        request,
        "claimCandidates",
        "request.claimCandidates",
      );
      const claimCandidates = snapshotArray(
        rawCandidates,
        "request.claimCandidates",
      ).map(parseClaimCandidate);
      await Promise.all(
        extractSnapshot.evidenceAnchors.map((anchor) =>
          validateEvidenceAnchor(
            anchor,
            extractSnapshot.sources,
            extractSnapshot.policy,
          ),
        ),
      );
      const validatedClaims = await Promise.all(
        claimCandidates.map((candidate) =>
          validateClaimCandidate(
            candidate,
            extractSnapshot.evidenceAnchors,
            extractSnapshot.sources,
            extractSnapshot.policy,
          ),
        ),
      );
      assertClaimsMayLeaveRedactedBoundary(
        validatedClaims,
        extractSnapshot.evidenceAnchors,
        extractSnapshot.sources,
      );
      snapshot = { ...extractSnapshot, claimCandidates: validatedClaims };
      minimized = {
        ...minimizeExtractRequest(snapshot),
        claimCandidates: validatedClaims,
      };
    } catch {
      return adapterFailure(metadata, {
        code: "sidecar_policy_error",
        message: "source policy forbids sidecar hypothesis generation",
        retryable: false,
      });
    }

    const wire = await this.#request("generateHypotheses", minimized);
    if (!wire.ok) return adapterFailure(metadata, wire.failure);

    try {
      if (!Array.isArray(wire.data) || wire.data.length === 0) {
        return adapterFailure(metadata, {
          code: "sidecar_empty_output",
          message: "sidecar returned no hypothesis candidates",
          retryable: false,
        });
      }

      const candidates = await Promise.all(
        wire.data.map((item) => parseHypothesisCandidate(item, snapshot)),
      );
      assertUniqueIds(candidates);
      return adapterSuccess(candidates, metadata, wire.warnings);
    } catch {
      return adapterFailure(metadata, {
        code: "sidecar_schema_error",
        message: "sidecar hypotheses failed schema or grounding",
        retryable: false,
      });
    }
  }

  async narrate(request: NarrativeRequest): Promise<AdapterResult<string>> {
    let minimized: NarrativeRequest;
    try {
      const validated = validateNarrativeRequest(request);
      minimized = {
        model: validated.model,
        allowedTokens: [...validated.allowedTokens],
      };
    } catch {
      return adapterFailure(metadata, {
        code: "sidecar_schema_error",
        message: "narrative request schema is invalid",
        retryable: false,
      });
    }

    const wire = await this.#request("narrate", minimized);
    if (!wire.ok) return adapterFailure(metadata, wire.failure);

    if (typeof wire.data !== "string" || wire.data.length === 0) {
      return adapterFailure(metadata, {
        code: "sidecar_schema_error",
        message: "sidecar narration schema is invalid",
        retryable: false,
      });
    }

    try {
      validateNarrativeOutput(wire.data, minimized.allowedTokens);
    } catch {
      return adapterFailure(metadata, {
        code: "sidecar_narrative_forbidden",
        message: "sidecar narration contains unauthorized content",
        retryable: false,
      });
    }

    return adapterSuccess(wire.data, metadata, wire.warnings);
  }
}
