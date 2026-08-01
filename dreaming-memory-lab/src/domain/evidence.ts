import type {
  ClaimCandidate,
  HypothesisCandidate,
  HypothesisRequest,
} from "../adapters/DreamingAdapter";
import { canonicalize } from "./canonical";
import type {
  AllowedUse,
  ConsentScope,
  EvidenceAnchor,
  JsonValue,
  Sensitivity,
  SourceRef,
  SourceType,
} from "./types";

export interface EvidencePolicy {
  requestedUse: AllowedUse;
  allowedConsentScopes: ConsentScope[];
  maxSensitivity: Sensitivity;
  allowSynthetic: boolean;
  localOnly: boolean;
}

export type EvidenceErrorCode =
  | "source_missing"
  | "locator_required"
  | "locator_ambiguous"
  | "json_pointer_invalid"
  | "json_pointer_missing"
  | "json_pointer_accessor"
  | "data_accessor_forbidden"
  | "text_span_invalid"
  | "text_content_required"
  | "anchor_mismatch"
  | "quote_hash_mismatch"
  | "predicate_source_type_forbidden"
  | "consent_scope_forbidden"
  | "use_forbidden"
  | "sensitivity_forbidden"
  | "synthetic_forbidden"
  | "redaction_forbidden"
  | "claim_kind_invalid"
  | "factual_id_invalid"
  | "premise_ref_missing"
  | "evidence_refs_required"
  | "evidence_ref_missing"
  | "candidate_evidence_mismatch"
  | "candidate_invalid";

const safeMessages: Record<EvidenceErrorCode, string> = {
  source_missing: "source missing",
  locator_required: "evidence locator required",
  locator_ambiguous: "evidence locator is ambiguous",
  json_pointer_invalid: "JSON Pointer is invalid",
  json_pointer_missing: "JSON Pointer target missing",
  json_pointer_accessor: "JSON Pointer accessor forbidden",
  data_accessor_forbidden: "input accessor forbidden",
  text_span_invalid: "text span is invalid",
  text_content_required: "text span requires string content",
  anchor_mismatch: "anchor mismatch",
  quote_hash_mismatch: "quote hash mismatch",
  predicate_source_type_forbidden: "predicate is not allowed for source type",
  consent_scope_forbidden: "consent scope forbidden",
  use_forbidden: "requested use forbidden",
  sensitivity_forbidden: "source sensitivity forbidden",
  synthetic_forbidden: "synthetic source forbidden",
  redaction_forbidden: "redaction policy forbids raw evidence use",
  claim_kind_invalid: "claim kind invalid",
  factual_id_invalid: "factual ID invalid",
  premise_ref_missing: "factual premise missing",
  evidence_refs_required: "evidence references required",
  evidence_ref_missing: "evidence reference missing",
  candidate_evidence_mismatch: "candidate evidence mismatch",
  candidate_invalid: "claim candidate invalid",
};

export class EvidenceError extends Error {
  readonly code: EvidenceErrorCode;
  readonly path: string;

  constructor(code: EvidenceErrorCode, path: string) {
    super(`${safeMessages[code]} at ${path}`);
    this.name = "EvidenceError";
    this.code = code;
    this.path = path;
  }
}

export interface ValidatedEvidenceAnchor {
  anchor: EvidenceAnchor;
  source: SourceRef;
  raw: JsonValue;
}

const hasOwn = (value: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

function readEvidenceData(
  value: unknown,
  key: string,
  path: string,
  accessorCode: EvidenceErrorCode = "data_accessor_forbidden",
): unknown {
  if (value === null || typeof value !== "object") {
    throw new EvidenceError(accessorCode, path);
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (descriptor === undefined || !hasOwn(descriptor, "value")) {
    throw new EvidenceError(accessorCode, path);
  }
  return descriptor.value;
}

function snapshotEvidenceArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new EvidenceError("data_accessor_forbidden", path);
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
    throw new EvidenceError("data_accessor_forbidden", path);
  }
  const snapshot: unknown[] = [];
  for (let index = 0; index < value.length; index += 1) {
    snapshot.push(
      readEvidenceData(value, String(index), `${path}[${index}]`),
    );
  }
  return snapshot;
}

function snapshotEvidenceStringArray(value: unknown, path: string): string[] {
  const snapshot = snapshotEvidenceArray(value, path);
  if (snapshot.some((item) => typeof item !== "string")) {
    throw new EvidenceError("candidate_invalid", path);
  }
  return snapshot as string[];
}

const sensitivityRank: Record<Sensitivity, number> = {
  public: 0,
  personal: 1,
  sensitive: 2,
};

const predicatesBySourceType: Record<SourceType, ReadonlySet<string>> = {
  feedback: new Set(["traveler.prefers_relaxed_pacing"]),
  chat: new Set([
    "trip.adult_count",
    "trip.max_total_cny",
    "trip.party_size",
    "traveler.child_age",
    "traveler.joins_trip",
    "traveler.knee_discomfort",
    "traveler.max_daily_walking_km",
    "traveler.allow_unavoidable_stairs",
  ]),
  plan: new Set([
    "plan.total_cny",
    "plan.room_capacity",
    "plan.day_walking_km",
    "plan.day_unavoidable_stairs",
    "plan.origin",
    "plan.destination",
    "plan.duration_days",
  ]),
  inventory: new Set([
    "inventory.room_capacity",
    "inventory.closed_weekday",
    "inventory.open_at_scheduled_time",
    "inventory.ticket_total_cny",
    "inventory.display_name",
    "inventory.available",
  ]),
  search: new Set([
    "inventory.room_capacity",
    "inventory.closed_weekday",
    "inventory.open_at_scheduled_time",
    "inventory.ticket_total_cny",
    "inventory.display_name",
    "inventory.available",
  ]),
  system: new Set(["trip.attractions_must_be_open"]),
};

const predicateBySourceField: Record<
  SourceType,
  Readonly<Record<string, string>>
> = {
  feedback: {
    feedback: "traveler.prefers_relaxed_pacing",
  },
  chat: {
    adults: "trip.adult_count",
    childAge: "traveler.child_age",
    maxTotalCny: "trip.max_total_cny",
    joined: "traveler.joins_trip",
    resultingPartySize: "trip.party_size",
    kneeDiscomfort: "traveler.knee_discomfort",
    maxDailyWalkingKm: "traveler.max_daily_walking_km",
    allowUnavoidableStairs: "traveler.allow_unavoidable_stairs",
  },
  plan: {
    totalCny: "plan.total_cny",
    roomCapacity: "plan.room_capacity",
    day2WalkingKm: "plan.day_walking_km",
    walkingKm: "plan.day_walking_km",
    day2UnavoidableStairs: "plan.day_unavoidable_stairs",
    unavoidableStairs: "plan.day_unavoidable_stairs",
    origin: "plan.origin",
    destination: "plan.destination",
    durationDays: "plan.duration_days",
  },
  inventory: {
    roomCapacity: "inventory.room_capacity",
    closedWeekdays: "inventory.closed_weekday",
    openAtScheduledTime: "inventory.open_at_scheduled_time",
    ticketTotalCny: "inventory.ticket_total_cny",
    displayName: "inventory.display_name",
    available: "inventory.available",
  },
  search: {
    roomCapacity: "inventory.room_capacity",
    closedWeekdays: "inventory.closed_weekday",
    openAtScheduledTime: "inventory.open_at_scheduled_time",
    ticketTotalCny: "inventory.ticket_total_cny",
    displayName: "inventory.display_name",
    available: "inventory.available",
  },
  system: {
    attractionsMustBeOpen: "trip.attractions_must_be_open",
  },
};

function isSourceType(value: unknown): value is SourceType {
  return typeof value === "string" && hasOwn(predicatesBySourceType, value);
}

function assertPredicateAllowed(
  predicate: unknown,
  sourceType: unknown,
  semanticField: string | undefined,
): void {
  if (!isSourceType(sourceType)) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "source.sourceType",
    );
  }

  if (typeof predicate !== "string" || !predicatesBySourceType[sourceType].has(predicate)) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  }

  if (
    semanticField === undefined &&
    predicatesBySourceType[sourceType].size !== 1
  ) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  }

  if (
    semanticField !== undefined &&
    predicateBySourceField[sourceType][semanticField] !== predicate
  ) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  }
}

export function validateSourcePolicy(
  source: SourceRef,
  policy: EvidencePolicy,
): void {
  if (!policy.allowedConsentScopes.includes(source.consentScope)) {
    throw new EvidenceError("consent_scope_forbidden", "source.consentScope");
  }

  if (source.consentScope === "local_only" && !policy.localOnly) {
    throw new EvidenceError("consent_scope_forbidden", "source.consentScope");
  }

  if (!source.allowedUses.includes(policy.requestedUse)) {
    throw new EvidenceError("use_forbidden", "source.allowedUses");
  }

  const sourceRank = sensitivityRank[source.sensitivity];
  const maximumRank = sensitivityRank[policy.maxSensitivity];

  if (sourceRank === undefined || maximumRank === undefined || sourceRank > maximumRank) {
    throw new EvidenceError("sensitivity_forbidden", "source.sensitivity");
  }

  if (source.synthetic && !policy.allowSynthetic) {
    throw new EvidenceError("synthetic_forbidden", "source.synthetic");
  }

  if (source.redactionPolicy !== "none" && !policy.localOnly) {
    throw new EvidenceError("redaction_forbidden", "source.redactionPolicy");
  }
}

function decodePointerToken(token: string): string {
  if (/~(?:[^01]|$)/u.test(token)) {
    throw new EvidenceError("json_pointer_invalid", "anchor.jsonPointer");
  }

  return token.replaceAll("~1", "/").replaceAll("~0", "~");
}

interface ResolvedPointer {
  raw: JsonValue;
  semanticField: string | undefined;
}

function resolvePointer(content: JsonValue, pointer: unknown): ResolvedPointer {
  if (typeof pointer !== "string" || (pointer !== "" && !pointer.startsWith("/"))) {
    throw new EvidenceError("json_pointer_invalid", "anchor.jsonPointer");
  }

  if (pointer === "") return { raw: content, semanticField: undefined };

  let current: unknown = content;
  const encodedTokens = pointer.slice(1).split("/");
  const decodedTokens: string[] = [];

  for (const encodedToken of encodedTokens) {
    const token = decodePointerToken(encodedToken);
    decodedTokens.push(token);
    const itemPath = `source.content/${encodedToken}`;

    if (current === null || typeof current !== "object") {
      throw new EvidenceError("json_pointer_missing", itemPath);
    }

    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9][0-9]*)$/u.test(token)) {
        throw new EvidenceError("json_pointer_invalid", "anchor.jsonPointer");
      }

      const index = Number(token);
      if (!Number.isSafeInteger(index) || index >= current.length) {
        throw new EvidenceError("json_pointer_missing", itemPath);
      }
    }

    const descriptor = Object.getOwnPropertyDescriptor(current, token);

    if (descriptor === undefined) {
      throw new EvidenceError("json_pointer_missing", itemPath);
    }

    if (!hasOwn(descriptor, "value")) {
      throw new EvidenceError("json_pointer_accessor", itemPath);
    }

    current = descriptor.value;
  }

  const lastToken = decodedTokens.at(-1);
  const semanticField =
    lastToken !== undefined && /^(?:0|[1-9][0-9]*)$/u.test(lastToken)
      ? decodedTokens.at(-2)
      : lastToken;

  return { raw: current as JsonValue, semanticField };
}

function resolveTextSpan(content: JsonValue, span: unknown): string {
  if (typeof content !== "string") {
    throw new EvidenceError("text_content_required", "source.content");
  }

  if (span === null || typeof span !== "object") {
    throw new EvidenceError("text_span_invalid", "anchor.textSpan");
  }

  const startDescriptor = Object.getOwnPropertyDescriptor(span, "start");
  const endDescriptor = Object.getOwnPropertyDescriptor(span, "end");

  if (
    startDescriptor === undefined ||
    endDescriptor === undefined ||
    !hasOwn(startDescriptor, "value") ||
    !hasOwn(endDescriptor, "value")
  ) {
    throw new EvidenceError("text_span_invalid", "anchor.textSpan");
  }

  const start = startDescriptor.value;
  const end = endDescriptor.value;

  // Source spans are UTF-16 code-unit offsets with an exclusive end.
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end > content.length
  ) {
    throw new EvidenceError("text_span_invalid", "anchor.textSpan");
  }

  return content.slice(start, end);
}

interface ResolvedAnchorValue {
  raw: JsonValue;
  semanticField: string | undefined;
}

function resolveAnchorValue(
  source: SourceRef,
  anchor: EvidenceAnchor,
): ResolvedAnchorValue {
  const locator = anchor as unknown as Record<PropertyKey, unknown>;
  const hasJsonPointer = hasOwn(locator, "jsonPointer");
  const hasTextSpan = hasOwn(locator, "textSpan");

  if (!hasJsonPointer && !hasTextSpan) {
    throw new EvidenceError("locator_required", "anchor");
  }

  if (hasJsonPointer && hasTextSpan) {
    throw new EvidenceError("locator_ambiguous", "anchor");
  }

  const locatorKey = hasJsonPointer ? "jsonPointer" : "textSpan";
  const locatorDescriptor = Object.getOwnPropertyDescriptor(locator, locatorKey);
  if (
    locatorDescriptor === undefined ||
    !hasOwn(locatorDescriptor, "value")
  ) {
    throw new EvidenceError(
      hasJsonPointer ? "json_pointer_accessor" : "text_span_invalid",
      `anchor.${locatorKey}`,
    );
  }

  const contentDescriptor = Object.getOwnPropertyDescriptor(source, "content");
  if (
    contentDescriptor === undefined ||
    !hasOwn(contentDescriptor, "value")
  ) {
    throw new EvidenceError("json_pointer_accessor", "source.content");
  }

  const content = contentDescriptor.value as JsonValue;
  if (hasJsonPointer) {
    return resolvePointer(content, locatorDescriptor.value);
  }

  return {
    raw: resolveTextSpan(content, locatorDescriptor.value),
    semanticField: undefined,
  };
}

function equalCanonical(left: unknown, right: unknown): boolean {
  try {
    return canonicalize(left) === canonicalize(right);
  } catch {
    return false;
  }
}

function assertNormalizedValue(raw: JsonValue, normalizedValue: unknown): void {
  if (
    raw === null ||
    typeof raw === "object" ||
    !equalCanonical(raw, normalizedValue)
  ) {
    throw new EvidenceError("anchor_mismatch", "anchor.normalizedValue");
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

async function rawScalarQuoteHash(raw: JsonValue): Promise<string> {
  // Fixture quote hashes sign unquoted source text; other JSON scalars use their
  // canonical representation (for example 2, true, or false).
  const signedText = typeof raw === "string" ? raw : canonicalize(raw);
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(signedText),
  );

  return bytesToHex(new Uint8Array(digest));
}

function hashesEqual(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/u.test(left) || !/^[a-f0-9]{64}$/u.test(right)) {
    return false;
  }

  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }

  return difference === 0;
}

export async function validateEvidenceAnchor(
  anchor: EvidenceAnchor,
  sources: readonly SourceRef[],
  policy: EvidencePolicy,
): Promise<ValidatedEvidenceAnchor> {
  readEvidenceData(anchor, "id", "anchor.id");
  readEvidenceData(anchor, "parserVersion", "anchor.parserVersion");
  const sourceRefId = readEvidenceData(
    anchor,
    "sourceRefId",
    "anchor.sourceRefId",
  );
  const normalizedValue = readEvidenceData(
    anchor,
    "normalizedValue",
    "anchor.normalizedValue",
  );
  const quoteHash = readEvidenceData(anchor, "quoteHash", "anchor.quoteHash");
  const predicate = readEvidenceData(anchor, "predicate", "anchor.predicate");

  let source: SourceRef | undefined;
  let sourceId: unknown;
  for (const item of snapshotEvidenceArray(sources, "sources")) {
    sourceId = readEvidenceData(item, "id", "source.id");
    if (sourceId === sourceRefId) {
      source = item as SourceRef;
      break;
    }
  }

  if (source === undefined) {
    throw new EvidenceError("source_missing", "anchor.sourceRefId");
  }

  const { raw, semanticField } = resolveAnchorValue(source, anchor);
  assertNormalizedValue(raw, normalizedValue);

  const calculatedHash = await rawScalarQuoteHash(raw);
  if (typeof quoteHash !== "string" || !hashesEqual(quoteHash, calculatedHash)) {
    throw new EvidenceError("quote_hash_mismatch", "anchor.quoteHash");
  }

  const sourceType = readEvidenceData(source, "sourceType", "source.sourceType");
  assertPredicateAllowed(predicate, sourceType, semanticField);

  const policySource = {
    id: sourceId,
    sourceType,
    locator: "validated://source",
    capturedAt: "",
    content: null,
    synthetic: readEvidenceData(source, "synthetic", "source.synthetic"),
    sensitivity: readEvidenceData(
      source,
      "sensitivity",
      "source.sensitivity",
    ),
    redactionPolicy: readEvidenceData(
      source,
      "redactionPolicy",
      "source.redactionPolicy",
    ),
    consentScope: readEvidenceData(
      source,
      "consentScope",
      "source.consentScope",
    ),
    allowedUses: snapshotEvidenceArray(
      readEvidenceData(source, "allowedUses", "source.allowedUses"),
      "source.allowedUses",
    ),
  } as SourceRef;
  const policySnapshot = {
    requestedUse: readEvidenceData(
      policy,
      "requestedUse",
      "policy.requestedUse",
    ),
    allowedConsentScopes: snapshotEvidenceArray(
      readEvidenceData(
        policy,
        "allowedConsentScopes",
        "policy.allowedConsentScopes",
      ),
      "policy.allowedConsentScopes",
    ),
    maxSensitivity: readEvidenceData(
      policy,
      "maxSensitivity",
      "policy.maxSensitivity",
    ),
    allowSynthetic: readEvidenceData(
      policy,
      "allowSynthetic",
      "policy.allowSynthetic",
    ),
    localOnly: readEvidenceData(policy, "localOnly", "policy.localOnly"),
  } as EvidencePolicy;
  validateSourcePolicy(policySource, policySnapshot);

  return { anchor, source, raw };
}

function isFactualPremiseId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ["claim_", "constraint_", "inventory_", "source_", "plan_version_"].some(
      (prefix) => value.startsWith(prefix) && value.length > prefix.length,
    )
  );
}

function isClaimKind(value: unknown): value is ClaimCandidate["kind"] {
  return value === "declared" || value === "observed" || value === "inferred";
}

const claimScopes = new Set<ClaimCandidate["scope"]>([
  "global",
  "traveler",
  "trip",
  "session",
  "family-trip",
]);

function readExactDataRecord(
  value: unknown,
  expectedKeys: readonly string[],
  path: string,
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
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

  const snapshot: Record<string, unknown> = {};
  for (const key of expectedKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !hasOwn(descriptor, "value")) {
      throw new EvidenceError("candidate_invalid", path);
    }
    snapshot[key] = descriptor.value;
  }

  return snapshot;
}

function isJsonValue(value: unknown): value is JsonValue {
  try {
    canonicalize(value);
    return true;
  } catch {
    return false;
  }
}

function cloneJsonValue(value: unknown): JsonValue {
  return JSON.parse(canonicalize(value)) as JsonValue;
}

interface SourceIdentity {
  source: SourceRef;
  id: string;
  sourceType: SourceType;
  content: unknown;
}

interface AnchorIdentity {
  anchor: EvidenceAnchor;
  id: string;
  sourceRefId: string;
  predicate: string;
  normalizedValue: unknown;
}

function snapshotSourceIdentities(
  sources: readonly SourceRef[],
): SourceIdentity[] {
  return snapshotEvidenceArray(sources, "sources").map((item, index) => {
    const path = `sources[${index}]`;
    const id = readEvidenceData(item, "id", `${path}.id`);
    const sourceType = readEvidenceData(
      item,
      "sourceType",
      `${path}.sourceType`,
    );
    const content = readEvidenceData(item, "content", `${path}.content`);
    if (typeof id !== "string" || !isSourceType(sourceType)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    return { source: item as SourceRef, id, sourceType, content };
  });
}

function snapshotAnchorIdentities(
  anchors: readonly EvidenceAnchor[],
): AnchorIdentity[] {
  return snapshotEvidenceArray(anchors, "anchors").map((item, index) => {
    const path = `anchors[${index}]`;
    const id = readEvidenceData(item, "id", `${path}.id`);
    const sourceRefId = readEvidenceData(
      item,
      "sourceRefId",
      `${path}.sourceRefId`,
    );
    const predicate = readEvidenceData(
      item,
      "predicate",
      `${path}.predicate`,
    );
    const normalizedValue = readEvidenceData(
      item,
      "normalizedValue",
      `${path}.normalizedValue`,
    );
    if (
      typeof id !== "string" ||
      typeof sourceRefId !== "string" ||
      typeof predicate !== "string"
    ) {
      throw new EvidenceError("candidate_invalid", path);
    }
    return {
      anchor: item as EvidenceAnchor,
      id,
      sourceRefId,
      predicate,
      normalizedValue,
    };
  });
}

function readOptionalStructuralId(
  content: unknown,
  key: "entityId" | "planVersionId" | "travelerId",
  path: string,
): string | undefined {
  if (content === null || typeof content !== "object" || Array.isArray(content)) {
    return undefined;
  }
  const descriptor = Object.getOwnPropertyDescriptor(content, key);
  if (descriptor === undefined) return undefined;
  if (!hasOwn(descriptor, "value") || typeof descriptor.value !== "string") {
    throw new EvidenceError("data_accessor_forbidden", `${path}.${key}`);
  }
  return descriptor.value;
}

function premiseExistsInSnapshot(
  premiseId: string,
  sources: readonly SourceIdentity[],
  evidenceSourceIds?: ReadonlySet<string>,
): boolean {
  if (premiseId.startsWith("source_")) {
    return (
      sources.some((source) => source.id === premiseId) &&
      (evidenceSourceIds === undefined || evidenceSourceIds.has(premiseId))
    );
  }

  if (premiseId.startsWith("inventory_")) {
    const matchingSourceId = `source_${premiseId.slice("inventory_".length)}`;
    return sources.some(
      (source) =>
        source.sourceType === "inventory" &&
        source.id === matchingSourceId,
    );
  }

  if (premiseId.startsWith("plan_version_")) {
    return sources.some(
      (source) =>
        source.sourceType === "plan" &&
        readOptionalStructuralId(
          source.content,
          "planVersionId",
          `source(${source.id}).content`,
        ) === premiseId,
    );
  }

  // This request shape carries no frozen constraint or pre-existing claim
  // registry, so those namespaces cannot be authorized by prefix alone.
  return false;
}

function premiseSourceId(
  premiseId: string,
  sources: readonly SourceIdentity[],
): string | undefined {
  if (premiseId.startsWith("source_")) return premiseId;
  if (premiseId.startsWith("inventory_")) {
    return `source_${premiseId.slice("inventory_".length)}`;
  }
  if (premiseId.startsWith("plan_version_")) {
    return sources.find(
      (source) =>
        source.sourceType === "plan" &&
        readOptionalStructuralId(
          source.content,
          "planVersionId",
          `source(${source.id}).content`,
        ) === premiseId,
    )?.id;
  }
  return undefined;
}

function assertCandidateSubject(
  subject: string,
  predicate: string,
  scope: ClaimCandidate["scope"],
  evidenceSources: readonly SourceIdentity[],
): void {
  if (predicate.startsWith("trip.") && (!subject.startsWith("trip_") || scope !== "trip")) {
    throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
  }
  if (predicate.startsWith("plan.") && !subject.startsWith("plan_version_")) {
    throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
  }
  if (predicate.startsWith("traveler.") && !subject.startsWith("traveler_")) {
    throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
  }

  for (const source of evidenceSources) {
    if (predicate.startsWith("traveler.")) {
      const travelerId = readOptionalStructuralId(
        source.content,
        "travelerId",
        `source(${source.id}).content`,
      );
      const expectedSubject =
        travelerId ??
        (source.sourceType === "feedback" &&
        predicate === "traveler.prefers_relaxed_pacing"
          ? "traveler_adult_primary"
          : undefined);
      if (expectedSubject !== undefined && subject !== expectedSubject) {
        throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
      }
    }

    if (predicate.startsWith("inventory.")) {
      const entityId = readOptionalStructuralId(
        source.content,
        "entityId",
        `source(${source.id}).content`,
      );
      if (entityId === undefined || subject !== entityId) {
        throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
      }
    }

    if (predicate.startsWith("plan.")) {
      const planVersionId = readOptionalStructuralId(
        source.content,
        "planVersionId",
        `source(${source.id}).content`,
      );
      if (planVersionId === undefined || subject !== planVersionId) {
        throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
      }
    }
  }
}

export async function validateClaimCandidate(
  candidate: ClaimCandidate,
  anchors: readonly EvidenceAnchor[],
  sources: readonly SourceRef[],
  policy: EvidencePolicy,
): Promise<ClaimCandidate> {
  const runtimeCandidate = readExactDataRecord(
    candidate,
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

  const premiseIds = snapshotEvidenceStringArray(
    runtimeCandidate.premiseIds,
    "candidate.premiseIds",
  );
  const evidenceRefs = snapshotEvidenceStringArray(
    runtimeCandidate.evidenceRefs,
    "candidate.evidenceRefs",
  );
  const sourceSnapshots = snapshotSourceIdentities(sources);
  const anchorSnapshots = snapshotAnchorIdentities(anchors);

  if (!isClaimKind(runtimeCandidate.kind)) {
    throw new EvidenceError("claim_kind_invalid", "candidate.kind");
  }

  if (
    typeof runtimeCandidate.id !== "string" ||
    !runtimeCandidate.id.startsWith("claim_") ||
    runtimeCandidate.id.length === "claim_".length
  ) {
    throw new EvidenceError("factual_id_invalid", "candidate.id");
  }

  if (
    typeof runtimeCandidate.subject !== "string" ||
    runtimeCandidate.subject.length === 0 ||
    typeof runtimeCandidate.predicate !== "string" ||
    runtimeCandidate.predicate.length === 0 ||
    !isJsonValue(runtimeCandidate.value) ||
    typeof runtimeCandidate.scope !== "string" ||
    !claimScopes.has(runtimeCandidate.scope as ClaimCandidate["scope"])
  ) {
    throw new EvidenceError("candidate_invalid", "candidate");
  }
  const value = cloneJsonValue(runtimeCandidate.value);

  if (premiseIds.length === 0) {
    throw new EvidenceError("premise_ref_missing", "candidate.premiseIds");
  }

  if (evidenceRefs.length === 0) {
    throw new EvidenceError("evidence_refs_required", "candidate.evidenceRefs");
  }

  const seenRefs = new Set<string>();
  const evidenceSourceIds = new Set<string>();
  const evidenceSources: SourceIdentity[] = [];

  for (let index = 0; index < evidenceRefs.length; index += 1) {
    const reference = evidenceRefs[index];
    const path = `candidate.evidenceRefs[${index}]`;

    if (typeof reference !== "string") {
      throw new EvidenceError("evidence_ref_missing", path);
    }

    if (seenRefs.has(reference)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenRefs.add(reference);

    const evidenceAnchor = anchorSnapshots.find((item) => item.id === reference);
    if (evidenceAnchor === undefined) {
      throw new EvidenceError("evidence_ref_missing", path);
    }

    await validateEvidenceAnchor(
      evidenceAnchor.anchor,
      sourceSnapshots.map((item) => item.source),
      policy,
    );

    if (
      evidenceAnchor.predicate !== runtimeCandidate.predicate ||
      !equalCanonical(evidenceAnchor.normalizedValue, value)
    ) {
      throw new EvidenceError("candidate_evidence_mismatch", path);
    }
    evidenceSourceIds.add(evidenceAnchor.sourceRefId);
    const evidenceSource = sourceSnapshots.find(
      (item) => item.id === evidenceAnchor.sourceRefId,
    );
    if (evidenceSource === undefined) {
      throw new EvidenceError("source_missing", path);
    }
    evidenceSources.push(evidenceSource);
  }

  const seenPremises = new Set<string>();
  let hasEvidenceBackedPremise = false;
  for (let index = 0; index < premiseIds.length; index += 1) {
    const premiseId = premiseIds[index];
    const path = `candidate.premiseIds[${index}]`;
    if (!isFactualPremiseId(premiseId)) {
      throw new EvidenceError("factual_id_invalid", path);
    }
    if (seenPremises.has(premiseId)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    if (!premiseExistsInSnapshot(premiseId, sourceSnapshots, evidenceSourceIds)) {
      throw new EvidenceError("premise_ref_missing", path);
    }
    seenPremises.add(premiseId);
    const backingSourceId = premiseSourceId(premiseId, sourceSnapshots);
    if (backingSourceId !== undefined && evidenceSourceIds.has(backingSourceId)) {
      hasEvidenceBackedPremise = true;
    }
  }
  if (!hasEvidenceBackedPremise) {
    throw new EvidenceError("premise_ref_missing", "candidate.premiseIds");
  }

  assertCandidateSubject(
    runtimeCandidate.subject as string,
    runtimeCandidate.predicate as string,
    runtimeCandidate.scope as ClaimCandidate["scope"],
    evidenceSources,
  );

  return {
    id: runtimeCandidate.id,
    subject: runtimeCandidate.subject,
    predicate: runtimeCandidate.predicate,
    value,
    kind: runtimeCandidate.kind,
    scope: runtimeCandidate.scope,
    evidenceRefs,
    premiseIds,
  } as ClaimCandidate;
}

export async function validateHypothesisCandidate(
  candidate: HypothesisCandidate,
  request: HypothesisRequest,
): Promise<HypothesisCandidate> {
  const runtimeCandidate = readExactDataRecord(
    candidate,
    ["id", "premiseIds", "question", "expectedImpact", "evidenceRefs"],
    "hypothesis",
  );
  const premiseIds = snapshotEvidenceStringArray(
    runtimeCandidate.premiseIds,
    "hypothesis.premiseIds",
  );
  const evidenceRefs = snapshotEvidenceStringArray(
    runtimeCandidate.evidenceRefs,
    "hypothesis.evidenceRefs",
  );
  const rawClaims = readEvidenceData(
    request,
    "claimCandidates",
    "request.claimCandidates",
  );
  const rawAnchors = readEvidenceData(
    request,
    "evidenceAnchors",
    "request.evidenceAnchors",
  );
  const rawSources = readEvidenceData(request, "sources", "request.sources");
  const policy = readEvidenceData(request, "policy", "request.policy") as EvidencePolicy;
  const claimSnapshots = snapshotEvidenceArray(
    rawClaims,
    "request.claimCandidates",
  ) as ClaimCandidate[];
  const anchorSnapshots = snapshotAnchorIdentities(
    snapshotEvidenceArray(rawAnchors, "request.evidenceAnchors") as EvidenceAnchor[],
  );
  const sourceSnapshots = snapshotSourceIdentities(
    snapshotEvidenceArray(rawSources, "request.sources") as SourceRef[],
  );

  if (
    typeof runtimeCandidate.id !== "string" ||
    !runtimeCandidate.id.startsWith("hypothesis_") ||
    runtimeCandidate.id.length === "hypothesis_".length ||
    typeof runtimeCandidate.question !== "string" ||
    runtimeCandidate.question.length === 0 ||
    typeof runtimeCandidate.expectedImpact !== "string" ||
    runtimeCandidate.expectedImpact.length === 0 ||
    premiseIds.length === 0 ||
    evidenceRefs.length === 0
  ) {
    throw new EvidenceError("candidate_invalid", "hypothesis");
  }

  const seenEvidence = new Set<string>();
  const evidenceSourceIds = new Set<string>();
  for (let index = 0; index < evidenceRefs.length; index += 1) {
    const reference = evidenceRefs[index];
    const path = `hypothesis.evidenceRefs[${index}]`;
    if (seenEvidence.has(reference)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenEvidence.add(reference);

    const anchor = anchorSnapshots.find((item) => item.id === reference);
    if (anchor === undefined) {
      throw new EvidenceError("evidence_ref_missing", path);
    }
    await validateEvidenceAnchor(
      anchor.anchor,
      sourceSnapshots.map((item) => item.source),
      policy,
    );
    evidenceSourceIds.add(anchor.sourceRefId);
  }

  const seenPremises = new Set<string>();
  for (let index = 0; index < premiseIds.length; index += 1) {
    const premiseId = premiseIds[index];
    const path = `hypothesis.premiseIds[${index}]`;
    if (!isFactualPremiseId(premiseId)) {
      throw new EvidenceError("factual_id_invalid", path);
    }
    if (seenPremises.has(premiseId)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenPremises.add(premiseId);

    if (premiseId.startsWith("claim_")) {
      const claim = claimSnapshots.find(
        (item) => readEvidenceData(item, "id", "request.claimCandidates.id") === premiseId,
      );
      if (claim === undefined) {
        throw new EvidenceError("premise_ref_missing", path);
      }
      const validatedClaim = await validateClaimCandidate(
        claim,
        anchorSnapshots.map((item) => item.anchor),
        sourceSnapshots.map((item) => item.source),
        policy,
      );
      if (
        validatedClaim.evidenceRefs.some(
          (reference) => !seenEvidence.has(reference),
        )
      ) {
        throw new EvidenceError("premise_ref_missing", path);
      }
    } else {
      const backingSourceId = premiseSourceId(premiseId, sourceSnapshots);
      if (
        !premiseExistsInSnapshot(premiseId, sourceSnapshots) ||
        backingSourceId === undefined ||
        !evidenceSourceIds.has(backingSourceId)
      ) {
        throw new EvidenceError("premise_ref_missing", path);
      }
    }
  }

  return {
    id: runtimeCandidate.id,
    premiseIds,
    question: runtimeCandidate.question,
    expectedImpact: runtimeCandidate.expectedImpact,
    evidenceRefs,
  } as HypothesisCandidate;
}
