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
  RedactionPolicy,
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
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, key);
  } catch {
    throw new EvidenceError(accessorCode, path);
  }
  if (
    descriptor === undefined ||
    !hasOwn(descriptor, "value") ||
    !descriptor.enumerable
  ) {
    throw new EvidenceError(accessorCode, path);
  }
  return descriptor.value;
}

function snapshotEvidenceArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new EvidenceError("data_accessor_forbidden", path);
  }
  let keys: PropertyKey[];
  let lengthDescriptor: PropertyDescriptor | undefined;
  try {
    keys = Reflect.ownKeys(value);
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
  } catch {
    throw new EvidenceError("data_accessor_forbidden", path);
  }
  if (
    lengthDescriptor === undefined ||
    !hasOwn(lengthDescriptor, "value") ||
    !Number.isSafeInteger(lengthDescriptor.value) ||
    lengthDescriptor.value < 0
  ) {
    throw new EvidenceError("data_accessor_forbidden", path);
  }
  const length = lengthDescriptor.value as number;
  if (
    keys.length !== length + 1 ||
    keys.some(
      (key) =>
        key !== "length" &&
        (typeof key !== "string" || !/^(?:0|[1-9][0-9]*)$/u.test(key)),
    )
  ) {
    throw new EvidenceError("data_accessor_forbidden", path);
  }
  const snapshot: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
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

const sourceTypes = new Set<SourceType>([
  "chat",
  "feedback",
  "plan",
  "inventory",
  "search",
  "system",
]);

const allowedUses = new Set<AllowedUse>([
  "constraint",
  "personalization",
  "planning",
  "ranking",
  "narration",
]);

const consentScopes = new Set<ConsentScope>([
  "local_only",
  "trip",
  "account",
]);

const sensitivities = new Set<Sensitivity>([
  "public",
  "personal",
  "sensitive",
]);

const redactionPolicies = new Set<RedactionPolicy>([
  "none",
  "mask_personal",
  "aggregate_only",
  "local_only",
]);

interface KeyLocatorSegment {
  kind: "key";
  value: string;
}

interface IndexLocatorSegment {
  kind: "index";
  value: number;
}

type LocatorSegment = KeyLocatorSegment | IndexLocatorSegment;

type ResolvedLocator =
  | { kind: "jsonPointer"; segments: readonly LocatorSegment[] }
  | { kind: "textSpan" };

interface PointerRule {
  predicate: string;
  segments: readonly (
    | { kind: "key"; value: string }
    | { kind: "index"; value: number | "*" }
  )[];
}

const keyRule = (value: string) => ({ kind: "key" as const, value });
const anyIndexRule = { kind: "index" as const, value: "*" as const };

const singleKeyRules = (
  entries: Readonly<Record<string, string>>,
): PointerRule[] =>
  Object.entries(entries).map(([key, predicate]) => ({
    predicate,
    segments: [keyRule(key)],
  }));

const inventoryPointerRules: PointerRule[] = [
  ...singleKeyRules({
    roomCapacity: "inventory.room_capacity",
    openAtScheduledTime: "inventory.open_at_scheduled_time",
    ticketTotalCny: "inventory.ticket_total_cny",
    displayName: "inventory.display_name",
    available: "inventory.available",
  }),
  {
    predicate: "inventory.closed_weekday",
    segments: [keyRule("closedWeekdays"), anyIndexRule],
  },
];

const pointerRulesBySourceType: Record<SourceType, readonly PointerRule[]> = {
  feedback: singleKeyRules({
    feedback: "traveler.prefers_relaxed_pacing",
  }),
  chat: singleKeyRules({
    adults: "trip.adult_count",
    childAge: "traveler.child_age",
    maxTotalCny: "trip.max_total_cny",
    joined: "traveler.joins_trip",
    resultingPartySize: "trip.party_size",
    kneeDiscomfort: "traveler.knee_discomfort",
    maxDailyWalkingKm: "traveler.max_daily_walking_km",
    allowUnavoidableStairs: "traveler.allow_unavoidable_stairs",
  }),
  plan: singleKeyRules({
    totalCny: "plan.total_cny",
    roomCapacity: "plan.room_capacity",
    day2WalkingKm: "plan.day_walking_km",
    walkingKm: "plan.day_walking_km",
    day2UnavoidableStairs: "plan.day_unavoidable_stairs",
    unavoidableStairs: "plan.day_unavoidable_stairs",
    origin: "plan.origin",
    destination: "plan.destination",
    durationDays: "plan.duration_days",
  }),
  inventory: inventoryPointerRules,
  search: inventoryPointerRules,
  system: singleKeyRules({
    attractionsMustBeOpen: "trip.attractions_must_be_open",
  }),
};

const textSpanPredicateBySourceType: Partial<Record<SourceType, string>> = {
  feedback: "traveler.prefers_relaxed_pacing",
};

type EvidenceScalarType = "string" | "number" | "boolean";

const predicateValueTypes: Readonly<Record<string, EvidenceScalarType>> = {
  "traveler.prefers_relaxed_pacing": "string",
  "trip.adult_count": "number",
  "traveler.child_age": "number",
  "trip.max_total_cny": "number",
  "traveler.joins_trip": "boolean",
  "trip.party_size": "number",
  "traveler.knee_discomfort": "boolean",
  "traveler.max_daily_walking_km": "number",
  "traveler.allow_unavoidable_stairs": "boolean",
  "plan.total_cny": "number",
  "plan.room_capacity": "number",
  "plan.day_walking_km": "number",
  "plan.day_unavoidable_stairs": "boolean",
  "plan.origin": "string",
  "plan.destination": "string",
  "plan.duration_days": "number",
  "inventory.room_capacity": "number",
  "inventory.open_at_scheduled_time": "boolean",
  "inventory.ticket_total_cny": "number",
  "inventory.display_name": "string",
  "inventory.available": "boolean",
  "inventory.closed_weekday": "string",
  "trip.attractions_must_be_open": "boolean",
};

function isSourceType(value: unknown): value is SourceType {
  return typeof value === "string" && sourceTypes.has(value as SourceType);
}

function pointerRuleMatches(
  rule: PointerRule,
  segments: readonly LocatorSegment[],
): boolean {
  return (
    rule.segments.length === segments.length &&
    rule.segments.every((expected, index) => {
      const actual = segments[index];
      if (actual === undefined || actual.kind !== expected.kind) return false;
      if (expected.kind === "index") {
        return expected.value === "*" || actual.value === expected.value;
      }
      return actual.value === expected.value;
    })
  );
}

function assertPredicateAllowed(
  predicate: unknown,
  sourceType: unknown,
  locator: ResolvedLocator,
): void {
  if (!isSourceType(sourceType)) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "source.sourceType",
    );
  }

  const allowed =
    typeof predicate === "string" &&
    (locator.kind === "textSpan"
      ? textSpanPredicateBySourceType[sourceType] === predicate
      : pointerRulesBySourceType[sourceType].some(
          (rule) =>
            rule.predicate === predicate &&
            pointerRuleMatches(rule, locator.segments),
        ));

  if (!allowed) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  }
}

function assertPredicateValueType(
  predicate: string,
  raw: JsonValue,
  normalizedValue: JsonValue,
): void {
  const expectedType = predicateValueTypes[predicate];
  if (
    expectedType === undefined ||
    typeof raw !== expectedType ||
    typeof normalizedValue !== expectedType
  ) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  }
}

function cloneEvidenceJsonValue(
  value: unknown,
  code: EvidenceErrorCode,
  path: string,
): JsonValue {
  try {
    return JSON.parse(canonicalize(value)) as JsonValue;
  } catch {
    throw new EvidenceError(code, path);
  }
}

function snapshotEvidencePolicy(
  policy: unknown,
  path = "policy",
): EvidencePolicy {
  const snapshot = readExactDataRecord(
    policy,
    [
      "requestedUse",
      "allowedConsentScopes",
      "maxSensitivity",
      "allowSynthetic",
      "localOnly",
    ],
    path,
  );
  const allowedConsentScopes = snapshotEvidenceStringArray(
    snapshot.allowedConsentScopes,
    `${path}.allowedConsentScopes`,
  );

  if (
    typeof snapshot.requestedUse !== "string" ||
    !allowedUses.has(snapshot.requestedUse as AllowedUse)
  ) {
    throw new EvidenceError("candidate_invalid", `${path}.requestedUse`);
  }
  if (
    allowedConsentScopes.length === 0 ||
    new Set(allowedConsentScopes).size !== allowedConsentScopes.length ||
    allowedConsentScopes.some(
      (scope) => !consentScopes.has(scope as ConsentScope),
    )
  ) {
    throw new EvidenceError("candidate_invalid", `${path}.allowedConsentScopes`);
  }
  if (
    typeof snapshot.maxSensitivity !== "string" ||
    !sensitivities.has(snapshot.maxSensitivity as Sensitivity)
  ) {
    throw new EvidenceError("candidate_invalid", `${path}.maxSensitivity`);
  }
  if (typeof snapshot.allowSynthetic !== "boolean") {
    throw new EvidenceError("candidate_invalid", `${path}.allowSynthetic`);
  }
  if (typeof snapshot.localOnly !== "boolean") {
    throw new EvidenceError("candidate_invalid", `${path}.localOnly`);
  }

  return {
    requestedUse: snapshot.requestedUse as AllowedUse,
    allowedConsentScopes: allowedConsentScopes as ConsentScope[],
    maxSensitivity: snapshot.maxSensitivity as Sensitivity,
    allowSynthetic: snapshot.allowSynthetic,
    localOnly: snapshot.localOnly,
  };
}

const sourceRequiredKeys = [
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
] as const;

const sourceOptionalKeys = ["asOf", "expiresAt"] as const;

function snapshotSourceRef(source: unknown, path = "source"): SourceRef {
  if (source === null || typeof source !== "object" || Array.isArray(source)) {
    throw new EvidenceError("candidate_invalid", path);
  }

  let keys: PropertyKey[];
  try {
    keys = Reflect.ownKeys(source);
  } catch {
    throw new EvidenceError("candidate_invalid", path);
  }
  const allowedKeys: readonly string[] = [
    ...sourceRequiredKeys,
    ...sourceOptionalKeys,
  ];
  if (
    sourceRequiredKeys.some((key) => !keys.includes(key)) ||
    keys.some(
      (key) => typeof key !== "string" || !allowedKeys.includes(key),
    )
  ) {
    throw new EvidenceError("candidate_invalid", path);
  }

  const id = readEvidenceData(source, "id", `${path}.id`);
  const sourceType = readEvidenceData(
    source,
    "sourceType",
    `${path}.sourceType`,
  );
  const locator = readEvidenceData(source, "locator", `${path}.locator`);
  const capturedAt = readEvidenceData(
    source,
    "capturedAt",
    `${path}.capturedAt`,
  );
  const content = readEvidenceData(
    source,
    "content",
    `${path}.content`,
    "json_pointer_accessor",
  );
  const synthetic = readEvidenceData(
    source,
    "synthetic",
    `${path}.synthetic`,
  );
  const sensitivity = readEvidenceData(
    source,
    "sensitivity",
    `${path}.sensitivity`,
  );
  const redactionPolicy = readEvidenceData(
    source,
    "redactionPolicy",
    `${path}.redactionPolicy`,
  );
  const consentScope = readEvidenceData(
    source,
    "consentScope",
    `${path}.consentScope`,
  );
  const sourceAllowedUses = snapshotEvidenceStringArray(
    readEvidenceData(source, "allowedUses", `${path}.allowedUses`),
    `${path}.allowedUses`,
  );

  if (
    typeof id !== "string" ||
    !id.startsWith("source_") ||
    id.length === "source_".length
  ) {
    throw new EvidenceError("factual_id_invalid", `${path}.id`);
  }
  if (!isSourceType(sourceType)) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      `${path}.sourceType`,
    );
  }
  if (
    typeof locator !== "string" ||
    locator.length === 0 ||
    typeof capturedAt !== "string" ||
    capturedAt.length === 0
  ) {
    throw new EvidenceError("candidate_invalid", path);
  }
  if (typeof synthetic !== "boolean") {
    throw new EvidenceError("candidate_invalid", `${path}.synthetic`);
  }
  if (
    typeof sensitivity !== "string" ||
    !sensitivities.has(sensitivity as Sensitivity)
  ) {
    throw new EvidenceError("sensitivity_forbidden", `${path}.sensitivity`);
  }
  if (
    typeof redactionPolicy !== "string" ||
    !redactionPolicies.has(redactionPolicy as RedactionPolicy)
  ) {
    throw new EvidenceError("candidate_invalid", `${path}.redactionPolicy`);
  }
  if (
    typeof consentScope !== "string" ||
    !consentScopes.has(consentScope as ConsentScope)
  ) {
    throw new EvidenceError("consent_scope_forbidden", `${path}.consentScope`);
  }
  if (
    sourceAllowedUses.length === 0 ||
    new Set(sourceAllowedUses).size !== sourceAllowedUses.length ||
    sourceAllowedUses.some((use) => !allowedUses.has(use as AllowedUse))
  ) {
    throw new EvidenceError("candidate_invalid", `${path}.allowedUses`);
  }

  const optional: Pick<SourceRef, "asOf" | "expiresAt"> = {};
  for (const key of sourceOptionalKeys) {
    if (keys.includes(key)) {
      const value = readEvidenceData(source, key, `${path}.${key}`);
      if (typeof value !== "string" || value.length === 0) {
        throw new EvidenceError("candidate_invalid", `${path}.${key}`);
      }
      optional[key] = value;
    }
  }

  return {
    id: id as SourceRef["id"],
    sourceType,
    locator,
    capturedAt,
    ...optional,
    content: cloneEvidenceJsonValue(
      content,
      "json_pointer_accessor",
      `${path}.content`,
    ),
    synthetic,
    sensitivity: sensitivity as Sensitivity,
    redactionPolicy: redactionPolicy as RedactionPolicy,
    consentScope: consentScope as ConsentScope,
    allowedUses: sourceAllowedUses as AllowedUse[],
  };
}

function validateSourcePolicySnapshot(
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

export function validateSourcePolicy(
  source: SourceRef,
  policy: EvidencePolicy,
): void {
  const policySnapshot = snapshotEvidencePolicy(policy);
  const sourceSnapshot = snapshotSourceRef(source);
  validateSourcePolicySnapshot(sourceSnapshot, policySnapshot);
}

function decodePointerToken(token: string): string {
  if (/~(?:[^01]|$)/u.test(token)) {
    throw new EvidenceError("json_pointer_invalid", "anchor.jsonPointer");
  }

  return token.replaceAll("~1", "/").replaceAll("~0", "~");
}

interface ResolvedPointer {
  raw: JsonValue;
  locator: Extract<ResolvedLocator, { kind: "jsonPointer" }>;
}

function resolvePointer(content: JsonValue, pointer: unknown): ResolvedPointer {
  if (typeof pointer !== "string" || (pointer !== "" && !pointer.startsWith("/"))) {
    throw new EvidenceError("json_pointer_invalid", "anchor.jsonPointer");
  }

  if (pointer === "") {
    return { raw: content, locator: { kind: "jsonPointer", segments: [] } };
  }

  let current: unknown = content;
  const encodedTokens = pointer.slice(1).split("/");
  const segments: LocatorSegment[] = [];

  for (let tokenIndex = 0; tokenIndex < encodedTokens.length; tokenIndex += 1) {
    const encodedToken = encodedTokens[tokenIndex];
    if (encodedToken === undefined) {
      throw new EvidenceError("json_pointer_invalid", "anchor.jsonPointer");
    }
    const token = decodePointerToken(encodedToken);
    const itemPath = `source.content.pointer[${tokenIndex}]`;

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
      segments.push({ kind: "index", value: index });
    } else {
      segments.push({ kind: "key", value: token });
    }

    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(current, token);
    } catch {
      throw new EvidenceError("json_pointer_accessor", itemPath);
    }

    if (descriptor === undefined) {
      throw new EvidenceError("json_pointer_missing", itemPath);
    }

    if (!hasOwn(descriptor, "value") || !descriptor.enumerable) {
      throw new EvidenceError("json_pointer_accessor", itemPath);
    }

    current = descriptor.value;
  }

  return { raw: current as JsonValue, locator: { kind: "jsonPointer", segments } };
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
  locator: ResolvedLocator;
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
    locator: { kind: "textSpan" },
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
  const scalarType = typeof raw;
  if (
    scalarType !== "string" &&
    scalarType !== "number" &&
    scalarType !== "boolean"
  ) {
    throw new EvidenceError("anchor_mismatch", "anchor.normalizedValue");
  }
  const signedText = canonicalize({ type: scalarType, value: raw });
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

function snapshotEvidenceAnchor(
  anchor: unknown,
  path = "anchor",
): EvidenceAnchor {
  if (anchor === null || typeof anchor !== "object" || Array.isArray(anchor)) {
    throw new EvidenceError("candidate_invalid", path);
  }

  let keys: PropertyKey[];
  let pointerDescriptor: PropertyDescriptor | undefined;
  let spanDescriptor: PropertyDescriptor | undefined;
  try {
    keys = Reflect.ownKeys(anchor);
    pointerDescriptor = Object.getOwnPropertyDescriptor(anchor, "jsonPointer");
    spanDescriptor = Object.getOwnPropertyDescriptor(anchor, "textSpan");
  } catch {
    throw new EvidenceError("candidate_invalid", path);
  }
  const hasJsonPointer = pointerDescriptor !== undefined;
  const hasTextSpan = spanDescriptor !== undefined;

  if (!hasJsonPointer && !hasTextSpan) {
    throw new EvidenceError("locator_required", path);
  }
  if (hasJsonPointer && hasTextSpan) {
    throw new EvidenceError("locator_ambiguous", path);
  }

  const locatorKey = hasJsonPointer ? "jsonPointer" : "textSpan";
  const expectedKeys = [
    "id",
    "sourceRefId",
    locatorKey,
    "quoteHash",
    "normalizedValue",
    "predicate",
    "parserVersion",
  ];
  if (
    keys.length !== expectedKeys.length ||
    keys.some(
      (key) => typeof key !== "string" || !expectedKeys.includes(key),
    )
  ) {
    throw new EvidenceError("candidate_invalid", path);
  }

  const id = readEvidenceData(anchor, "id", `${path}.id`);
  const sourceRefId = readEvidenceData(
    anchor,
    "sourceRefId",
    `${path}.sourceRefId`,
  );
  const quoteHash = readEvidenceData(
    anchor,
    "quoteHash",
    `${path}.quoteHash`,
  );
  const normalizedValue = readEvidenceData(
    anchor,
    "normalizedValue",
    `${path}.normalizedValue`,
  );
  const predicate = readEvidenceData(
    anchor,
    "predicate",
    `${path}.predicate`,
  );
  const parserVersion = readEvidenceData(
    anchor,
    "parserVersion",
    `${path}.parserVersion`,
  );

  if (
    typeof id !== "string" ||
    !id.startsWith("anchor_") ||
    id.length === "anchor_".length
  ) {
    throw new EvidenceError("factual_id_invalid", `${path}.id`);
  }
  if (
    typeof sourceRefId !== "string" ||
    !sourceRefId.startsWith("source_") ||
    sourceRefId.length === "source_".length
  ) {
    throw new EvidenceError("factual_id_invalid", `${path}.sourceRefId`);
  }
  if (typeof quoteHash !== "string") {
    throw new EvidenceError("quote_hash_mismatch", `${path}.quoteHash`);
  }
  if (
    !(
      typeof normalizedValue === "string" ||
      typeof normalizedValue === "boolean" ||
      (typeof normalizedValue === "number" && Number.isFinite(normalizedValue))
    )
  ) {
    throw new EvidenceError("anchor_mismatch", `${path}.normalizedValue`);
  }
  if (typeof predicate !== "string" || predicate.length === 0) {
    throw new EvidenceError(
      "predicate_source_type_forbidden",
      `${path}.predicate`,
    );
  }
  if (typeof parserVersion !== "string" || parserVersion.length === 0) {
    throw new EvidenceError("candidate_invalid", `${path}.parserVersion`);
  }

  const base = {
    id: id as EvidenceAnchor["id"],
    sourceRefId: sourceRefId as EvidenceAnchor["sourceRefId"],
    quoteHash,
    normalizedValue,
    predicate,
    parserVersion,
  };

  if (hasJsonPointer) {
    const jsonPointer = readEvidenceData(
      anchor,
      "jsonPointer",
      `${path}.jsonPointer`,
      "json_pointer_accessor",
    );
    if (typeof jsonPointer !== "string") {
      throw new EvidenceError("json_pointer_invalid", `${path}.jsonPointer`);
    }
    return { ...base, jsonPointer };
  }

  const textSpan = readEvidenceData(
    anchor,
    "textSpan",
    `${path}.textSpan`,
    "text_span_invalid",
  );
  if (textSpan === null || typeof textSpan !== "object" || Array.isArray(textSpan)) {
    throw new EvidenceError("text_span_invalid", `${path}.textSpan`);
  }
  let spanKeys: PropertyKey[];
  try {
    spanKeys = Reflect.ownKeys(textSpan);
  } catch {
    throw new EvidenceError("text_span_invalid", `${path}.textSpan`);
  }
  if (
    spanKeys.length !== 2 ||
    spanKeys.some(
      (key) => typeof key !== "string" || !["start", "end"].includes(key),
    )
  ) {
    throw new EvidenceError("text_span_invalid", `${path}.textSpan`);
  }
  const start = readEvidenceData(
    textSpan,
    "start",
    `${path}.textSpan`,
    "text_span_invalid",
  );
  const end = readEvidenceData(
    textSpan,
    "end",
    `${path}.textSpan`,
    "text_span_invalid",
  );
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    throw new EvidenceError("text_span_invalid", `${path}.textSpan`);
  }
  return {
    ...base,
    textSpan: { start: start as number, end: end as number },
  };
}

function snapshotSourceCollection(
  sources: unknown,
  collectionPath: string,
  itemPath: (index: number) => string,
): SourceRef[] {
  const snapshots = snapshotEvidenceArray(sources, collectionPath).map(
    (source, index) => snapshotSourceRef(source, itemPath(index)),
  );
  const seen = new Set<string>();
  for (let index = 0; index < snapshots.length; index += 1) {
    const source = snapshots[index];
    if (source === undefined) continue;
    if (seen.has(source.id)) {
      throw new EvidenceError("candidate_invalid", `${itemPath(index)}.id`);
    }
    seen.add(source.id);
  }
  return snapshots;
}

async function validateEvidenceAnchorSnapshot(
  anchor: EvidenceAnchor,
  sources: readonly SourceRef[],
  policy: EvidencePolicy,
): Promise<ValidatedEvidenceAnchor> {
  const source = sources.find((item) => item.id === anchor.sourceRefId);
  if (source === undefined) {
    throw new EvidenceError("source_missing", "anchor.sourceRefId");
  }

  const { raw, locator } = resolveAnchorValue(source, anchor);
  assertPredicateAllowed(anchor.predicate, source.sourceType, locator);
  assertPredicateValueType(anchor.predicate, raw, anchor.normalizedValue);
  assertNormalizedValue(raw, anchor.normalizedValue);
  validateSourcePolicySnapshot(source, policy);

  const calculatedHash = await rawScalarQuoteHash(raw);
  if (!hashesEqual(anchor.quoteHash, calculatedHash)) {
    throw new EvidenceError("quote_hash_mismatch", "anchor.quoteHash");
  }

  return { anchor, source, raw };
}

export async function validateEvidenceAnchor(
  anchor: EvidenceAnchor,
  sources: readonly SourceRef[],
  policy: EvidencePolicy,
): Promise<ValidatedEvidenceAnchor> {
  const policySnapshot = snapshotEvidencePolicy(policy);
  const anchorSnapshot = snapshotEvidenceAnchor(anchor);
  const sourceSnapshots = snapshotSourceCollection(
    sources,
    "sources",
    () => "source",
  );
  return validateEvidenceAnchorSnapshot(
    anchorSnapshot,
    sourceSnapshots,
    policySnapshot,
  );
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

  let keys: PropertyKey[];
  try {
    keys = Reflect.ownKeys(value);
  } catch {
    throw new EvidenceError("candidate_invalid", path);
  }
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
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, key);
    } catch {
      throw new EvidenceError("candidate_invalid", path);
    }
    if (
      descriptor === undefined ||
      !hasOwn(descriptor, "value") ||
      !descriptor.enumerable
    ) {
      throw new EvidenceError("candidate_invalid", path);
    }
    snapshot[key] = descriptor.value;
  }

  return snapshot;
}

function cloneJsonValue(value: unknown, path: string): JsonValue {
  return cloneEvidenceJsonValue(value, "candidate_invalid", path);
}

interface SourceIdentity {
  source: SourceRef;
  id: string;
  sourceType: SourceType;
  content: JsonValue;
  path: string;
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
  const snapshots = snapshotSourceCollection(
    sources,
    "sources",
    (index) => `sources[${index}]`,
  );
  return snapshots.map((source, index) => ({
    source,
    id: source.id,
    sourceType: source.sourceType,
    content: source.content,
    path: `sources[${index}]`,
  }));
}

function snapshotAnchorIdentities(
  anchors: readonly EvidenceAnchor[],
): AnchorIdentity[] {
  const rawAnchors = snapshotEvidenceArray(anchors, "anchors");
  const snapshots = rawAnchors.map((item, index) =>
    snapshotEvidenceAnchor(item, `anchors[${index}]`),
  );
  const seen = new Set<string>();
  return snapshots.map((anchor, index) => {
    if (seen.has(anchor.id)) {
      throw new EvidenceError("candidate_invalid", `anchors[${index}].id`);
    }
    seen.add(anchor.id);
    return {
      anchor,
      id: anchor.id,
      sourceRefId: anchor.sourceRefId,
      predicate: anchor.predicate,
      normalizedValue: anchor.normalizedValue,
    };
  });
}

function readOptionalStructuralId(
  content: unknown,
  key: "entityId" | "planVersionId" | "travelerId" | "tripId",
  path: string,
): string | undefined {
  if (content === null || typeof content !== "object" || Array.isArray(content)) {
    return undefined;
  }
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(content, key);
  } catch {
    throw new EvidenceError("data_accessor_forbidden", `${path}.${key}`);
  }
  if (descriptor === undefined) return undefined;
  if (
    !hasOwn(descriptor, "value") ||
    !descriptor.enumerable ||
    typeof descriptor.value !== "string"
  ) {
    throw new EvidenceError("data_accessor_forbidden", `${path}.${key}`);
  }
  return descriptor.value;
}

function premiseExistsInSnapshot(
  premiseId: string,
  sources: readonly SourceIdentity[],
): boolean {
  if (premiseId.startsWith("source_")) {
    return sources.some((source) => source.id === premiseId);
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
          `${source.path}.content`,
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
          `${source.path}.content`,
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
    if (predicate.startsWith("trip.")) {
      const tripId = readOptionalStructuralId(
        source.content,
        "tripId",
        `${source.path}.content`,
      );
      if (tripId === undefined || subject !== tripId) {
        throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
      }
    }

    if (predicate.startsWith("traveler.")) {
      const travelerId = readOptionalStructuralId(
        source.content,
        "travelerId",
        `${source.path}.content`,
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
        `${source.path}.content`,
      );
      if (entityId === undefined || subject !== entityId) {
        throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
      }
    }

    if (predicate.startsWith("plan.")) {
      const planVersionId = readOptionalStructuralId(
        source.content,
        "planVersionId",
        `${source.path}.content`,
      );
      if (planVersionId === undefined || subject !== planVersionId) {
        throw new EvidenceError("candidate_evidence_mismatch", "candidate.subject");
      }
    }
  }
}

function snapshotClaimCandidate(
  candidate: unknown,
  path = "candidate",
): ClaimCandidate {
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
    path,
  );
  const premiseIds = snapshotEvidenceStringArray(
    runtimeCandidate.premiseIds,
    `${path}.premiseIds`,
  );
  const evidenceRefs = snapshotEvidenceStringArray(
    runtimeCandidate.evidenceRefs,
    `${path}.evidenceRefs`,
  );

  if (!isClaimKind(runtimeCandidate.kind)) {
    throw new EvidenceError("claim_kind_invalid", `${path}.kind`);
  }
  if (
    typeof runtimeCandidate.id !== "string" ||
    !runtimeCandidate.id.startsWith("claim_") ||
    runtimeCandidate.id.length === "claim_".length
  ) {
    throw new EvidenceError("factual_id_invalid", `${path}.id`);
  }
  if (
    typeof runtimeCandidate.subject !== "string" ||
    runtimeCandidate.subject.length === 0 ||
    typeof runtimeCandidate.predicate !== "string" ||
    runtimeCandidate.predicate.length === 0 ||
    typeof runtimeCandidate.scope !== "string" ||
    !claimScopes.has(runtimeCandidate.scope as ClaimCandidate["scope"])
  ) {
    throw new EvidenceError("candidate_invalid", path);
  }

  return {
    id: runtimeCandidate.id as ClaimCandidate["id"],
    subject: runtimeCandidate.subject,
    predicate: runtimeCandidate.predicate,
    value: cloneJsonValue(runtimeCandidate.value, `${path}.value`),
    kind: runtimeCandidate.kind,
    scope: runtimeCandidate.scope as ClaimCandidate["scope"],
    evidenceRefs: evidenceRefs as ClaimCandidate["evidenceRefs"],
    premiseIds: premiseIds as ClaimCandidate["premiseIds"],
  };
}

function snapshotHypothesisCandidate(
  candidate: unknown,
): HypothesisCandidate {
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
  if (
    typeof runtimeCandidate.id !== "string" ||
    !runtimeCandidate.id.startsWith("hypothesis_") ||
    runtimeCandidate.id.length === "hypothesis_".length ||
    typeof runtimeCandidate.question !== "string" ||
    runtimeCandidate.question.length === 0 ||
    typeof runtimeCandidate.expectedImpact !== "string" ||
    runtimeCandidate.expectedImpact.length === 0
  ) {
    throw new EvidenceError("candidate_invalid", "hypothesis");
  }

  return {
    id: runtimeCandidate.id as HypothesisCandidate["id"],
    premiseIds: premiseIds as HypothesisCandidate["premiseIds"],
    question: runtimeCandidate.question,
    expectedImpact: runtimeCandidate.expectedImpact,
    evidenceRefs: evidenceRefs as HypothesisCandidate["evidenceRefs"],
  };
}

function isAnchorId(value: string): boolean {
  return value.startsWith("anchor_") && value.length > "anchor_".length;
}

function assertEvidenceRefNamespaces(
  evidenceRefs: readonly string[],
  path: "candidate.evidenceRefs" | "hypothesis.evidenceRefs",
): void {
  for (let index = 0; index < evidenceRefs.length; index += 1) {
    if (!isAnchorId(evidenceRefs[index] ?? "")) {
      throw new EvidenceError("factual_id_invalid", `${path}[${index}]`);
    }
  }
}

async function validateClaimCandidateSnapshot(
  candidate: ClaimCandidate,
  anchorSnapshots: readonly AnchorIdentity[],
  sourceSnapshots: readonly SourceIdentity[],
  policy: EvidencePolicy,
): Promise<ClaimCandidate> {
  if (candidate.premiseIds.length === 0) {
    throw new EvidenceError("premise_ref_missing", "candidate.premiseIds");
  }
  if (candidate.evidenceRefs.length === 0) {
    throw new EvidenceError("evidence_refs_required", "candidate.evidenceRefs");
  }

  const sources = sourceSnapshots.map((item) => item.source);
  const seenRefs = new Set<string>();
  const evidenceSourceIds = new Set<string>();
  const evidenceSources: SourceIdentity[] = [];

  for (let index = 0; index < candidate.evidenceRefs.length; index += 1) {
    const reference = candidate.evidenceRefs[index];
    const path = `candidate.evidenceRefs[${index}]`;
    if (reference === undefined || !isAnchorId(reference)) {
      throw new EvidenceError("factual_id_invalid", path);
    }
    if (seenRefs.has(reference)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenRefs.add(reference);

    const evidenceAnchor = anchorSnapshots.find((item) => item.id === reference);
    if (evidenceAnchor === undefined) {
      throw new EvidenceError("evidence_ref_missing", path);
    }
    await validateEvidenceAnchorSnapshot(
      evidenceAnchor.anchor,
      sources,
      policy,
    );
    if (
      evidenceAnchor.predicate !== candidate.predicate ||
      !equalCanonical(evidenceAnchor.normalizedValue, candidate.value)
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
  for (let index = 0; index < candidate.premiseIds.length; index += 1) {
    const premiseId = candidate.premiseIds[index];
    const path = `candidate.premiseIds[${index}]`;
    if (!isFactualPremiseId(premiseId)) {
      throw new EvidenceError("factual_id_invalid", path);
    }
    if (seenPremises.has(premiseId)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenPremises.add(premiseId);

    const backingSourceId = premiseSourceId(premiseId, sourceSnapshots);
    if (
      !premiseExistsInSnapshot(premiseId, sourceSnapshots) ||
      backingSourceId === undefined ||
      !evidenceSourceIds.has(backingSourceId)
    ) {
      throw new EvidenceError("premise_ref_missing", path);
    }
  }

  assertCandidateSubject(
    candidate.subject,
    candidate.predicate,
    candidate.scope,
    evidenceSources,
  );
  return candidate;
}

export async function validateClaimCandidate(
  candidate: ClaimCandidate,
  anchors: readonly EvidenceAnchor[],
  sources: readonly SourceRef[],
  policy: EvidencePolicy,
): Promise<ClaimCandidate> {
  const candidateSnapshot = snapshotClaimCandidate(candidate);
  assertEvidenceRefNamespaces(
    candidateSnapshot.evidenceRefs,
    "candidate.evidenceRefs",
  );
  const policySnapshot = snapshotEvidencePolicy(policy);
  const sourceSnapshots = snapshotSourceIdentities(sources);
  const anchorSnapshots = snapshotAnchorIdentities(anchors);
  return validateClaimCandidateSnapshot(
    candidateSnapshot,
    anchorSnapshots,
    sourceSnapshots,
    policySnapshot,
  );
}

async function validateHypothesisCandidateSnapshot(
  candidate: HypothesisCandidate,
  claimSnapshots: readonly ClaimCandidate[],
  anchorSnapshots: readonly AnchorIdentity[],
  sourceSnapshots: readonly SourceIdentity[],
  policy: EvidencePolicy,
): Promise<HypothesisCandidate> {
  if (candidate.premiseIds.length === 0 || candidate.evidenceRefs.length === 0) {
    throw new EvidenceError("candidate_invalid", "hypothesis");
  }

  const sources = sourceSnapshots.map((item) => item.source);
  const seenEvidence = new Set<string>();
  const evidenceSourceIds = new Set<string>();
  for (let index = 0; index < candidate.evidenceRefs.length; index += 1) {
    const reference = candidate.evidenceRefs[index];
    const path = `hypothesis.evidenceRefs[${index}]`;
    if (reference === undefined || !isAnchorId(reference)) {
      throw new EvidenceError("factual_id_invalid", path);
    }
    if (seenEvidence.has(reference)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenEvidence.add(reference);

    const anchor = anchorSnapshots.find((item) => item.id === reference);
    if (anchor === undefined) {
      throw new EvidenceError("evidence_ref_missing", path);
    }
    await validateEvidenceAnchorSnapshot(anchor.anchor, sources, policy);
    evidenceSourceIds.add(anchor.sourceRefId);
  }

  const claimsById = new Map(claimSnapshots.map((claim) => [claim.id, claim]));
  const seenPremises = new Set<string>();
  for (let index = 0; index < candidate.premiseIds.length; index += 1) {
    const premiseId = candidate.premiseIds[index];
    const path = `hypothesis.premiseIds[${index}]`;
    if (!isFactualPremiseId(premiseId)) {
      throw new EvidenceError("factual_id_invalid", path);
    }
    if (seenPremises.has(premiseId)) {
      throw new EvidenceError("candidate_invalid", path);
    }
    seenPremises.add(premiseId);

    if (premiseId.startsWith("claim_")) {
      const claim = claimsById.get(premiseId as ClaimCandidate["id"]);
      if (claim === undefined) {
        throw new EvidenceError("premise_ref_missing", path);
      }
      const validatedClaim = await validateClaimCandidateSnapshot(
        claim,
        anchorSnapshots,
        sourceSnapshots,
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

  return candidate;
}

export async function validateHypothesisCandidate(
  candidate: HypothesisCandidate,
  request: HypothesisRequest,
): Promise<HypothesisCandidate> {
  const candidateSnapshot = snapshotHypothesisCandidate(candidate);
  assertEvidenceRefNamespaces(
    candidateSnapshot.evidenceRefs,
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
  const rawPolicy = readEvidenceData(request, "policy", "request.policy");

  const claimSnapshots = snapshotEvidenceArray(
    rawClaims,
    "request.claimCandidates",
  ).map((claim, index) =>
    snapshotClaimCandidate(claim, `request.claimCandidates[${index}]`),
  );
  const seenClaimIds = new Set<string>();
  for (let index = 0; index < claimSnapshots.length; index += 1) {
    const claim = claimSnapshots[index];
    if (claim === undefined) continue;
    assertEvidenceRefNamespaces(claim.evidenceRefs, "candidate.evidenceRefs");
    if (seenClaimIds.has(claim.id)) {
      throw new EvidenceError(
        "candidate_invalid",
        `request.claimCandidates[${index}].id`,
      );
    }
    seenClaimIds.add(claim.id);
  }

  const anchorSnapshots = snapshotAnchorIdentities(
    snapshotEvidenceArray(
      rawAnchors,
      "request.evidenceAnchors",
    ) as EvidenceAnchor[],
  );
  const sourceSnapshots = snapshotSourceIdentities(
    snapshotEvidenceArray(rawSources, "request.sources") as SourceRef[],
  );
  const policySnapshot = snapshotEvidencePolicy(rawPolicy);

  return validateHypothesisCandidateSnapshot(
    candidateSnapshot,
    claimSnapshots,
    anchorSnapshots,
    sourceSnapshots,
    policySnapshot,
  );
}
