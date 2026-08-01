import type {
  ClaimId,
  ClaimKind,
  ClaimScope,
  ClaimStatus,
  ConstraintId,
  EpisodeId,
  EvidenceAnchor,
  FactualPremiseId,
  InventorySnapshotId,
  LabProjection,
  MemoryProposal,
  MemoryProposalStatus,
  PlanDayId,
  PlanPatchOperation,
  PlanVersionId,
  Proposal,
  ProposalReviewStatus,
  ReviewAction,
  ReviewActionKind,
  Scenario,
  ScenarioStatus,
  SimulationId,
  SourceRefId,
  TimeStatus,
} from "../domain/types";
import { createStableId, domainIds } from "../domain/types";
import { tokyoFixture } from "./tokyoFixture";

function canonicalizeFixtureValue(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("number must be finite");
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(canonicalizeFixtureValue).join(",")}]`;
  }

  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(
        ([key, item]) =>
          `${JSON.stringify(key)}:${canonicalizeFixtureValue(item)}`,
      )
      .join(",")}}`;
  }

  throw new TypeError("unsupported or undefined canonical value");
}

async function sha256FixtureValue(value: unknown): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalizeFixtureValue(value)),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function resolveFixtureAnchorValue(anchor: EvidenceAnchor): string | number | boolean {
  const source = tokyoFixture.sources.find(
    (item) => item.id === anchor.sourceRefId,
  );
  if (source === undefined) throw new Error(`missing source for ${anchor.id}`);

  let raw: unknown;
  if (anchor.jsonPointer !== undefined) {
    raw = source.content;
    const tokens = anchor.jsonPointer === ""
      ? []
      : anchor.jsonPointer
          .slice(1)
          .split("/")
          .map((token) => token.replace(/~1/gu, "/").replace(/~0/gu, "~"));
    for (const token of tokens) {
      if (Array.isArray(raw)) {
        raw = raw[Number(token)];
      } else if (raw !== null && typeof raw === "object") {
        raw = (raw as Record<string, unknown>)[token];
      } else {
        throw new Error(`invalid fixture pointer for ${anchor.id}`);
      }
    }
  } else {
    if (typeof source.content !== "string" || anchor.textSpan === undefined) {
      throw new Error(`text source required for ${anchor.id}`);
    }
    raw = source.content.slice(anchor.textSpan.start, anchor.textSpan.end);
  }

  if (
    typeof raw !== "string" &&
    typeof raw !== "number" &&
    typeof raw !== "boolean"
  ) {
    throw new Error(`scalar fixture value required for ${anchor.id}`);
  }
  return raw;
}

const proposalStatuses: ProposalReviewStatus[] = [
  "proposed",
  "editing",
  "validating",
  "ready",
  "accepted",
  "rejected",
  "deferred",
  "expired",
  "stale",
  "undone",
];

const scenarioStatuses: ScenarioStatus[] = [
  "candidate",
  "feasible",
  "not_feasible",
  "needs_refresh",
  "planning_only",
];

const memoryProposalStatuses: MemoryProposalStatus[] = [
  "needs_confirmation",
  "confirmed",
  "rejected",
  "deferred",
  "expired",
  "deleted",
  "undone",
];

const reviewCommon = {
  actor: "user" as const,
  occurredAt: "2026-09-01T21:45:00+08:00",
  idempotencyKey: "review-idempotency-key",
  deterministicForwardPatch: [],
  deterministicInversePatch: [],
};

const planReview = {
  ...reviewCommon,
  id: domainIds.reviewAction("review_accept_comfort_plan"),
  targetKind: "plan",
  action: "accept_plan",
  proposalId: domainIds.proposal("proposal_comfort_first"),
  planVersionId: domainIds.planVersion("plan_version_tokyo_v4_draft"),
} satisfies ReviewAction;

const memoryReview = {
  ...reviewCommon,
  id: domainIds.reviewAction("review_confirm_family_memory"),
  targetKind: "memory",
  action: "confirm_memory",
  memoryProposalId: domainIds.memoryProposal("memory_proposal_family_pacing"),
} satisfies ReviewAction;

const memoryUndo = {
  ...reviewCommon,
  id: domainIds.reviewAction("review_undo_family_memory"),
  targetKind: "memory",
  action: "undo",
  memoryProposalId: domainIds.memoryProposal("memory_proposal_family_pacing"),
  reversalOf: domainIds.reviewAction("review_confirm_family_memory"),
} satisfies ReviewAction;

describe("Tokyo family golden fixture", () => {
  it("contains the approved golden truth", () => {
    expect(tokyoFixture.episodes).toHaveLength(9);
    expect(tokyoFixture.plan.totalCny).toBe(18_250);
    expect(tokyoFixture.plan.days[1].walkingKm).toBe(11.8);
    expect(tokyoFixture.constraints.filter((item) => item.hard)).toHaveLength(5);
    expect(tokyoFixture.inventory.every((item) => item.synthetic)).toBe(true);
  });

  it("pins the deterministic run context and Plan V3 baseline", () => {
    expect(tokyoFixture).toMatchObject({
      id: "fixture_tokyo_family_v1",
      fixedClock: "2026-09-01T21:30:00+08:00",
      timezone: "Asia/Shanghai",
      seed: "tokyo-family-2026-v1",
      synthetic: true,
    });
    expect(tokyoFixture.plan).toMatchObject({
      id: "plan_version_tokyo_v3",
      version: 3,
      origin: "上海",
      destination: "东京",
      durationDays: 6,
      totalCny: 18_250,
      synthetic: true,
      accommodation: {
        inventoryEntityId: "hotel_tokyo_bay_family",
        roomCapacity: 3,
      },
    });
    expect(tokyoFixture.plan.travelers.map((traveler) => traveler.kind)).toEqual([
      "adult",
      "adult",
      "child",
    ]);
    expect(tokyoFixture.plan.travelers[2]).toMatchObject({ age: 6 });
    expect(tokyoFixture.plan.days[1]).toMatchObject({
      date: "2026-09-15",
      walkingKm: 11.8,
      unavoidableStairs: true,
    });
  });

  it("contains exactly the nine approved ledger episodes in stable order", () => {
    expect(tokyoFixture.episodes.map((episode) => episode.id)).toEqual([
      "episode_osaka_feedback_2025",
      "episode_tokyo_trip_created",
      "episode_tokyo_party_confirmed",
      "episode_tokyo_budget_declared",
      "episode_tokyo_plan_v3_saved",
      "episode_tokyo_grandma_joined",
      "episode_tokyo_grandma_knee_discomfort",
      "episode_tokyo_hotel_snapshot",
      "episode_tokyo_attraction_snapshot",
    ]);

    expect(tokyoFixture.episodes[0].payload).toMatchObject({
      topic: "osaka_trip_feedback",
      feedback: "安排太紧，步行太多，下午需要留白",
    });
    expect(tokyoFixture.episodes.map((episode) => episode.payload.topic)).toEqual([
      "osaka_trip_feedback",
      "tokyo_trip_created",
      "travel_party_confirmed",
      "budget_declared",
      "plan_v3_saved",
      "grandma_joined",
      "grandma_knee_discomfort",
      "hotel_capacity_snapshot",
      "attraction_opening_snapshot",
    ]);
  });

  it("derives every episode content hash from its canonical payload", async () => {
    for (const episode of tokyoFixture.episodes) {
      expect(episode.contentHash, `contentHash for ${episode.id}`).toBe(
        await sha256FixtureValue(episode.payload),
      );
    }
  });

  it("derives every evidence quote hash from a typed canonical scalar envelope", async () => {
    for (const anchor of tokyoFixture.evidenceAnchors) {
      const raw = resolveFixtureAnchorValue(anchor);
      expect(anchor.quoteHash, `quoteHash for ${anchor.id}`).toBe(
        await sha256FixtureValue({ type: typeof raw, value: raw }),
      );
    }
  });

  it("projects an exact trip ID into every trip-claim evidence source", () => {
    const tripSourceIds = new Set(
      tokyoFixture.evidenceAnchors
        .filter((anchor) => anchor.predicate.startsWith("trip."))
        .map((anchor) => anchor.sourceRefId),
    );

    for (const sourceId of tripSourceIds) {
      const source = tokyoFixture.sources.find((item) => item.id === sourceId);
      expect(source, `source ${sourceId}`).toBeDefined();
      expect(
        (source?.content as Record<string, unknown>).tripId,
        `tripId for ${sourceId}`,
      ).toBe("trip_tokyo_family_2026");
    }
  });

  it("expresses all five hard constraints explicitly", () => {
    expect(tokyoFixture.constraints).toMatchObject([
      { id: "constraint_room_capacity_4", hard: true, operator: "gte", threshold: 4 },
      { id: "constraint_budget_cny_20000", hard: true, operator: "lte", threshold: 20_000 },
      { id: "constraint_daily_walking_km_7", hard: true, operator: "lte", threshold: 7 },
      { id: "constraint_no_unavoidable_stairs", hard: true, operator: "eq", threshold: false },
      { id: "constraint_attraction_open_when_scheduled", hard: true, operator: "eq", threshold: true },
    ]);
  });

  it("keeps hotel and attraction inventory local, synthetic, sourced, and time-bounded", () => {
    expect(tokyoFixture.inventory.map((snapshot) => snapshot.entityType)).toEqual([
      "hotel",
      "attraction",
    ]);
    expect(tokyoFixture.inventory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "inventory_hotel_tokyo_bay_family_v1",
          entityId: "hotel_tokyo_bay_family",
          asOf: "2026-09-01T20:00:00+08:00",
          expiresAt: "2026-09-02T20:00:00+08:00",
          sourceRef: "source_hotel_tokyo_bay_family_v1",
          synthetic: true,
          fields: expect.objectContaining({ roomCapacity: 3 }),
        }),
        expect.objectContaining({
          id: "inventory_attraction_wangan_digital_art_v1",
          entityId: "attraction_wangan_digital_art_museum",
          asOf: "2026-09-01T20:00:00+08:00",
          expiresAt: "2026-09-02T20:00:00+08:00",
          sourceRef: "source_attraction_wangan_digital_art_v1",
          synthetic: true,
          fields: expect.objectContaining({
            displayName: "湾岸数字艺术馆",
            closedWeekdays: ["Tuesday"],
          }),
        }),
      ]),
    );

    const sourceIds = new Set(tokyoFixture.sources.map((source) => source.id));
    expect(tokyoFixture.inventory.every((snapshot) => sourceIds.has(snapshot.sourceRef))).toBe(true);
    expect(
      tokyoFixture.sources.every(
        (source) => source.synthetic && source.locator.startsWith("local://fixture/"),
      ),
    ).toBe(true);
  });

  it("offers two current four-person hotel alternatives with approved deltas", () => {
    const hotel = tokyoFixture.inventory.find(
      (snapshot) => snapshot.entityType === "hotel",
    );
    const source = tokyoFixture.sources.find(
      (item) => item.id === hotel?.sourceRef,
    );
    const expectedOffers = [
      {
        offerId: "offer_tokyo_bay_family_4_minimal",
        displayName: "东京湾家庭酒店 · 四人家庭房",
        roomCapacity: 4,
        totalStayCny: 6_820,
        available: true,
        asOf: "2026-09-01T20:00:00+08:00",
        expiresAt: "2026-09-02T20:00:00+08:00",
      },
      {
        offerId: "offer_tokyo_accessible_family_4_comfort",
        displayName: "东京无障碍家庭酒店",
        roomCapacity: 4,
        totalStayCny: 7_280,
        available: true,
        asOf: "2026-09-01T20:00:00+08:00",
        expiresAt: "2026-09-02T20:00:00+08:00",
      },
    ];

    expect(hotel?.fields).toMatchObject({
      roomCapacity: 3,
      totalStayCny: 6_200,
      offers: expectedOffers,
    });
    expect(source?.content).toMatchObject({ offers: expectedOffers });
  });

  it("grounds the attraction ticket total in source, episode, inventory, and evidence", () => {
    const sourceId = domainIds.sourceRef("source_attraction_wangan_digital_art_v1");
    const episodeId = domainIds.episode("episode_tokyo_attraction_snapshot");
    const inventoryId = domainIds.inventorySnapshot(
      "inventory_attraction_wangan_digital_art_v1",
    );
    const anchorId = domainIds.evidenceAnchor("anchor_attraction_ticket_total_cny");
    const source = tokyoFixture.sources.find(
      (item) => item.id === sourceId,
    );
    const episode = tokyoFixture.episodes.find(
      (item) => item.id === episodeId,
    );
    const inventory = tokyoFixture.inventory.find(
      (item) => item.id === inventoryId,
    );
    const ticketAnchor = tokyoFixture.evidenceAnchors.find(
      (item) => item.id === anchorId,
    );

    expect(source?.content).toMatchObject({ ticketTotalCny: 480 });
    expect(episode?.payload).toMatchObject({ ticketTotalCny: 480 });
    expect(inventory?.fields).toMatchObject({ ticketTotalCny: 480 });
    expect(ticketAnchor).toMatchObject({
      sourceRefId: "source_attraction_wangan_digital_art_v1",
      jsonPointer: "/ticketTotalCny",
      normalizedValue: 480,
      predicate: "inventory.ticket_total_cny",
    });
  });

  it("gives every evidence anchor exactly one locator", () => {
    for (const anchor of tokyoFixture.evidenceAnchors) {
      expect(
        Number("jsonPointer" in anchor) + Number("textSpan" in anchor),
        `locator count for ${anchor.id}`,
      ).toBe(1);
    }
  });

  it("keeps factual and time-status namespaces closed", () => {
    expectTypeOf<ClaimKind>().toEqualTypeOf<"declared" | "observed" | "inferred">();
    expectTypeOf<TimeStatus>().toEqualTypeOf<"current" | "stale" | "expired" | "unknown">();
  });

  it("closes every constraint provenance chain through claims, anchors, and local sources", () => {
    const claimsById = new Map(tokyoFixture.claims.map((claim) => [claim.id, claim]));
    const anchorsById = new Map(
      tokyoFixture.evidenceAnchors.map((anchor) => [anchor.id, anchor]),
    );
    const sourceIds = new Set(tokyoFixture.sources.map((source) => source.id));

    expect(tokyoFixture.claims).toHaveLength(5);
    expect(tokyoFixture.claims.every((claim) => claim.status === "active")).toBe(true);

    for (const constraint of tokyoFixture.constraints) {
      expect(constraint.sourceClaimIds.length).toBeGreaterThan(0);

      for (const claimId of constraint.sourceClaimIds) {
        const claim = claimsById.get(claimId);
        expect(claim, `${constraint.id} references ${claimId}`).toBeDefined();
        expect(claim?.evidenceRefs.length).toBeGreaterThan(0);

        for (const anchorId of claim?.evidenceRefs ?? []) {
          const anchor = anchorsById.get(anchorId);
          expect(anchor, `${claimId} references ${anchorId}`).toBeDefined();
          if (!anchor) continue;
          expect(sourceIds.has(anchor.sourceRefId)).toBe(true);
        }
      }
    }
  });

  it("uses isolated ID namespaces and exposes review CAS contracts", () => {
    expectTypeOf<EpisodeId>().toMatchTypeOf<`episode_${string}`>();
    expectTypeOf<SourceRefId>().toMatchTypeOf<`source_${string}`>();
    expectTypeOf<ClaimId>().toMatchTypeOf<`claim_${string}`>();
    expectTypeOf<ConstraintId>().toMatchTypeOf<`constraint_${string}`>();
    expectTypeOf<PlanVersionId>().toMatchTypeOf<`plan_version_${string}`>();
    expectTypeOf<PlanDayId>().toMatchTypeOf<`plan_day_${string}`>();
    expectTypeOf<SimulationId>().toMatchTypeOf<`sim_${string}`>();
    expectTypeOf<EpisodeId>().not.toMatchTypeOf<SourceRefId>();
    expectTypeOf<ClaimId>().not.toMatchTypeOf<ConstraintId>();
    expectTypeOf<PlanVersionId>().not.toMatchTypeOf<PlanDayId>();
    expectTypeOf<ClaimId>().not.toEqualTypeOf<SimulationId>();
    expectTypeOf<SimulationId>().not.toMatchTypeOf<FactualPremiseId>();
    expectTypeOf<Proposal["requiredPremiseIds"][number]>().toEqualTypeOf<FactualPremiseId>();

    expectTypeOf<Pick<Proposal, "idempotencyKey">>().toEqualTypeOf<{
      idempotencyKey: string;
    }>();
    expectTypeOf<Pick<LabProjection, "snapshotSignature">>().toEqualTypeOf<{
      snapshotSignature: string;
    }>();
    expectTypeOf<ReviewActionKind>().toEqualTypeOf<
      | "accept_plan"
      | "edit_plan"
      | "reject_plan"
      | "defer_plan"
      | "confirm_memory"
      | "reject_memory"
      | "defer_memory"
      | "expire_memory"
      | "delete_memory"
      | "undo"
    >();

    const episodeId = domainIds.episode("episode_type_safety_probe");
    const sourceId = domainIds.sourceRef("source_type_safety_probe");
    const planDayId = domainIds.planDay("plan_day_type_safety_probe");

    expect(episodeId).toBe("episode_type_safety_probe");
    expect(createStableId("episode", "episode_generic_probe")).toBe(
      "episode_generic_probe",
    );
    expect(() => domainIds.episode("source_wrong_prefix")).toThrow(
      'must start with "episode_"',
    );
    expect(() => domainIds.episode("episode_")).toThrow("non-empty suffix");

    if (false) {
      // @ts-expect-error Raw strings have not passed the stable-ID constructor.
      const rawEpisodeId: EpisodeId = "episode_not_branded";
      // @ts-expect-error Source IDs cannot be assigned to Episode IDs.
      const sourceAsEpisode: EpisodeId = sourceId;
      // @ts-expect-error Plan day IDs cannot be assigned to plan version IDs.
      const dayAsVersion: PlanVersionId = planDayId;
      expect([rawEpisodeId, sourceAsEpisode, dayAsVersion]).toHaveLength(3);
    }
  });
});

describe("domain review contracts", () => {
  it("keeps proposal and scenario states in their own state machines", () => {
    expect(proposalStatuses).toEqual([
      "proposed",
      "editing",
      "validating",
      "ready",
      "accepted",
      "rejected",
      "deferred",
      "expired",
      "stale",
      "undone",
    ]);
    expect(proposalStatuses).not.toContain("edited");
    expect(proposalStatuses).not.toContain("needs_refresh");
    expect(proposalStatuses).not.toContain("planning_only");
    expect(scenarioStatuses).toEqual([
      "candidate",
      "feasible",
      "not_feasible",
      "needs_refresh",
      "planning_only",
    ]);

    expectTypeOf<ProposalReviewStatus>().toEqualTypeOf<
      | "proposed"
      | "editing"
      | "validating"
      | "ready"
      | "accepted"
      | "rejected"
      | "deferred"
      | "expired"
      | "stale"
      | "undone"
    >();
    expectTypeOf<ScenarioStatus>().toEqualTypeOf<
      "candidate" | "feasible" | "not_feasible" | "needs_refresh" | "planning_only"
    >();
    expectTypeOf<MemoryProposalStatus>().toEqualTypeOf<
      | "needs_confirmation"
      | "confirmed"
      | "rejected"
      | "deferred"
      | "expired"
      | "deleted"
      | "undone"
    >();
  });

  it("supports confirmed family-trip claims", () => {
    const confirmedScope: ClaimScope = "family-trip";
    const confirmedStatus: ClaimStatus = "confirmed";

    expect(confirmedScope).toBe("family-trip");
    expect(confirmedStatus).toBe("confirmed");
    expectTypeOf<ClaimScope>().toEqualTypeOf<
      "global" | "traveler" | "trip" | "session" | "family-trip"
    >();
    expectTypeOf<ClaimStatus>().toEqualTypeOf<
      "candidate" | "active" | "confirmed" | "superseded" | "invalidated"
    >();
  });

  it("limits factual premises to approved fact namespaces", () => {
    expectTypeOf<FactualPremiseId>().toEqualTypeOf<
      ClaimId | ConstraintId | InventorySnapshotId | SourceRefId | PlanVersionId
    >();
    expectTypeOf<SimulationId>().not.toMatchTypeOf<FactualPremiseId>();

    if (false) {
      // @ts-expect-error Derived hypotheses are not factual premises.
      const hypothesisPremise: FactualPremiseId = "hypothesis_not_factual";
      // @ts-expect-error Derived scenarios are not factual premises.
      const scenarioPremise: FactualPremiseId = "scenario_not_factual";
      // @ts-expect-error Simulation values never enter factual premise validation.
      const simulationPremise: FactualPremiseId = "sim_not_factual";
      expect([hypothesisPremise, scenarioPremise, simulationPremise]).toHaveLength(3);
    }
  });

  it("requires CAS fields on plan and memory proposals", () => {
    const casFields = {
      basePlanVersionId: domainIds.planVersion("plan_version_tokyo_v3"),
      inputSnapshotSignature: "snapshot-signature",
      requiredPremiseIds: [
        domainIds.inventorySnapshot("inventory_hotel_tokyo_bay_family_v1"),
      ],
      earliestPremiseExpiry: "2026-09-02T20:00:00+08:00",
      validationSignature: "validation-signature",
      idempotencyKey: "proposal-idempotency-key",
    } satisfies Pick<
      Proposal,
      | "basePlanVersionId"
      | "inputSnapshotSignature"
      | "requiredPremiseIds"
      | "earliestPremiseExpiry"
      | "validationSignature"
      | "idempotencyKey"
    >;

    expect(casFields).toMatchObject({
      basePlanVersionId: "plan_version_tokyo_v3",
      inputSnapshotSignature: "snapshot-signature",
      validationSignature: "validation-signature",
      idempotencyKey: "proposal-idempotency-key",
    });
    expect(memoryProposalStatuses).toEqual([
      "needs_confirmation",
      "confirmed",
      "rejected",
      "deferred",
      "expired",
      "deleted",
      "undone",
    ]);
    expectTypeOf<Pick<MemoryProposal, "status" | "idempotencyKey">>().toEqualTypeOf<{
      status: MemoryProposalStatus;
      idempotencyKey: string;
    }>();
  });

  it("discriminates plan, memory, and undo review targets", () => {
    expect(planReview).toMatchObject({
      targetKind: "plan",
      action: "accept_plan",
      proposalId: "proposal_comfort_first",
    });
    expect(memoryReview).toMatchObject({
      targetKind: "memory",
      action: "confirm_memory",
      memoryProposalId: "memory_proposal_family_pacing",
    });
    expect(memoryUndo).toMatchObject({
      targetKind: "memory",
      action: "undo",
      reversalOf: "review_confirm_family_memory",
    });

    if (false) {
      // @ts-expect-error Plan review actions require a proposal target.
      const targetlessPlanReview: ReviewAction = {
        ...reviewCommon,
        id: domainIds.reviewAction("review_targetless_plan"),
        targetKind: "plan",
        action: "reject_plan",
      };
      // @ts-expect-error Memory review actions cannot mix plan and memory targets.
      const mixedMemoryReview: ReviewAction = {
        ...reviewCommon,
        id: domainIds.reviewAction("review_mixed_memory"),
        targetKind: "memory",
        action: "confirm_memory",
        memoryProposalId: domainIds.memoryProposal("memory_proposal_family_pacing"),
        proposalId: domainIds.proposal("proposal_comfort_first"),
      };
      // @ts-expect-error Undo must identify the review action it reverses.
      const targetlessUndo: ReviewAction = {
        ...reviewCommon,
        id: domainIds.reviewAction("review_targetless_undo"),
        targetKind: "memory",
        action: "undo",
        memoryProposalId: domainIds.memoryProposal("memory_proposal_family_pacing"),
      };
      expect([targetlessPlanReview, mixedMemoryReview, targetlessUndo]).toHaveLength(3);
    }
  });

  it("requires patch values exactly when the operation needs one", () => {
    const addPatch = {
      id: "patch_add_rest_block",
      op: "add",
      path: "/days/1/restBlocks/0",
      value: { startAt: "2026-09-15T14:00:00+09:00" },
    } satisfies PlanPatchOperation;
    const removePatch = {
      id: "patch_remove_closed_attraction",
      op: "remove",
      path: "/days/1/activities/0",
    } satisfies PlanPatchOperation;

    expect(addPatch.value).toMatchObject({ startAt: "2026-09-15T14:00:00+09:00" });
    expect("value" in removePatch).toBe(false);

    if (false) {
      // @ts-expect-error Add operations require a JSON value.
      const valuelessAdd: PlanPatchOperation = {
        id: "patch_invalid_add",
        op: "add",
        path: "/days/1/restBlocks/0",
      };
      // @ts-expect-error Remove operations must not carry a value.
      const valuedRemove: PlanPatchOperation = {
        id: "patch_invalid_remove",
        op: "remove",
        path: "/days/1/activities/0",
        value: null,
      };
      expect([valuelessAdd, valuedRemove]).toHaveLength(2);
    }
  });

  it("requires evidence anchors to choose exactly one locator", () => {
    const anchorCommon = {
      id: domainIds.evidenceAnchor("anchor_type_safety_probe"),
      sourceRefId: domainIds.sourceRef("source_type_safety_probe"),
      quoteHash: "fixture-hash",
      normalizedValue: 1,
      predicate: "fixture.value",
      parserVersion: "fixture-json-v1",
    };
    const pointerAnchor = {
      ...anchorCommon,
      jsonPointer: "/value",
    } satisfies EvidenceAnchor;
    const spanAnchor = {
      ...anchorCommon,
      id: domainIds.evidenceAnchor("anchor_span_type_safety_probe"),
      textSpan: { start: 0, end: 5 },
    } satisfies EvidenceAnchor;

    expect(pointerAnchor.jsonPointer).toBe("/value");
    expect(spanAnchor.textSpan).toEqual({ start: 0, end: 5 });

    if (false) {
      // @ts-expect-error Evidence anchors require a JSON pointer or text span.
      const locatorlessAnchor: EvidenceAnchor = { ...anchorCommon };
      // @ts-expect-error Evidence anchors cannot carry both locator forms.
      const ambiguousAnchor: EvidenceAnchor = {
        ...anchorCommon,
        jsonPointer: "/value",
        textSpan: { start: 0, end: 5 },
      };
      expect([locatorlessAnchor, ambiguousAnchor]).toHaveLength(2);
    }
  });

  it("keeps scenario status and UI booleans consistent", () => {
    const scenarioCommon = {
      id: domainIds.scenario("scenario_type_safety_probe"),
      hypothesisIds: [],
      assumptions: [],
      simulationValues: [],
      patch: [],
      metrics: {},
      hardViolations: [],
      warnings: [],
      rankKey: [],
      hypothetical: true as const,
    };
    const feasibleScenario = {
      ...scenarioCommon,
      status: "feasible",
      feasible: true,
      zeroHardConflict: true,
    } satisfies Scenario;
    const refreshScenario = {
      ...scenarioCommon,
      status: "needs_refresh",
      feasible: false,
      zeroHardConflict: false,
    } satisfies Scenario;

    expect(feasibleScenario).toMatchObject({ feasible: true, zeroHardConflict: true });
    expect(refreshScenario).toMatchObject({ feasible: false, zeroHardConflict: false });

    if (false) {
      // @ts-expect-error Refresh-needed scenarios cannot claim feasibility.
      const invalidRefresh: Scenario = {
        ...scenarioCommon,
        status: "needs_refresh",
        feasible: true,
        zeroHardConflict: true,
      };
      // @ts-expect-error Planning-only scenarios cannot claim zero hard conflicts.
      const invalidPlanningOnly: Scenario = {
        ...scenarioCommon,
        status: "planning_only",
        feasible: true,
        zeroHardConflict: true,
      };
      expect([invalidRefresh, invalidPlanningOnly]).toHaveLength(2);
    }
  });
});
