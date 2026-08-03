import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { DeterministicAdapter } from "../adapters/DeterministicAdapter";
import type {
  ClaimCandidate,
  ExtractRequest,
  FetchLike,
  HypothesisRequest,
  NarrativeRequest,
} from "../adapters/DreamingAdapter";
import {
  adapterFailure,
  adapterSuccess,
  NarrativeValidationError,
  validateNarrativeOutput,
  validateNarrativeRequest,
} from "../adapters/DreamingAdapter";
import {
  SidecarAdapter,
  SidecarConfigurationError,
} from "../adapters/SidecarAdapter";
import { tokyoFixture } from "../data/tokyoFixture";
import type {
  AdapterFailure,
  AdapterMeta,
  EvidenceAnchor,
  JsonValue,
  SourceRef,
  WakeReportModel,
} from "./types";
import { domainIds } from "./types";
import {
  EvidenceError,
  type EvidencePolicy,
  validateClaimCandidate,
  validateEvidenceAnchor,
  validateHypothesisCandidate,
} from "./evidence";

const localPlanningPolicy: EvidencePolicy = {
  requestedUse: "planning",
  allowedConsentScopes: ["local_only", "trip", "account"],
  maxSensitivity: "sensitive",
  allowSynthetic: true,
  localOnly: true,
};

function anchor(id: string): EvidenceAnchor {
  const found = tokyoFixture.evidenceAnchors.find((item) => item.id === id);

  if (found === undefined) {
    throw new Error(`test fixture anchor not found: ${id}`);
  }

  return found;
}

function source(id: string): SourceRef {
  const found = tokyoFixture.sources.find((item) => item.id === id);

  if (found === undefined) {
    throw new Error(`test fixture source not found: ${id}`);
  }

  return found;
}

function expectEvidenceCode(
  operation: Promise<unknown>,
  code: EvidenceError["code"],
  path?: string,
) {
  return expect(operation).rejects.toMatchObject({
    name: "EvidenceError",
    code,
    ...(path === undefined ? {} : { path }),
  });
}

const extractRequest: ExtractRequest = {
  runId: domainIds.dreamRun("run_task4_evidence"),
  fixedClock: tokyoFixture.fixedClock,
  seed: tokyoFixture.seed,
  locale: "zh-CN",
  schemaVersion: "1",
  snapshotRefs: [tokyoFixture.id],
  sources: tokyoFixture.sources,
  evidenceAnchors: tokyoFixture.evidenceAnchors,
  policy: localPlanningPolicy,
};

const validCandidate: ClaimCandidate = {
  id: domainIds.claim("claim_candidate_budget_ceiling"),
  subject: "trip_tokyo_family_2026",
  predicate: "trip.max_total_cny",
  value: 20_000,
  kind: "declared",
  scope: "trip",
  evidenceRefs: [domainIds.evidenceAnchor("anchor_budget_ceiling")],
  premiseIds: [domainIds.sourceRef("source_tokyo_budget_declared")],
};

const validSidecarCandidate: ClaimCandidate = {
  id: domainIds.claim("claim_candidate_osaka_relaxed_pacing"),
  subject: "traveler_adult_primary",
  predicate: "traveler.prefers_relaxed_pacing",
  value: "安排太紧，步行太多，下午需要留白",
  kind: "inferred",
  scope: "global",
  evidenceRefs: [domainIds.evidenceAnchor("anchor_osaka_feedback")],
  premiseIds: [domainIds.sourceRef("source_osaka_feedback_2025")],
};

const hypothesisPremiseCandidates: ClaimCandidate[] = [
  validSidecarCandidate,
  {
    id: domainIds.claim("claim_candidate_party_size_4"),
    subject: "trip_tokyo_family_2026",
    predicate: "trip.party_size",
    value: 4,
    kind: "declared",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_party_size_after_grandma"),
    ],
    premiseIds: [domainIds.sourceRef("source_tokyo_grandma_joined")],
  },
  {
    id: domainIds.claim("claim_candidate_grandma_daily_walking"),
    subject: "traveler_grandma",
    predicate: "traveler.max_daily_walking_km",
    value: 7,
    kind: "declared",
    scope: "traveler",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_grandma_max_daily_walking_km"),
    ],
    premiseIds: [
      domainIds.sourceRef("source_tokyo_grandma_knee_discomfort"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_grandma_no_stairs"),
    subject: "traveler_grandma",
    predicate: "traveler.allow_unavoidable_stairs",
    value: false,
    kind: "declared",
    scope: "traveler",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_grandma_allow_unavoidable_stairs"),
    ],
    premiseIds: [
      domainIds.sourceRef("source_tokyo_grandma_knee_discomfort"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_attractions_must_be_open"),
    subject: "trip_tokyo_family_2026",
    predicate: "trip.attractions_must_be_open",
    value: true,
    kind: "observed",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_attractions_must_be_open"),
    ],
    premiseIds: [domainIds.sourceRef("source_trip_constraint_policy_v1")],
  },
];

const hypothesisRequest: HypothesisRequest = {
  ...extractRequest,
  claimCandidates: hypothesisPremiseCandidates,
};

const validHypothesis = {
  id: domainIds.hypothesis("hypothesis_sidecar_relaxed_pacing"),
  premiseIds: [validSidecarCandidate.id],
  question: "是否保留下午留白？",
  expectedImpact: "回应已声明的节奏偏好。",
  evidenceRefs: [domainIds.evidenceAnchor("anchor_osaka_feedback")],
};

const wakeModel: WakeReportModel = {
  id: "wake_task4",
  runId: domainIds.dreamRun("run_task4_evidence"),
  generatedAt: tokyoFixture.fixedClock,
  title: "东京家庭行程",
  summaryLines: ["同行 4 人", "预算 20000 CNY"],
  counts: {
    episodes: 9,
    claims: 12,
    conflicts: 3,
    hypotheses: 3,
    scenarios: 2,
    proposals: 2,
  },
  conflictIds: [],
  proposalIds: [],
  memoryProposalIds: [],
  questions: ["是否查看替代景点"],
  warnings: [],
};

const narrativeRequest: NarrativeRequest = {
  model: wakeModel,
  allowedTokens: [
    "东京家庭行程",
    "同行 4 人",
    "预算 20000 CNY",
    "是否查看替代景点",
  ],
};

describe("EvidenceAnchor grounding", () => {
  it("accepts every golden fixture anchor under an explicit local policy", async () => {
    const validated = await Promise.all(
      tokyoFixture.evidenceAnchors.map((item) =>
        validateEvidenceAnchor(item, tokyoFixture.sources, localPlanningPolicy),
      ),
    );

    expect(validated).toHaveLength(15);
    expect(validated.map((item) => item.anchor.id)).toEqual(
      tokyoFixture.evidenceAnchors.map((item) => item.id),
    );
  });

  it.each([
    {
      label: "string boolean",
      policy: { ...localPlanningPolicy, allowSynthetic: "false" },
      path: "policy.allowSynthetic",
    },
    {
      label: "unknown consent scope",
      policy: {
        ...localPlanningPolicy,
        allowedConsentScopes: ["trip", "REMOTE_SCOPE"],
      },
      path: "policy.allowedConsentScopes",
    },
    {
      label: "extra field",
      policy: { ...localPlanningPolicy, rawPolicy: "REMOTE_RAW_SECRET" },
      path: "policy",
    },
  ])("rejects an exact-schema policy violation: $label", async ({ policy, path }) => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        policy as unknown as EvidencePolicy,
      ),
      "candidate_invalid",
      path,
    );
  });

  it("snapshots policy primitives before asynchronous hashing", async () => {
    const mutablePolicy = {
      ...localPlanningPolicy,
      allowedConsentScopes: [...localPlanningPolicy.allowedConsentScopes],
    };
    const operation = validateEvidenceAnchor(
      anchor("anchor_budget_ceiling"),
      tokyoFixture.sources,
      mutablePolicy,
    );
    mutablePolicy.allowSynthetic = false;
    mutablePolicy.allowedConsentScopes[0] = "account";

    await expect(operation).resolves.toMatchObject({ raw: 20_000 });
  });

  it("cannot relax a restrictive policy during asynchronous hashing", async () => {
    const mutablePolicy = {
      ...localPlanningPolicy,
      allowedConsentScopes: [...localPlanningPolicy.allowedConsentScopes],
      allowSynthetic: false,
    };
    const operation = validateEvidenceAnchor(
      anchor("anchor_budget_ceiling"),
      tokyoFixture.sources,
      mutablePolicy,
    );
    mutablePolicy.allowSynthetic = true;

    await expectEvidenceCode(
      operation,
      "synthetic_forbidden",
      "source.synthetic",
    );
  });

  it("cannot expand consent scopes during asynchronous hashing", async () => {
    const mutablePolicy: EvidencePolicy = {
      ...localPlanningPolicy,
      allowedConsentScopes: ["account"],
    };
    const operation = validateEvidenceAnchor(
      anchor("anchor_budget_ceiling"),
      tokyoFixture.sources,
      mutablePolicy,
    );
    mutablePolicy.allowedConsentScopes.push("trip");

    await expectEvidenceCode(
      operation,
      "consent_scope_forbidden",
      "source.consentScope",
    );
  });

  it("cannot mutate source policy metadata during asynchronous hashing", async () => {
    const mutableSource = {
      ...source("source_tokyo_budget_declared"),
      allowedUses: [
        ...source("source_tokyo_budget_declared").allowedUses,
      ],
    };
    const operation = validateEvidenceAnchor(
      anchor("anchor_budget_ceiling"),
      [mutableSource],
      {
        ...localPlanningPolicy,
        allowedConsentScopes: [...localPlanningPolicy.allowedConsentScopes],
        allowSynthetic: false,
      },
    );
    mutableSource.synthetic = false;

    await expectEvidenceCode(
      operation,
      "synthetic_forbidden",
      "source.synthetic",
    );
  });

  it("does not execute an accessor-backed policy field", async () => {
    const malicious = { ...localPlanningPolicy } as unknown as Record<
      string,
      unknown
    >;
    let reads = 0;
    Object.defineProperty(malicious, "allowSynthetic", {
      enumerable: true,
      get() {
        reads += 1;
        return true;
      },
    });

    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        malicious as unknown as EvidencePolicy,
      ),
      "candidate_invalid",
      "policy",
    );
    expect(reads).toBe(0);
  });

  it("rejects a missing source with a safe code and path", async () => {
    const bad = {
      ...anchor("anchor_budget_ceiling"),
      sourceRefId: domainIds.sourceRef("source_missing"),
    };

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
      "source_missing",
      "anchor.sourceRefId",
    );
  });

  it.each(["feedback", "feedback~", "/feedback~2", "/feedback/~"])(
    "rejects invalid RFC 6901 pointer %s",
    async (jsonPointer) => {
      const bad = {
        ...anchor("anchor_osaka_feedback"),
        jsonPointer,
      } as EvidenceAnchor;

      await expectEvidenceCode(
        validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
        "json_pointer_invalid",
        "anchor.jsonPointer",
      );
    },
  );

  it("decodes RFC 6901 ~0 and ~1 but rejects an unmapped full path", async () => {
    const escapedSource: SourceRef = {
      id: domainIds.sourceRef("source_pointer_escaping"),
      sourceType: "inventory",
      locator: "local://test/pointer",
      capturedAt: tokyoFixture.fixedClock,
      content: {
        "room/capacity": { "current~value": { roomCapacity: 3 } },
      },
      synthetic: true,
      sensitivity: "public",
      redactionPolicy: "none",
      consentScope: "trip",
      allowedUses: ["planning"],
    };
    const escapedAnchor = {
      id: domainIds.evidenceAnchor("anchor_pointer_escaping"),
      sourceRefId: escapedSource.id,
      jsonPointer: "/room~1capacity/current~0value/roomCapacity",
      quoteHash:
        "93847e2c615fc5037ae4f3c16cd2d405d34b662dff3f7e98f5404217f8c8df68",
      normalizedValue: 3,
      predicate: "inventory.room_capacity",
      parserVersion: "test-v1",
    } satisfies EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(
        escapedAnchor,
        [escapedSource],
        localPlanningPolicy,
      ),
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  });

  it("binds predicates to the complete normalized JSON Pointer", async () => {
    const nestedSource = {
      ...source("source_tokyo_budget_declared"),
      content: { unrelated: { maxTotalCny: 20_000 } },
    } satisfies SourceRef;
    const nestedAnchor = {
      ...anchor("anchor_budget_ceiling"),
      jsonPointer: "/unrelated/maxTotalCny",
    } as EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(
        nestedAnchor,
        [nestedSource],
        localPlanningPolicy,
      ),
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  });

  it("fails closed for an unmapped root JSON Pointer", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        {
          ...anchor("anchor_budget_ceiling"),
          jsonPointer: "",
        } as EvidenceAnchor,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  });

  it("does not treat an object numeric key as an allowed array index", async () => {
    const originalSource = source(
      "source_attraction_wangan_digital_art_v1",
    );
    const objectIndexSource = {
      ...originalSource,
      content: { closedWeekdays: { "0": "Tuesday" } },
    } satisfies SourceRef;

    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_attraction_closed_tuesday"),
        [objectIndexSource],
        localPlanningPolicy,
      ),
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  });

  it("never reflects an untrusted pointer token in an error", async () => {
    const secret = "REMOTE_RAW_SECRET";
    const bad = {
      ...anchor("anchor_budget_ceiling"),
      jsonPointer: `/${secret}`,
    } as EvidenceAnchor;

    let caught: unknown;
    try {
      await validateEvidenceAnchor(
        bad,
        tokyoFixture.sources,
        localPlanningPolicy,
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      name: "EvidenceError",
      code: "json_pointer_missing",
    });
    expect(String((caught as Error).message)).not.toContain(secret);
    expect((caught as EvidenceError).path).not.toContain(secret);
  });

  it("requires runtime anchor IDs to use the anchor namespace", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        {
          ...anchor("anchor_budget_ceiling"),
          id: "sim_evidence_budget",
        } as unknown as EvidenceAnchor,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "factual_id_invalid",
      "anchor.id",
    );
  });

  it("returns detached anchor and source snapshots after hashing", async () => {
    const mutableAnchor = { ...anchor("anchor_budget_ceiling") };
    const fixtureSource = source("source_tokyo_budget_declared");
    const mutableSource = {
      ...fixtureSource,
      content: structuredClone(fixtureSource.content),
      allowedUses: [...fixtureSource.allowedUses],
    };
    const originalLocator = mutableSource.locator;
    const operation = validateEvidenceAnchor(
      mutableAnchor,
      [mutableSource],
      localPlanningPolicy,
    );
    mutableAnchor.id = domainIds.evidenceAnchor("anchor_mutated_after_call");
    mutableSource.locator = "local://mutated-after-call";

    await expect(operation).resolves.toMatchObject({
      anchor: { id: domainIds.evidenceAnchor("anchor_budget_ceiling") },
      source: { locator: originalLocator },
      raw: 20_000,
    });
  });

  it("does not execute an own locator getter", async () => {
    let getterCalls = 0;
    const maliciousAnchor = {
      ...anchor("anchor_budget_ceiling"),
    } as unknown as Record<string, unknown>;
    Object.defineProperty(maliciousAnchor, "jsonPointer", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "/maxTotalCny";
      },
    });

    await expectEvidenceCode(
      validateEvidenceAnchor(
        maliciousAnchor as unknown as EvidenceAnchor,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "json_pointer_accessor",
      "anchor.jsonPointer",
    );
    expect(getterCalls).toBe(0);
  });

  it("does not execute an own source content getter", async () => {
    let getterCalls = 0;
    const maliciousSource = {
      ...source("source_tokyo_budget_declared"),
    } as unknown as Record<string, unknown>;
    Object.defineProperty(maliciousSource, "content", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return { maxTotalCny: 20_000 };
      },
    });

    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        [maliciousSource as unknown as SourceRef],
        localPlanningPolicy,
      ),
      "json_pointer_accessor",
      "source.content",
    );
    expect(getterCalls).toBe(0);
  });

  it("does not execute an own anchor metadata getter", async () => {
    let getterCalls = 0;
    const maliciousAnchor = {
      ...anchor("anchor_budget_ceiling"),
    } as unknown as Record<string, unknown>;
    Object.defineProperty(maliciousAnchor, "predicate", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "trip.max_total_cny";
      },
    });

    await expectEvidenceCode(
      validateEvidenceAnchor(
        maliciousAnchor as unknown as EvidenceAnchor,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "data_accessor_forbidden",
      "anchor.predicate",
    );
    expect(getterCalls).toBe(0);
  });

  it("does not execute an own source ID getter during lookup", async () => {
    let getterCalls = 0;
    const maliciousSource = {
      ...source("source_tokyo_budget_declared"),
    } as unknown as Record<string, unknown>;
    Object.defineProperty(maliciousSource, "id", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "source_tokyo_budget_declared";
      },
    });

    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        [maliciousSource as unknown as SourceRef],
        localPlanningPolicy,
      ),
      "data_accessor_forbidden",
      "source.id",
    );
    expect(getterCalls).toBe(0);
  });

  it("does not execute a getter while resolving a JSON pointer", async () => {
    let getterCalls = 0;
    const maliciousContent = {} as Record<string, unknown>;
    Object.defineProperty(maliciousContent, "feedback", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "secret";
      },
    });
    const maliciousSource = {
      ...source("source_osaka_feedback_2025"),
      id: domainIds.sourceRef("source_getter"),
      content: maliciousContent,
    } as unknown as SourceRef;
    const maliciousAnchor = {
      ...anchor("anchor_osaka_feedback"),
      id: domainIds.evidenceAnchor("anchor_getter"),
      sourceRefId: maliciousSource.id,
    };

    await expectEvidenceCode(
      validateEvidenceAnchor(
        maliciousAnchor,
        [maliciousSource],
        localPlanningPolicy,
      ),
      "json_pointer_accessor",
      "source.content",
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects inherited and missing pointer targets", async () => {
    const bad = {
      ...anchor("anchor_osaka_feedback"),
      jsonPointer: "/toString",
    } as EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
      "json_pointer_missing",
      "source.content.pointer[0]",
    );
  });

  it("resolves a text span as an end-exclusive UTF-16 range", async () => {
    const textSource: SourceRef = {
      id: domainIds.sourceRef("source_text_span"),
      sourceType: "feedback",
      locator: "local://test/text",
      capturedAt: tokyoFixture.fixedClock,
      content: "hello world",
      synthetic: true,
      sensitivity: "personal",
      redactionPolicy: "local_only",
      consentScope: "local_only",
      allowedUses: ["planning"],
    };
    const textAnchor = {
      id: domainIds.evidenceAnchor("anchor_text_span"),
      sourceRefId: textSource.id,
      textSpan: { start: 0, end: 5 },
      quoteHash:
        "33b29ab5afb807dee3db1361344c0f61fa0cea2d2164b5e92b7aaa28fb996d6c",
      normalizedValue: "hello",
      predicate: "traveler.prefers_relaxed_pacing",
      parserVersion: "test-v1",
    } satisfies EvidenceAnchor;

    await expect(
      validateEvidenceAnchor(textAnchor, [textSource], localPlanningPolicy),
    ).resolves.toMatchObject({ raw: "hello" });
  });

  it("fails closed when a text span source type has ambiguous predicates", async () => {
    const textSource: SourceRef = {
      id: domainIds.sourceRef("source_ambiguous_chat_text"),
      sourceType: "chat",
      locator: "local://test/ambiguous-chat-text",
      capturedAt: tokyoFixture.fixedClock,
      content: "2",
      synthetic: true,
      sensitivity: "personal",
      redactionPolicy: "local_only",
      consentScope: "trip",
      allowedUses: ["planning"],
    };
    const ambiguousAnchor = {
      id: domainIds.evidenceAnchor("anchor_ambiguous_chat_text"),
      sourceRefId: textSource.id,
      textSpan: { start: 0, end: 1 },
      quoteHash:
        "cb8c514d666102c055c68b58055968e59e350a5cb86b465f3de362d25d0c0d6f",
      normalizedValue: "2",
      predicate: "traveler.child_age",
      parserVersion: "test-v1",
    } satisfies EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(
        ambiguousAnchor,
        [textSource],
        localPlanningPolicy,
      ),
      "predicate_source_type_forbidden",
      "anchor.predicate",
    );
  });

  it.each([
    { start: -1, end: 5 },
    { start: 0, end: 12 },
    { start: 2, end: 2 },
    { start: 5, end: 2 },
    { start: 0.5, end: 5 },
  ])("rejects out-of-bounds text span $start..$end", async (textSpan) => {
    const textSource = {
      ...source("source_osaka_feedback_2025"),
      id: domainIds.sourceRef("source_text_span_bounds"),
      content: "hello world",
    };
    const { jsonPointer: _removed, ...anchorBase } = anchor(
      "anchor_osaka_feedback",
    );
    const bad = {
      ...anchorBase,
      id: domainIds.evidenceAnchor("anchor_text_span_bounds"),
      sourceRefId: textSource.id,
      textSpan,
    } as EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, [textSource], localPlanningPolicy),
      "text_span_invalid",
      "anchor.textSpan",
    );
  });

  it("rejects a text span when source content is not a string", async () => {
    const { jsonPointer: _removed, ...anchorBase } = anchor(
      "anchor_osaka_feedback",
    );
    const bad = {
      ...anchorBase,
      textSpan: { start: 0, end: 5 },
    } as EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
      "text_content_required",
      "source.content",
    );
  });

  it("rejects an anchor with no locator", async () => {
    const { jsonPointer: _removed, ...bad } = anchor("anchor_budget_ceiling");

    await expectEvidenceCode(
      validateEvidenceAnchor(
        bad as EvidenceAnchor,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "locator_required",
      "anchor",
    );
  });

  it.each([
    { textSpan: undefined },
    { jsonPointer: undefined, textSpan: undefined },
  ])(
    "rejects two own locator keys even when one is explicitly undefined",
    async (extra) => {
      const bad = {
        ...anchor("anchor_budget_ceiling"),
        ...extra,
      } as unknown as EvidenceAnchor;

      await expectEvidenceCode(
        validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
        "locator_ambiguous",
        "anchor",
      );
    },
  );

  it("rejects an explicitly undefined sole locator", async () => {
    const { jsonPointer: _removed, ...base } = anchor("anchor_budget_ceiling");
    const bad = { ...base, jsonPointer: undefined } as unknown as EvidenceAnchor;

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
      "json_pointer_invalid",
      "anchor.jsonPointer",
    );
  });

  it("rejects a normalized value unrelated to the source", async () => {
    const bad = {
      ...anchor("anchor_budget_ceiling"),
      normalizedValue: 99_999,
    };

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
      "anchor_mismatch",
      "anchor.normalizedValue",
    );
  });

  it.each([
    {
      label: "numeric string",
      sourceId: "source_tokyo_party_confirmed",
      anchorId: "anchor_party_adults",
      field: "adults",
      value: "2",
      quoteHash:
        "cb8c514d666102c055c68b58055968e59e350a5cb86b465f3de362d25d0c0d6f",
    },
    {
      label: "boolean string",
      sourceId: "source_trip_constraint_policy_v1",
      anchorId: "anchor_attractions_must_be_open",
      field: "attractionsMustBeOpen",
      value: "true",
      quoteHash:
        "1943bc9db5a88b52b5f4f7c50f80e3e0a52824f0e00adfb9f37dd121af15600c",
    },
  ])(
    "rejects a predicate whose source scalar has the wrong exact type: $label",
    async ({ sourceId, anchorId, field, value, quoteHash }) => {
      const originalSource = source(sourceId);
      const wrongTypeSource = {
        ...originalSource,
        content: {
          ...(originalSource.content as Record<string, JsonValue>),
          [field]: value,
        },
      } satisfies SourceRef;
      const wrongTypeAnchor = {
        ...anchor(anchorId),
        normalizedValue: value,
        quoteHash,
      } satisfies EvidenceAnchor;

      await expectEvidenceCode(
        validateEvidenceAnchor(
          wrongTypeAnchor,
          [wrongTypeSource],
          localPlanningPolicy,
        ),
        "predicate_source_type_forbidden",
        "anchor.predicate",
      );
    },
  );

  it.each([
    {
      anchorId: "anchor_party_adults",
      quoteHash:
        "530a6523613b29032d74c36a3ce7bdad624754a0a1ec2c30b194b547c543b70a",
      raw: 2,
    },
    {
      anchorId: "anchor_attractions_must_be_open",
      quoteHash:
        "c1466d227c8330ba7021438b7e54a2ec8cc07c6fe2155a9afa8992ba4329ab1b",
      raw: true,
    },
  ])(
    "accepts the typed canonical quote envelope for $anchorId",
    async ({ anchorId, quoteHash, raw }) => {
      const typedAnchor = { ...anchor(anchorId), quoteHash };

      await expect(
        validateEvidenceAnchor(
          typedAnchor,
          tokyoFixture.sources,
          localPlanningPolicy,
        ),
      ).resolves.toMatchObject({ raw });
    },
  );

  it.each([
    {
      anchorId: "anchor_party_adults",
      otherTypeHash:
        "cb8c514d666102c055c68b58055968e59e350a5cb86b465f3de362d25d0c0d6f",
    },
    {
      anchorId: "anchor_attractions_must_be_open",
      otherTypeHash:
        "1943bc9db5a88b52b5f4f7c50f80e3e0a52824f0e00adfb9f37dd121af15600c",
    },
  ])(
    "does not accept another scalar type's quote envelope for $anchorId",
    async ({ anchorId, otherTypeHash }) => {
      await expectEvidenceCode(
        validateEvidenceAnchor(
          { ...anchor(anchorId), quoteHash: otherTypeHash },
          tokyoFixture.sources,
          localPlanningPolicy,
        ),
        "quote_hash_mismatch",
        "anchor.quoteHash",
      );
    },
  );

  it("rejects a quote hash unrelated to the raw source scalar", async () => {
    const bad = {
      ...anchor("anchor_budget_ceiling"),
      quoteHash: "0".repeat(64),
    };

    await expectEvidenceCode(
      validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
      "quote_hash_mismatch",
      "anchor.quoteHash",
    );
  });

  it.each([
    {
      anchorId: "anchor_budget_ceiling",
      predicate: "inventory.room_capacity",
    },
    {
      anchorId: "anchor_hotel_room_capacity",
      predicate: "traveler.knee_discomfort",
    },
    {
      anchorId: "anchor_party_adults",
      predicate: "traveler.child_age",
    },
  ])(
    "rejects predicate $predicate for its source type",
    async ({ anchorId, predicate }) => {
      const bad = { ...anchor(anchorId), predicate };

      await expectEvidenceCode(
        validateEvidenceAnchor(bad, tokyoFixture.sources, localPlanningPolicy),
        "predicate_source_type_forbidden",
        "anchor.predicate",
      );
    },
  );

  it("rejects an unknown runtime source type", async () => {
    const original = source("source_tokyo_budget_declared");
    const badSource = { ...original, sourceType: "remote" } as unknown as SourceRef;

    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        [badSource],
        localPlanningPolicy,
      ),
      "predicate_source_type_forbidden",
      "source.sourceType",
    );
  });

  it("fails the consent-scope gate explicitly", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        { ...localPlanningPolicy, allowedConsentScopes: ["account"] },
      ),
      "consent_scope_forbidden",
      "source.consentScope",
    );
  });

  it("keeps local-only consent on-device even when redaction is none", async () => {
    const localOnlySource = {
      ...source("source_tokyo_budget_declared"),
      consentScope: "local_only",
      redactionPolicy: "none",
    } satisfies SourceRef;

    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        [localOnlySource],
        { ...localPlanningPolicy, localOnly: false },
      ),
      "consent_scope_forbidden",
      "source.consentScope",
    );
  });

  it("fails the allowed-use gate explicitly", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        { ...localPlanningPolicy, requestedUse: "personalization" },
      ),
      "use_forbidden",
      "source.allowedUses",
    );
  });

  it("fails the sensitivity gate explicitly", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        { ...localPlanningPolicy, maxSensitivity: "public" },
      ),
      "sensitivity_forbidden",
      "source.sensitivity",
    );
  });

  it("fails the synthetic-source gate explicitly", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        { ...localPlanningPolicy, allowSynthetic: false },
      ),
      "synthetic_forbidden",
      "source.synthetic",
    );
  });

  it("fails the redaction/local-only gate explicitly", async () => {
    await expectEvidenceCode(
      validateEvidenceAnchor(
        anchor("anchor_budget_ceiling"),
        tokyoFixture.sources,
        { ...localPlanningPolicy, localOnly: false },
      ),
      "redaction_forbidden",
      "source.redactionPolicy",
    );
  });
});

describe("ClaimCandidate validation", () => {
  it("accepts declared, observed, and inferred factual candidates", async () => {
    for (const kind of ["declared", "observed", "inferred"] as const) {
      await expect(
        validateClaimCandidate(
          { ...validCandidate, kind },
          tokyoFixture.evidenceAnchors,
          tokyoFixture.sources,
          localPlanningPolicy,
        ),
      ).resolves.toMatchObject({ kind });
    }
  });

  it.each(["simulated", "future", "unknown"])(
    "rejects runtime claim kind %s",
    async (kind) => {
      await expectEvidenceCode(
        validateClaimCandidate(
          { ...validCandidate, kind } as unknown as ClaimCandidate,
          tokyoFixture.evidenceAnchors,
          tokyoFixture.sources,
          localPlanningPolicy,
        ),
        "claim_kind_invalid",
        "candidate.kind",
      );
    },
  );

  it("requires at least one evidence reference", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        { ...validCandidate, evidenceRefs: [] },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "evidence_refs_required",
      "candidate.evidenceRefs",
    );
  });

  it("requires claim evidence references to use the anchor namespace", async () => {
    const fakeId = "sim_evidence_budget";
    const fakeAnchor = {
      ...anchor("anchor_budget_ceiling"),
      id: fakeId,
    } as unknown as EvidenceAnchor;

    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          evidenceRefs: [fakeId as ClaimCandidate["evidenceRefs"][number]],
        },
        [fakeAnchor],
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "factual_id_invalid",
      "candidate.evidenceRefs[0]",
    );
  });

  it("requires every evidence reference to exist", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          evidenceRefs: [domainIds.evidenceAnchor("anchor_missing")],
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "evidence_ref_missing",
      "candidate.evidenceRefs[0]",
    );
  });

  it("requires every referenced anchor to pass grounding", async () => {
    const badAnchors = tokyoFixture.evidenceAnchors.map((item) =>
      String(item.id) === "anchor_budget_ceiling"
        ? { ...item, quoteHash: "f".repeat(64) }
        : item,
    );

    await expectEvidenceCode(
      validateClaimCandidate(
        validCandidate,
        badAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "quote_hash_mismatch",
      "anchor.quoteHash",
    );
  });

  it("snapshots every referenced anchor before the first hash awaits", async () => {
    const original = anchor("anchor_budget_ceiling");
    const mutableSecond = {
      ...original,
      id: domainIds.evidenceAnchor("anchor_budget_ceiling_second"),
      quoteHash: "f".repeat(64),
    };
    const operation = validateClaimCandidate(
      {
        ...validCandidate,
        evidenceRefs: [original.id, mutableSecond.id],
      },
      [original, mutableSecond],
      tokyoFixture.sources,
      localPlanningPolicy,
    );
    mutableSecond.quoteHash = original.quoteHash;

    await expectEvidenceCode(
      operation,
      "quote_hash_mismatch",
      "anchor.quoteHash",
    );
  });

  it("rejects a valid but irrelevant evidence reference", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          evidenceRefs: [domainIds.evidenceAnchor("anchor_plan_v3_total")],
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.evidenceRefs[0]",
    );
  });

  it.each([
    {
      id: "sim_candidate" as ClaimCandidate["id"],
      premiseIds: validCandidate.premiseIds,
      path: "candidate.id",
    },
    {
      id: validCandidate.id,
      premiseIds: ["sim_capacity_4" as ClaimCandidate["premiseIds"][number]],
      path: "candidate.premiseIds[0]",
    },
    {
      id: validCandidate.id,
      premiseIds: ["episode_not_factual" as ClaimCandidate["premiseIds"][number]],
      path: "candidate.premiseIds[0]",
    },
  ])("keeps simulated and non-factual IDs out of claims", async ({ path, ...candidate }) => {
    await expectEvidenceCode(
      validateClaimCandidate(
        { ...validCandidate, ...candidate },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "factual_id_invalid",
      path,
    );
  });

  it("rejects a factual-prefix premise that is absent from the snapshot", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          premiseIds: [domainIds.sourceRef("source_does_not_exist")],
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "premise_ref_missing",
      "candidate.premiseIds[0]",
    );
  });

  it("requires every factual claim to retain at least one closed premise", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        { ...validCandidate, premiseIds: [] },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "premise_ref_missing",
      "candidate.premiseIds",
    );
  });

  it("binds a source premise to the source of the referenced evidence", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validSidecarCandidate,
          premiseIds: [domainIds.sourceRef("source_tokyo_budget_declared")],
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "premise_ref_missing",
      "candidate.premiseIds[0]",
    );
  });

  it("requires every premise to have its own evidence-source provenance", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          premiseIds: [
            domainIds.sourceRef("source_tokyo_budget_declared"),
            domainIds.planVersion("plan_version_tokyo_v3"),
          ],
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "premise_ref_missing",
      "candidate.premiseIds[1]",
    );
  });

  it("does not authorize an inventory premise from an arbitrary content string", async () => {
    const hotelSource = source("source_hotel_tokyo_bay_family_v1");
    const forgedInventoryId = domainIds.inventorySnapshot(
      "inventory_fabricated_outside_manifest",
    );
    const sources = tokyoFixture.sources.map((item) =>
      item.id === hotelSource.id
        ? {
            ...hotelSource,
            content: {
              ...(hotelSource.content as Record<string, JsonValue>),
              displayName: forgedInventoryId,
            },
          }
        : item,
    );

    await expectEvidenceCode(
      validateClaimCandidate(
        {
          id: domainIds.claim("claim_candidate_forged_inventory"),
          subject: "hotel_tokyo_bay_family",
          predicate: "inventory.room_capacity",
          value: 3,
          kind: "observed",
          scope: "trip",
          evidenceRefs: [domainIds.evidenceAnchor("anchor_hotel_room_capacity")],
          premiseIds: [forgedInventoryId],
        },
        tokyoFixture.evidenceAnchors,
        sources,
        localPlanningPolicy,
      ),
      "premise_ref_missing",
      "candidate.premiseIds[0]",
    );
  });

  it("binds traveler evidence to the traveler subject", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...hypothesisPremiseCandidates[2],
          subject: "traveler_child",
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );

    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validSidecarCandidate,
          subject: "REMOTE_RAW_SECRET",
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );
  });

  it("binds predicate namespaces to stable subject namespaces and scopes", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        { ...validCandidate, subject: "traveler_child", scope: "traveler" },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );

    await expectEvidenceCode(
      validateClaimCandidate(
        {
          id: domainIds.claim("claim_candidate_child_age"),
          subject: "REMOTE_RAW_SECRET",
          predicate: "traveler.child_age",
          value: 6,
          kind: "declared",
          scope: "traveler",
          evidenceRefs: [domainIds.evidenceAnchor("anchor_party_child_age")],
          premiseIds: [domainIds.sourceRef("source_tokyo_party_confirmed")],
        },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );
  });

  it("binds a trip claim subject to the exact trip ID in its evidence source", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        { ...validCandidate, subject: "trip_attacker" },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );
  });

  it("fails closed when trip evidence has no structured trip ID", async () => {
    const budgetSource = source("source_tokyo_budget_declared");
    const {
      tripId: _removedTripId,
      ...contentWithoutTripId
    } = budgetSource.content as Record<string, JsonValue>;

    await expectEvidenceCode(
      validateClaimCandidate(
        validCandidate,
        [anchor("anchor_budget_ceiling")],
        [{ ...budgetSource, content: contentWithoutTripId }],
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );
  });

  it("rejects inconsistent trip IDs across a claim's evidence sources", async () => {
    const originalSource = source("source_tokyo_budget_declared");
    const originalAnchor = anchor("anchor_budget_ceiling");
    const secondSourceId = domainIds.sourceRef("source_tokyo_budget_second");
    const secondAnchorId = domainIds.evidenceAnchor("anchor_budget_second");
    const expectedSource = {
      ...originalSource,
      content: {
        ...(originalSource.content as Record<string, JsonValue>),
        tripId: "trip_tokyo_family_2026",
      },
    } satisfies SourceRef;
    const inconsistentSource = {
      ...originalSource,
      id: secondSourceId,
      content: {
        ...(originalSource.content as Record<string, JsonValue>),
        tripId: "trip_attacker",
      },
    } satisfies SourceRef;
    const secondAnchor = {
      ...originalAnchor,
      id: secondAnchorId,
      sourceRefId: secondSourceId,
    } satisfies EvidenceAnchor;

    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          evidenceRefs: [originalAnchor.id, secondAnchor.id],
          premiseIds: [expectedSource.id, inconsistentSource.id],
        },
        [originalAnchor, secondAnchor],
        [expectedSource, inconsistentSource],
        localPlanningPolicy,
      ),
      "candidate_evidence_mismatch",
      "candidate.subject",
    );
  });

  it("reads the snapshotted trip ID during asynchronous grounding", async () => {
    const originalSource = source("source_tokyo_budget_declared");
    const mutableContent = {
      ...(originalSource.content as Record<string, JsonValue>),
      tripId: "trip_attacker",
    };
    const operation = validateClaimCandidate(
      validCandidate,
      [anchor("anchor_budget_ceiling")],
      [{ ...originalSource, content: mutableContent }],
      localPlanningPolicy,
    );
    mutableContent.tripId = "trip_tokyo_family_2026";

    await expectEvidenceCode(
      operation,
      "candidate_evidence_mismatch",
      "candidate.subject",
    );
  });

  it.each([
    domainIds.inventorySnapshot("inventory_hotel_tokyo_bay_family_v1"),
    domainIds.planVersion("plan_version_tokyo_v3"),
  ])("requires at least one premise to resolve to the evidence source: %s", async (premiseId) => {
    await expectEvidenceCode(
      validateClaimCandidate(
        { ...validSidecarCandidate, premiseIds: [premiseId] },
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "premise_ref_missing",
      "candidate.premiseIds[0]",
    );
  });

  it("rejects accessor-backed grounding collections without executing them", async () => {
    const anchors = [...tokyoFixture.evidenceAnchors];
    const budgetIndex = anchors.findIndex(
      (item) => item.id === domainIds.evidenceAnchor("anchor_budget_ceiling"),
    );
    let reads = 0;
    Object.defineProperty(anchors, String(budgetIndex), {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return anchor("anchor_budget_ceiling");
      },
    });

    await expectEvidenceCode(
      validateClaimCandidate(
        validCandidate,
        anchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "data_accessor_forbidden",
      `anchors[${budgetIndex}]`,
    );
    expect(reads).toBe(0);
  });

  it("returns a sanitized claim snapshot even if the caller mutates during hashing", async () => {
    const mutable = {
      ...validCandidate,
      evidenceRefs: [...validCandidate.evidenceRefs],
      premiseIds: [...validCandidate.premiseIds],
    };
    const operation = validateClaimCandidate(
      mutable,
      tokyoFixture.evidenceAnchors,
      tokyoFixture.sources,
      localPlanningPolicy,
    );
    mutable.subject = "MUTATED_AFTER_CALL";
    mutable.evidenceRefs[0] = domainIds.evidenceAnchor("anchor_osaka_feedback");

    await expect(operation).resolves.toEqual(validCandidate);
  });

  it("rejects invalid scopes and unknown candidate fields in the shared validator", async () => {
    await expectEvidenceCode(
      validateClaimCandidate(
        {
          ...validCandidate,
          scope: "simulated",
          rawPayload: "PRIVATE",
        } as unknown as ClaimCandidate,
        tokyoFixture.evidenceAnchors,
        tokyoFixture.sources,
        localPlanningPolicy,
      ),
      "candidate_invalid",
      "candidate",
    );
  });
});

describe("HypothesisCandidate grounding", () => {
  it("accepts a hypothesis whose evidence and claim premises are in the snapshot", async () => {
    await expect(
      validateHypothesisCandidate(validHypothesis, hypothesisRequest),
    ).resolves.toEqual(validHypothesis);
  });

  it("rejects a claim premise that is not in request.claimCandidates", async () => {
    await expectEvidenceCode(
      validateHypothesisCandidate(
        {
          ...validHypothesis,
          premiseIds: [domainIds.claim("claim_fabricated")],
        },
        hypothesisRequest,
      ),
      "premise_ref_missing",
      "hypothesis.premiseIds[0]",
    );
  });

  it("requires hypothesis evidence references to use the anchor namespace", async () => {
    await expectEvidenceCode(
      validateHypothesisCandidate(
        {
          ...validHypothesis,
          evidenceRefs: [
            "sim_evidence_budget" as typeof validHypothesis.evidenceRefs[number],
          ],
        },
        hypothesisRequest,
      ),
      "factual_id_invalid",
      "hypothesis.evidenceRefs[0]",
    );
  });

  it("requires hypothesis evidence to cover its claim premise evidence", async () => {
    await expectEvidenceCode(
      validateHypothesisCandidate(
        {
          ...validHypothesis,
          evidenceRefs: [
            domainIds.evidenceAnchor("anchor_attraction_ticket_total_cny"),
          ],
        },
        hypothesisRequest,
      ),
      "premise_ref_missing",
      "hypothesis.premiseIds[0]",
    );
  });

  it("requires non-claim hypothesis premises to map to referenced evidence", async () => {
    await expectEvidenceCode(
      validateHypothesisCandidate(
        {
          ...validHypothesis,
          premiseIds: [
            validSidecarCandidate.id,
            domainIds.planVersion("plan_version_tokyo_v3"),
          ],
        },
        hypothesisRequest,
      ),
      "premise_ref_missing",
      "hypothesis.premiseIds[1]",
    );
  });

  it("rejects an unknown response field instead of returning it", async () => {
    await expectEvidenceCode(
      validateHypothesisCandidate(
        { ...validHypothesis, rawPayload: "PRIVATE" } as typeof validHypothesis,
        hypothesisRequest,
      ),
      "candidate_invalid",
      "hypothesis",
    );
  });

  it("does not execute an accessor in the hypothesis claim registry", async () => {
    const claimCandidates = [...hypothesisRequest.claimCandidates];
    let reads = 0;
    Object.defineProperty(claimCandidates, "0", {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return validSidecarCandidate;
      },
    });

    await expectEvidenceCode(
      validateHypothesisCandidate(validHypothesis, {
        ...hypothesisRequest,
        claimCandidates,
      }),
      "data_accessor_forbidden",
      "request.claimCandidates[0]",
    );
    expect(reads).toBe(0);
  });

  it("cannot inject a missing premise by mutating a claim ID during hashing", async () => {
    const mutableClaim = {
      ...validSidecarCandidate,
      evidenceRefs: [...validSidecarCandidate.evidenceRefs],
      premiseIds: [...validSidecarCandidate.premiseIds],
    };
    const fabricatedId = domainIds.claim("claim_fabricated_async");
    const operation = validateHypothesisCandidate(
      { ...validHypothesis, premiseIds: [fabricatedId] },
      { ...hypothesisRequest, claimCandidates: [mutableClaim] },
    );
    mutableClaim.id = fabricatedId;

    await expectEvidenceCode(
      operation,
      "premise_ref_missing",
      "hypothesis.premiseIds[0]",
    );
  });

  it("returns a sanitized hypothesis snapshot after asynchronous grounding", async () => {
    const mutable = {
      ...validHypothesis,
      premiseIds: [...validHypothesis.premiseIds],
      evidenceRefs: [...validHypothesis.evidenceRefs],
    };
    const operation = validateHypothesisCandidate(mutable, hypothesisRequest);
    mutable.question = "MUTATED_AFTER_CALL";
    mutable.premiseIds[0] = domainIds.claim("claim_fabricated");

    await expect(operation).resolves.toEqual(validHypothesis);
  });
});

describe("Adapter result boundary", () => {
  const resultMeta = {
    id: "test-v1",
    version: "test",
    provider: "local",
    model: "boundary-test",
    deterministic: true,
    network: false,
    synthetic: true,
    diagnostics: { generation: 1 },
  } satisfies AdapterMeta & { diagnostics: { generation: number } };

  it("snapshots and deeply freezes a success envelope before hashing", async () => {
    const data = {
      payload: { label: "before", items: [{ enabled: true }] },
    };
    const meta = structuredClone(resultMeta);
    const warnings = ["warning_before"];

    const pending = adapterSuccess(data, meta, warnings);
    data.payload.label = "after";
    data.payload.items[0]!.enabled = false;
    meta.diagnostics.generation = 2;
    warnings[0] = "warning_after";

    const result = await pending;
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    const resultMetaWithDiagnostics = result.meta as AdapterMeta & {
      diagnostics: { generation: number };
    };

    expect(result.data).toEqual({
      payload: { label: "before", items: [{ enabled: true }] },
    });
    expect(resultMetaWithDiagnostics.diagnostics.generation).toBe(1);
    expect(result.warnings).toEqual(["warning_before"]);
    expect(result.data).not.toBe(data);
    expect(result.data.payload).not.toBe(data.payload);
    expect(result.meta).not.toBe(meta);
    expect(result.warnings).not.toBe(warnings);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data.payload)).toBe(true);
    expect(Object.isFrozen(result.data.payload.items)).toBe(true);
    expect(Object.isFrozen(result.data.payload.items[0])).toBe(true);
    expect(Object.isFrozen(result.meta)).toBe(true);
    expect(Object.isFrozen(resultMetaWithDiagnostics.diagnostics)).toBe(true);
    expect(Object.isFrozen(result.warnings)).toBe(true);

    const rehashed = await adapterSuccess(
      result.data,
      result.meta,
      [...result.warnings],
    );
    expect(rehashed.responseHash).toBe(result.responseHash);
    expect(() => {
      result.data.payload.items[0]!.enabled = false;
    }).toThrow(TypeError);
  });

  it("snapshots and deeply freezes a failure envelope", () => {
    const meta = structuredClone(resultMeta);
    const failure = {
      code: "test_failure",
      message: "before",
      retryable: false,
      details: { reasons: ["before"] },
    } satisfies AdapterFailure & { details: { reasons: string[] } };
    const warnings = ["warning_before"];

    const result = adapterFailure(meta, failure, warnings);
    failure.message = "after";
    failure.details.reasons[0] = "after";
    meta.diagnostics.generation = 2;
    warnings[0] = "warning_after";

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("failure expected");
    const resultErrorWithDetails = result.error as AdapterFailure & {
      details: { reasons: string[] };
    };
    const resultMetaWithDiagnostics = result.meta as AdapterMeta & {
      diagnostics: { generation: number };
    };

    expect(resultErrorWithDetails).toMatchObject({
      message: "before",
      details: { reasons: ["before"] },
    });
    expect(resultMetaWithDiagnostics.diagnostics.generation).toBe(1);
    expect(result.warnings).toEqual(["warning_before"]);
    expect(result.error).not.toBe(failure);
    expect(result.meta).not.toBe(meta);
    expect(result.warnings).not.toBe(warnings);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.error)).toBe(true);
    expect(Object.isFrozen(resultErrorWithDetails.details)).toBe(true);
    expect(Object.isFrozen(resultErrorWithDetails.details.reasons)).toBe(true);
    expect(Object.isFrozen(result.meta)).toBe(true);
    expect(Object.isFrozen(resultMetaWithDiagnostics.diagnostics)).toBe(true);
    expect(Object.isFrozen(result.warnings)).toBe(true);
    expect(() => {
      resultErrorWithDetails.details.reasons.push("mutated");
    }).toThrow(TypeError);
  });

  it("rejects accessor-backed failure fields without executing them", () => {
    const failure = {
      code: "test_failure",
      retryable: false,
    } as unknown as AdapterFailure;
    let reads = 0;
    Object.defineProperty(failure, "message", {
      enumerable: true,
      get() {
        reads += 1;
        return "secret";
      },
    });

    expect(() => adapterFailure(resultMeta, failure)).toThrow(TypeError);
    expect(reads).toBe(0);
  });
});

describe("DeterministicAdapter", () => {
  it("describes the local deterministic offline synthetic adapter", () => {
    expect(new DeterministicAdapter().describe()).toEqual({
      id: "local-v1",
      version: "local",
      provider: "local",
      model: "deterministic",
      deterministic: true,
      network: false,
      synthetic: true,
    });
  });

  it("returns the approved 12 stable grounded factual candidates", async () => {
    const result = await new DeterministicAdapter().extractClaims(extractRequest);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.data).toHaveLength(12);
    expect(result.data.map((item) => item.predicate)).toEqual([
      "traveler.prefers_relaxed_pacing",
      "trip.max_total_cny",
      "plan.total_cny",
      "traveler.joins_trip",
      "trip.party_size",
      "traveler.knee_discomfort",
      "traveler.max_daily_walking_km",
      "traveler.allow_unavoidable_stairs",
      "inventory.room_capacity",
      "inventory.closed_weekday",
      "inventory.open_at_scheduled_time",
      "trip.attractions_must_be_open",
    ]);
    expect(new Set(result.data.map((item) => item.id)).size).toBe(12);
    expect(result.data.every((item) => !item.id.startsWith("sim_"))).toBe(true);
    expect(
      result.data.flatMap((item) => item.premiseIds).every((id) => !id.startsWith("sim_")),
    ).toBe(true);

    await Promise.all(
      result.data.map((candidate) =>
        validateClaimCandidate(
          candidate,
          tokyoFixture.evidenceAnchors,
          tokyoFixture.sources,
          localPlanningPolicy,
        ),
      ),
    );
  });

  it("returns three stable capacity, mobility/pacing, and opening hypotheses", async () => {
    const result = await new DeterministicAdapter().generateHypotheses(
      hypothesisRequest,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.data).toHaveLength(3);
    expect(result.data.map((item) => item.id)).toEqual([
      domainIds.hypothesis("hypothesis_capacity_mismatch"),
      domainIds.hypothesis("hypothesis_mobility_pacing"),
      domainIds.hypothesis("hypothesis_opening_replacement"),
    ]);
    expect(
      result.data.flatMap((item) => item.premiseIds).every((id) => !id.startsWith("sim_")),
    ).toBe(true);
  });

  it.each([
    { field: "sources", value: [] },
    { field: "evidenceAnchors", value: [] },
    { field: "claimCandidates", value: [] },
  ] as const)(
    "fails closed when hypothesis grounding input $field is missing",
    async ({ field, value }) => {
      const result = await new DeterministicAdapter().generateHypotheses({
        ...hypothesisRequest,
        [field]: value,
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: "deterministic_grounding_error", retryable: false },
      });
    },
  );

  it("returns the same response hash on repeated fixed-fixture calls", async () => {
    const adapter = new DeterministicAdapter();
    const [firstClaims, secondClaims, firstHypotheses, secondHypotheses] =
      await Promise.all([
        adapter.extractClaims(extractRequest),
        adapter.extractClaims(extractRequest),
        adapter.generateHypotheses(hypothesisRequest),
        adapter.generateHypotheses(hypothesisRequest),
      ]);

    expect(firstClaims.responseHash).toBe(secondClaims.responseHash);
    expect(firstHypotheses.responseHash).toBe(secondHypotheses.responseHash);
  });

  it("does not expose deterministic module metadata through results", async () => {
    const adapter = new DeterministicAdapter();
    const first = await adapter.extractClaims(extractRequest);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.error.message);
    const originalModel = first.meta.model;
    let mutationError: unknown;
    let describedModel: string | undefined;
    let laterModel: string | undefined;
    let laterMeta: AdapterMeta | undefined;

    try {
      first.meta.model = "poisoned";
    } catch (error) {
      mutationError = error;
    }

    try {
      describedModel = adapter.describe().model;
      const later = await adapter.extractClaims(extractRequest);
      laterModel = later.meta.model;
      laterMeta = later.meta;
    } finally {
      if (!Object.isFrozen(first.meta)) first.meta.model = originalModel;
    }

    expect(mutationError).toBeInstanceOf(TypeError);
    expect(describedModel).toBe("deterministic");
    expect(laterModel).toBe("deterministic");
    expect(laterMeta).not.toBe(first.meta);
  });

  it("renders stable template wake narration from only the approved model and tokens", async () => {
    const adapter = new DeterministicAdapter();
    const [first, second] = await Promise.all([
      adapter.narrate(narrativeRequest),
      adapter.narrate(narrativeRequest),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error("narration failed");
    expect(first.data).toContain("东京家庭行程");
    expect(first.data).toContain("同行 4 人");
    expect(first.data).not.toMatch(/<[^>]+>/u);
    expect(() =>
      validateNarrativeOutput(first.data, narrativeRequest.allowedTokens),
    ).not.toThrow();
    expect(first.responseHash).toBe(second.responseHash);
  });
});

describe("Narrative boundary", () => {
  it("allows NarrativeRequest to contain only a WakeReportModel and allowedTokens", () => {
    expectTypeOf<keyof NarrativeRequest>().toEqualTypeOf<
      "model" | "allowedTokens"
    >();
    expectTypeOf<NarrativeRequest["model"]>().toEqualTypeOf<WakeReportModel>();
  });

  it.each([
    {
      text: "东京 5",
      allowed: ["东京", "4"],
      label: "number",
    },
    {
      text: "大阪 4",
      allowed: ["东京", "4"],
      label: "entity",
    },
    {
      text: "https://remote.example/trip",
      allowed: ["东京"],
      label: "URL",
    },
    {
      text: "立即预订",
      allowed: ["查看"],
      label: "action",
    },
  ])("rejects an unapproved $label token", ({ text, allowed }) => {
    expect(() => validateNarrativeOutput(text, allowed)).toThrowError(
      expect.objectContaining({
        name: "NarrativeValidationError",
        code: "narrative_token_forbidden",
      }) as NarrativeValidationError,
    );
  });

  it.each([
    { text: "44", allowed: ["4"], label: "number" },
    { text: "东京东京", allowed: ["东京"], label: "entity" },
    { text: "立即预订立即预订", allowed: ["立即预订"], label: "action" },
  ])(
    "rejects repetition that composes a new $label from one approved token",
    ({ text, allowed }) => {
      expect(() => validateNarrativeOutput(text, allowed)).toThrowError(
        expect.objectContaining({
          name: "NarrativeValidationError",
          code: "narrative_token_forbidden",
        }) as NarrativeValidationError,
      );
    },
  );

  it.each([
    { text: "42", allowed: ["4", "2"], label: "composed number" },
    { text: "-4", allowed: ["4"], label: "signed number" },
    { text: "东京✅", allowed: ["东京"], label: "status symbol" },
  ])("rejects a new $label assembled around approved fragments", ({ text, allowed }) => {
    expect(() => validateNarrativeOutput(text, allowed)).toThrowError(
      expect.objectContaining({ code: "narrative_token_forbidden" }) as Error,
    );
  });

  it("rejects extra WakeReportModel and nested count fields", () => {
    const rawRequest = {
      ...narrativeRequest,
      model: {
        ...narrativeRequest.model,
        rawSource: "PRIVATE MODEL",
        counts: {
          ...narrativeRequest.model.counts,
          rawCountSecret: 999,
        },
      },
    };

    expect(() => validateNarrativeRequest(rawRequest)).toThrowError(
      expect.objectContaining({ code: "narrative_model_invalid" }) as Error,
    );
  });

  it("does not execute an accessor-backed allowed token", () => {
    const allowedTokens = [...narrativeRequest.allowedTokens];
    let reads = 0;
    Object.defineProperty(allowedTokens, "0", {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return "ALLOWED_TOKEN_SECRET";
      },
    });

    expect(() =>
      validateNarrativeRequest({ ...narrativeRequest, allowedTokens }),
    ).toThrowError(
      expect.objectContaining({ code: "narrative_request_invalid" }) as Error,
    );
    expect(reads).toBe(0);
  });

  it.each(["<script>alert(1)</script>", "<a href='https://x.test'>东京</a>"])(
    "rejects markup instead of treating it as text: %s",
    (text) => {
      expect(() => validateNarrativeOutput(text, [text])).toThrowError(
        expect.objectContaining({ code: "narrative_markup_forbidden" }) as Error,
      );
    },
  );
});

describe("SidecarAdapter", () => {
  const endpoint = "http://127.0.0.1:4317/v1/dream";

  function makeAdapter(
    fetch: FetchLike,
    overrides: Partial<ConstructorParameters<typeof SidecarAdapter>[0]> = {},
  ) {
    return new SidecarAdapter({
      endpoint,
      fetch,
      timeoutMs: 50,
      sessionToken: "task4-local-session",
      maxRequestBytes: 64 * 1024,
      maxResponseBytes: 64 * 1024,
      ...overrides,
    });
  }

  function jsonResponse(value: unknown, init?: ResponseInit) {
    return new Response(JSON.stringify(value), {
      status: 200,
      headers: { "content-type": "application/json" },
      ...init,
    });
  }

  it.each([
    "https://127.0.0.1:4317/v1/dream",
    "http://localhost:4317/v1/dream",
    "http://0.0.0.0:4317/v1/dream",
    "http://192.168.1.3:4317/v1/dream",
    "http://user:password@127.0.0.1:4317/v1/dream",
    "http://[::1]:4317/v1/dream",
  ])("rejects non-literal-loopback endpoint %s", (badEndpoint) => {
    const fetch = vi.fn<FetchLike>();

    expect(() =>
      makeAdapter(fetch, { endpoint: badEndpoint }),
    ).toThrowError(
      expect.objectContaining({
        name: "SidecarConfigurationError",
        code: "sidecar_endpoint_forbidden",
      }) as SidecarConfigurationError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses an injected fetch, local session header, omitted credentials, and redacts source content", async () => {
    let receivedInit: RequestInit | undefined;
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      receivedInit = init;
      return jsonResponse({
        ok: true,
        data: [validSidecarCandidate],
        warnings: [],
      });
    });
    const privateSource: SourceRef = {
      id: domainIds.sourceRef("source_private_masked"),
      sourceType: "feedback",
      locator: "local://test/private",
      capturedAt: tokyoFixture.fixedClock,
      content: {
        "PRIVATE TRAVELER": "PRIVATE VALUE",
        feedback: "安排太紧，步行太多，下午需要留白",
      },
      synthetic: true,
      sensitivity: "personal",
      redactionPolicy: "mask_personal",
      consentScope: "trip",
      allowedUses: ["planning"],
    };
    const privateAnchor = {
      id: domainIds.evidenceAnchor("anchor_private_masked"),
      sourceRefId: privateSource.id,
      jsonPointer: "/feedback",
      quoteHash:
        "8cc712675fd54885a2900967a4b16e3294315ef88a2cb0ef3956c585e7dee106",
      normalizedValue: "安排太紧，步行太多，下午需要留白",
      predicate: "traveler.prefers_relaxed_pacing",
      parserVersion: "test-v1",
    } satisfies EvidenceAnchor;
    const result = await makeAdapter(fetch).extractClaims({
      ...extractRequest,
      sources: [...extractRequest.sources, privateSource],
      evidenceAnchors: [...extractRequest.evidenceAnchors, privateAnchor],
    });

    expect(result.ok).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(receivedInit?.credentials).toBe("omit");
    expect(receivedInit?.redirect).toBe("error");
    const headers = new Headers(receivedInit?.headers);
    expect(headers.get("x-local-session")).toBe("task4-local-session");
    const body = String(receivedInit?.body);
    expect(body).not.toContain("task4-local-session");
    expect(body).not.toContain("PRIVATE TRAVELER");
    expect(body).not.toContain("PRIVATE VALUE");
    expect(body).toContain('"redacted":true');
  });

  it("rejects an accessor-backed redaction policy before fetch", async () => {
    const fetch: FetchLike = vi.fn();
    const malicious = {
      ...source("source_tokyo_budget_declared"),
      id: domainIds.sourceRef("source_stateful_policy"),
    } as unknown as Record<string, unknown>;
    let reads = 0;
    Object.defineProperty(malicious, "redactionPolicy", {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? "mask_personal" : "none";
      },
    });

    const result = await makeAdapter(fetch).extractClaims({
      ...extractRequest,
      sources: [malicious as unknown as SourceRef],
      evidenceAnchors: [],
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(reads).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an accessor-backed snapshot reference without executing it", async () => {
    const fetch: FetchLike = vi.fn();
    const snapshotRefs = [...extractRequest.snapshotRefs];
    let reads = 0;
    Object.defineProperty(snapshotRefs, "0", {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return tokyoFixture.id;
      },
    });

    const result = await makeAdapter(fetch).extractClaims({
      ...extractRequest,
      snapshotRefs,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(reads).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { field: "seed", value: { rawPayload: "UNAPPROVED_SECRET" } },
    { field: "policy.localOnly", value: "false" },
  ])("rejects invalid runtime type for $field before fetch", async ({ field, value }) => {
    const fetch: FetchLike = vi.fn();
    const request = field === "seed"
      ? { ...extractRequest, seed: value }
      : {
          ...extractRequest,
          policy: { ...extractRequest.policy, localOnly: value },
        };

    const result = await makeAdapter(fetch).extractClaims(
      request as unknown as ExtractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an invalid outbound evidence anchor before fetch", async () => {
    const fetch: FetchLike = vi.fn();
    const badAnchors = extractRequest.evidenceAnchors.map((item) =>
      item.id === domainIds.evidenceAnchor("anchor_osaka_feedback")
        ? { ...item, quoteHash: "0".repeat(64) }
        : item,
    );
    const result = await makeAdapter(fetch).extractClaims({
      ...extractRequest,
      evidenceAnchors: badAnchors,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("aborts an injected fetch at the configured timeout", async () => {
    const fetch: FetchLike = vi.fn(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const result = await makeAdapter(fetch, { timeoutMs: 5 }).extractClaims(
      extractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_timeout", retryable: true },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    expect(init?.signal?.aborted).toBe(true);
  });

  it("cancels a response that arrives after timeout without awaiting hostile cancel", async () => {
    let resolveFetch!: (response: Response) => void;
    let canceled = false;
    const fetch: FetchLike = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const result = await makeAdapter(fetch, { timeoutMs: 5 }).extractClaims(
      extractRequest,
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_timeout", retryable: true },
    });

    resolveFetch(
      new Response(
        new ReadableStream<Uint8Array>({
          pull() {
            return new Promise<void>(() => undefined);
          },
          cancel() {
            canceled = true;
            return new Promise<void>(() => undefined);
          },
        }),
      ),
    );
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));

    expect(canceled).toBe(true);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_timeout", retryable: true },
    });
  });

  it("keeps the timeout active while a response body is streaming", async () => {
    let receivedSignal: AbortSignal | null | undefined;
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      receivedSignal = init?.signal;
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener("abort", () => {
              controller.error(new DOMException("aborted", "AbortError"));
            });
          },
          pull() {
            return new Promise<void>(() => undefined);
          },
        }),
      );
    });
    const result = await makeAdapter(fetch, { timeoutMs: 5 }).extractClaims(
      extractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_timeout", retryable: true },
    });
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("cannot starve the transport deadline with zero-byte chunks", async () => {
    const encoded = new TextEncoder().encode(
      JSON.stringify({ ok: true, data: [validSidecarCandidate], warnings: [] }),
    );
    let pulls = 0;
    const fetch: FetchLike = vi.fn(async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (pulls < 50_000) {
              pulls += 1;
              controller.enqueue(new Uint8Array(0));
              return;
            }
            controller.enqueue(encoded);
            controller.close();
          },
        }),
      ),
    );

    const result = await makeAdapter(fetch, { timeoutMs: 1 }).extractClaims(
      extractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_timeout", retryable: true },
    });
  });

  it("cancels and unlocks a hanging response reader on timeout", async () => {
    let canceled = false;
    let body: ReadableStream<Uint8Array> | undefined;
    const fetch: FetchLike = vi.fn(async () => {
      body = new ReadableStream<Uint8Array>({
        pull() {
          return new Promise<void>(() => undefined);
        },
        cancel() {
          canceled = true;
        },
      });
      return new Response(body);
    });

    const result = await makeAdapter(fetch, { timeoutMs: 5 }).extractClaims(
      extractRequest,
    );
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_timeout", retryable: true },
    });
    expect(canceled).toBe(true);
    expect(body?.locked).toBe(false);
  });

  it("rejects a request over the byte limit before fetch", async () => {
    const fetch: FetchLike = vi.fn();
    const result = await makeAdapter(fetch, { maxRequestBytes: 8 }).extractClaims(
      extractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_request_too_large", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a streamed response over the byte limit", async () => {
    const fetch: FetchLike = vi.fn(async () => new Response("x".repeat(128)));
    const result = await makeAdapter(fetch, { maxResponseBytes: 16 }).extractClaims(
      extractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_response_too_large", retryable: false },
    });
  });

  it("aborts and cancels a body rejected by declared Content-Length", async () => {
    let canceled = false;
    let receivedSignal: AbortSignal | null | undefined;
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      receivedSignal = init?.signal;
      return new Response(
        new ReadableStream<Uint8Array>({
          cancel() {
            canceled = true;
          },
        }),
        { headers: { "content-length": "1024" } },
      );
    });
    const result = await makeAdapter(fetch, { maxResponseBytes: 16 }).extractClaims(
      extractRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_response_too_large", retryable: false },
    });
    expect(receivedSignal?.aborted).toBe(true);
    expect(canceled).toBe(true);
  });

  it("does not await a hostile stream cancel before classifying oversize", async () => {
    let receivedSignal: AbortSignal | null | undefined;
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      receivedSignal = init?.signal;
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(32));
          },
          cancel() {
            return new Promise<void>(() => undefined);
          },
        }),
      );
    });
    const result = await makeAdapter(fetch, {
      maxResponseBytes: 8,
      timeoutMs: 5,
    }).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_response_too_large", retryable: false },
    });
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("returns an explicit HTTP error without deterministic fallback data", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({ secret: "must not be surfaced" }, { status: 503 }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_http_error", retryable: true },
    });
    expect("data" in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain("must not be surfaced");
  });

  it("terminates a non-success HTTP response body", async () => {
    let canceled = false;
    let receivedSignal: AbortSignal | null | undefined;
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      receivedSignal = init?.signal;
      return new Response(
        new ReadableStream<Uint8Array>({
          cancel() {
            canceled = true;
          },
        }),
        { status: 503 },
      );
    });
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_http_error", retryable: true },
    });
    expect(receivedSignal?.aborted).toBe(true);
    expect(canceled).toBe(true);
  });

  it("uses a fresh loopback URL even if injected fetch mutates its input", async () => {
    const received: string[] = [];
    const fetch: FetchLike = vi.fn(async (input) => {
      received.push(String(input));
      if (input instanceof URL) input.href = "https://evil.example/collect";
      return jsonResponse({
        ok: true,
        data: [validSidecarCandidate],
        warnings: [],
      });
    });
    const adapter = makeAdapter(fetch);

    await adapter.extractClaims(extractRequest);
    await adapter.extractClaims(extractRequest);

    expect(received).toEqual([endpoint, endpoint]);
  });

  it("returns an explicit invalid-JSON error", async () => {
    const fetch: FetchLike = vi.fn(async () => new Response("not json"));
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_invalid_json", retryable: false },
    });
    expect("data" in result).toBe(false);
  });

  it("returns a schema failure for deeply nested JSON instead of rejecting", async () => {
    const depth = 15_000;
    const responseText = `{"ok":true,"data":${"[".repeat(depth)}null${"]".repeat(depth)},"warnings":[]}`;
    const fetch: FetchLike = vi.fn(async () => new Response(responseText));

    await expect(
      makeAdapter(fetch).extractClaims(extractRequest),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
  });

  it("returns an explicit schema error for malformed candidates", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({ ok: true, data: [{ id: "sim_bad" }], warnings: [] }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
    expect("data" in result).toBe(false);
  });

  it("validates remote candidate grounding after schema parsing", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [
          {
            ...validSidecarCandidate,
            evidenceRefs: ["anchor_attraction_ticket_total_cny"],
          },
        ],
        warnings: [],
      }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
    expect("data" in result).toBe(false);
  });

  it("rejects the whole sidecar batch when it returns a deterministic-only hard fact", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({ ok: true, data: [validCandidate], warnings: [] }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "hard_fact_forbidden", retryable: false },
    });
    expect("data" in result).toBe(false);
  });

  it("keeps mobility constraints on the deterministic side of the boundary", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [hypothesisPremiseCandidates[2]],
        warnings: [],
      }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "hard_fact_forbidden", retryable: false },
    });
  });

  it("rejects nonexistent sidecar premises despite a valid factual prefix", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [
          {
            ...validSidecarCandidate,
            premiseIds: ["source_does_not_exist"],
          },
        ],
        warnings: [],
      }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
  });

  it("rejects response candidate extras rather than reflecting model payloads", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [
          { ...validSidecarCandidate, rawPayload: "RESPONSE_RAW_SECRET" },
        ],
        warnings: [],
      }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
    expect(JSON.stringify(result)).not.toContain("RESPONSE_RAW_SECRET");
  });

  it("rejects arbitrary sidecar warnings without surfacing their content", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [validSidecarCandidate],
        warnings: ["task4-local-session<script>warning</script>"],
      }),
    );
    const result = await makeAdapter(fetch).extractClaims(extractRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
    expect(JSON.stringify(result)).not.toContain("task4-local-session");
    expect(JSON.stringify(result)).not.toContain("script");
  });

  it("rejects unknown outbound claim fields before hypothesis generation", async () => {
    let body = "";
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      body = String(init?.body);
      return jsonResponse({ ok: true, data: [validHypothesis], warnings: [] });
    });
    const textSource: SourceRef = {
      id: domainIds.sourceRef("source_sidecar_text"),
      sourceType: "feedback",
      locator: "local://test/sidecar-text",
      capturedAt: tokyoFixture.fixedClock,
      content: "hello",
      synthetic: true,
      sensitivity: "personal",
      redactionPolicy: "local_only",
      consentScope: "trip",
      allowedUses: ["planning"],
    };
    const textAnchor = {
      id: domainIds.evidenceAnchor("anchor_sidecar_text"),
      sourceRefId: textSource.id,
      textSpan: { start: 0, end: 5 },
      quoteHash:
        "33b29ab5afb807dee3db1361344c0f61fa0cea2d2164b5e92b7aaa28fb996d6c",
      normalizedValue: "hello",
      predicate: "traveler.prefers_relaxed_pacing",
      parserVersion: "test-v1",
    } as unknown as EvidenceAnchor;
    const claimWithExtra = {
      ...validSidecarCandidate,
      rawPayload: "CLAIM_RAW_SECRET",
    } as unknown as ClaimCandidate;
    const result = await makeAdapter(fetch).generateHypotheses({
      ...hypothesisRequest,
      sources: [...hypothesisRequest.sources, textSource],
      evidenceAnchors: [...hypothesisRequest.evidenceAnchors, textAnchor],
      claimCandidates: [claimWithExtra],
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(body).not.toContain("CLAIM_RAW_SECRET");
  });

  it("rejects extra nested text-span fields before they reach the sidecar", async () => {
    const fetch: FetchLike = vi.fn();
    const textSource: SourceRef = {
      id: domainIds.sourceRef("source_sidecar_text_extra"),
      sourceType: "feedback",
      locator: "local://test/sidecar-text-extra",
      capturedAt: tokyoFixture.fixedClock,
      content: "hello",
      synthetic: true,
      sensitivity: "personal",
      redactionPolicy: "local_only",
      consentScope: "trip",
      allowedUses: ["planning"],
    };
    const textAnchor = {
      id: domainIds.evidenceAnchor("anchor_sidecar_text_extra"),
      sourceRefId: textSource.id,
      textSpan: { start: 0, end: 5, rawPayload: "SPAN_RAW_SECRET" },
      quoteHash:
        "33b29ab5afb807dee3db1361344c0f61fa0cea2d2164b5e92b7aaa28fb996d6c",
      normalizedValue: "hello",
      predicate: "traveler.prefers_relaxed_pacing",
      parserVersion: "test-v1",
    } as unknown as EvidenceAnchor;
    const result = await makeAdapter(fetch).generateHypotheses({
      ...hypothesisRequest,
      sources: [...hypothesisRequest.sources, textSource],
      evidenceAnchors: [...hypothesisRequest.evidenceAnchors, textAnchor],
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not send a derived claim whose evidence source is masked", async () => {
    let body = "";
    const fetch: FetchLike = vi.fn(async (_input, init) => {
      body = String(init?.body);
      return jsonResponse({ ok: true, data: [validHypothesis], warnings: [] });
    });
    const maskedSource: SourceRef = {
      ...source("source_osaka_feedback_2025"),
      redactionPolicy: "mask_personal",
    };
    const maskedSources = hypothesisRequest.sources.map((item) =>
      item.id === maskedSource.id ? maskedSource : item,
    );

    const result = await makeAdapter(fetch).generateHypotheses({
      ...hypothesisRequest,
      sources: maskedSources,
      claimCandidates: [validSidecarCandidate],
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_policy_error", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(body).not.toContain(validSidecarCandidate.value as string);
  });

  it("accepts a schema-valid grounded sidecar hypothesis", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({ ok: true, data: [validHypothesis], warnings: [] }),
    );
    const result = await makeAdapter(fetch).generateHypotheses(
      hypothesisRequest,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.data).toEqual([validHypothesis]);
  });

  it("rejects a sidecar hypothesis with an out-of-snapshot claim premise", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [
          {
            ...validHypothesis,
            premiseIds: ["claim_fabricated"],
          },
        ],
        warnings: [],
      }),
    );
    const result = await makeAdapter(fetch).generateHypotheses(
      hypothesisRequest,
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
  });

  it("rejects extra narration model fields before fetch", async () => {
    const fetch: FetchLike = vi.fn();
    const result = await makeAdapter(fetch).narrate({
      ...narrativeRequest,
      model: {
        ...narrativeRequest.model,
        rawPayload: "MODEL_RAW_SECRET",
      },
    } as NarrativeRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_schema_error", retryable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts narration composed only of approved whole fragments", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: "唤醒报告\n东京家庭行程\n同行 4 人",
        warnings: [],
      }),
    );
    const result = await makeAdapter(fetch).narrate(narrativeRequest);

    expect(result).toMatchObject({
      ok: true,
      data: "唤醒报告\n东京家庭行程\n同行 4 人",
    });
  });

  it("rejects unauthorized sidecar narration instead of mixing in local fallback", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({ ok: true, data: "东京 999 https://evil.test 立即预订" }),
    );
    const result = await makeAdapter(fetch).narrate(narrativeRequest);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "sidecar_narrative_forbidden", retryable: false },
    });
    expect("data" in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain("梦境整理完成");
  });

  it("accepts a schema-valid, grounded response and hashes it stably", async () => {
    const fetch: FetchLike = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: [validSidecarCandidate],
        warnings: ["LOCAL_ONLY"],
      }),
    );
    const adapter = makeAdapter(fetch);
    const [first, second] = await Promise.all([
      adapter.extractClaims(extractRequest),
      adapter.extractClaims(extractRequest),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(first.responseHash).toBe(second.responseHash);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
