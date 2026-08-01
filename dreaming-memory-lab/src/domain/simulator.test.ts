import { tokyoFixture } from "../data/tokyoFixture";
import { canonicalize } from "./canonical";
import { detectConflicts } from "./conflicts";
import {
  compareScenarioRank,
  simulateScenarios,
  validateScenarioPatch,
} from "./simulator";
import type {
  Claim,
  DreamFixture,
  FactualPremiseId,
  PlanPatchOperation,
  Scenario,
} from "./types";
import { domainIds } from "./types";

const cloneFixture = (fixture: DreamFixture = tokyoFixture): DreamFixture =>
  structuredClone(fixture);

const replacePatchValue = (
  patch: PlanPatchOperation[],
  path: string,
  value: string | number | boolean,
): PlanPatchOperation[] => {
  let replaced = false;
  const result = patch.map((operation) =>
    operation.path === path
      ? {
          id: `${operation.id}_invalid_probe`,
          op: "replace" as const,
          path,
          value,
        }
      : structuredClone(operation),
  );
  replaced = patch.some((operation) => operation.path === path);
  if (!replaced) {
    result.push({
      id: `patch_invalid_probe_${path.replace(/[^a-z0-9]+/giu, "_")}`,
      op: "replace",
      path,
      value,
    });
  }
  return result;
};

const factualPrefixes = [
  "claim_",
  "constraint_",
  "inventory_",
  "source_",
  "plan_version_",
] as const;

describe("predicate-specific conflict detection", () => {
  it("returns exactly the three golden conflicts in stable, dependency-closed order", () => {
    const first = detectConflicts(tokyoFixture);
    const second = detectConflicts(tokyoFixture);

    expect(first).toEqual(second);
    expect(first.map((conflict) => conflict.category)).toEqual([
      "capacity",
      "mobility",
      "opening_hours",
    ]);
    expect(first.map((conflict) => conflict.id)).toEqual([
      "conflict_capacity_hotel_room",
      "conflict_mobility_day_2",
      "conflict_opening_hours_wangan_digital_art",
    ]);
    expect(first.map((conflict) => conflict.severity)).toEqual([
      "blocking",
      "blocking",
      "blocking",
    ]);
    expect(first.some((conflict) => conflict.category === "budget")).toBe(false);

    const claims = new Map(tokyoFixture.claims.map((claim) => [claim.id, claim]));
    const constraints = new Map(
      tokyoFixture.constraints.map((constraint) => [constraint.id, constraint]),
    );
    const anchors = new Set(tokyoFixture.evidenceAnchors.map((anchor) => anchor.id));

    for (const conflict of first) {
      expect(conflict.claimIds.length).toBeGreaterThan(0);
      expect(conflict.constraintIds.length).toBeGreaterThan(0);
      expect(conflict.evidenceRefs.length).toBeGreaterThan(0);
      expect(conflict.claimIds).toEqual([...conflict.claimIds].sort());
      expect(conflict.constraintIds).toEqual([...conflict.constraintIds].sort());
      expect(conflict.evidenceRefs).toEqual([...conflict.evidenceRefs].sort());

      for (const constraintId of conflict.constraintIds) {
        const constraint = constraints.get(constraintId);
        expect(constraint, `${conflict.id} references ${constraintId}`).toBeDefined();
        for (const claimId of constraint?.sourceClaimIds ?? []) {
          expect(conflict.claimIds).toContain(claimId);
        }
      }

      for (const claimId of conflict.claimIds) {
        const claim = claims.get(claimId);
        expect(claim, `${conflict.id} references ${claimId}`).toBeDefined();
        for (const evidenceRef of claim?.evidenceRefs ?? []) {
          expect(conflict.evidenceRefs).toContain(evidenceRef);
        }
      }

      for (const evidenceRef of conflict.evidenceRefs) {
        expect(anchors.has(evidenceRef), `${conflict.id} references ${evidenceRef}`).toBe(
          true,
        );
      }
    }
  });

  it("uses current inventory and plan transactions for objective facts, not declared overrides", () => {
    const variant = cloneFixture();
    const misleadingCapacityClaim = {
      ...variant.claims[0],
      id: domainIds.claim("claim_declared_inventory_capacity_override"),
      predicate: "inventory.room_capacity",
      value: 99,
      recordedAt: "2026-09-01T21:29:00+08:00",
      evidenceRefs: [domainIds.evidenceAnchor("anchor_hotel_room_capacity")],
    } satisfies Claim;
    const misleadingBudgetClaim = {
      ...variant.claims[1],
      id: domainIds.claim("claim_declared_plan_total_override"),
      predicate: "plan.total_cny",
      value: 1,
      recordedAt: "2026-09-01T21:29:00+08:00",
    } satisfies Claim;
    variant.claims.reverse();
    variant.claims.push(misleadingCapacityClaim, misleadingBudgetClaim);
    variant.constraints.reverse();
    variant.inventory.reverse();
    variant.sources.reverse();
    variant.evidenceAnchors.reverse();

    expect(detectConflicts(variant).map((conflict) => conflict.category)).toEqual([
      "capacity",
      "mobility",
      "opening_hours",
    ]);

    variant.plan.totalCny = 20_001;
    expect(detectConflicts(variant).map((conflict) => conflict.category)).toEqual([
      "budget",
      "capacity",
      "mobility",
      "opening_hours",
    ]);
  });

  it("uses the newest current snapshot whose source is also current", () => {
    const variant = cloneFixture();
    const hotel = variant.inventory.find(
      (snapshot) => snapshot.entityType === "hotel",
    );
    const hotelSource = variant.sources.find(
      (source) => source.id === hotel?.sourceRef,
    );
    expect(hotel).toBeDefined();
    expect(hotelSource).toBeDefined();
    if (!hotel || !hotelSource) return;

    const newerSourceId = domainIds.sourceRef("source_zzz_newer_hotel_capacity");
    variant.sources.push({
      ...hotelSource,
      id: newerSourceId,
      capturedAt: "2026-09-01T21:01:00+08:00",
      asOf: "2026-09-01T21:00:00+08:00",
      content: {
        topic: "hotel_capacity_snapshot",
        entityId: hotel.entityId,
        roomCapacity: 4,
      },
    });
    variant.inventory.push({
      ...hotel,
      id: domainIds.inventorySnapshot("inventory_zzz_newer_hotel_capacity"),
      fields: { ...hotel.fields, roomCapacity: 4 },
      asOf: "2026-09-01T21:00:00+08:00",
      sourceRef: newerSourceId,
    });

    expect(detectConflicts(variant).map((conflict) => conflict.category)).toEqual([
      "mobility",
      "opening_hours",
    ]);

    const newerSource = variant.sources.find(
      (source) => source.id === newerSourceId,
    );
    expect(newerSource).toBeDefined();
    if (newerSource) newerSource.expiresAt = variant.fixedClock;
    expect(detectConflicts(variant).map((conflict) => conflict.category)).toEqual([
      "capacity",
      "mobility",
      "opening_hours",
    ]);
  });

  it("collects every closed activity and its objective evidence", () => {
    const variant = cloneFixture();
    const day2 = variant.plan.days.find((day) => day.dayNumber === 2);
    const openingConstraint = variant.constraints.find(
      (constraint) => constraint.category === "opening_hours",
    );
    expect(day2).toBeDefined();
    expect(openingConstraint).toBeDefined();
    if (!day2 || !openingConstraint) return;
    const original = day2.activities.find(
      (activity) => activity.id === "activity_wangan_digital_art",
    );
    expect(original).toBeDefined();
    if (!original) return;

    const secondId = "activity_wangan_digital_art_second";
    day2.activities.push({ ...original, id: secondId });
    openingConstraint.appliesTo.push(secondId);

    const opening = detectConflicts(variant).find(
      (conflict) => conflict.category === "opening_hours",
    );
    expect(opening?.affectedPlanItems).toEqual([
      "activity_wangan_digital_art",
      secondId,
    ]);
    expect(opening?.evidenceRefs).toEqual(
      expect.arrayContaining([
        "anchor_attraction_closed_at_visit",
        "anchor_attraction_closed_tuesday",
      ]),
    );
  });

  it("enforces constraint validity as validFrom <= fixedClock < validTo", () => {
    const future = cloneFixture();
    const futureCapacity = future.constraints.find(
      (constraint) => constraint.category === "capacity",
    );
    expect(futureCapacity).toBeDefined();
    if (futureCapacity) futureCapacity.validFrom = "2026-09-01T21:31:00+08:00";
    expect(detectConflicts(future).map((conflict) => conflict.category)).toEqual([
      "mobility",
      "opening_hours",
    ]);

    const boundary = cloneFixture();
    const boundaryCapacity = boundary.constraints.find(
      (constraint) => constraint.category === "capacity",
    );
    expect(boundaryCapacity).toBeDefined();
    if (boundaryCapacity) boundaryCapacity.validTo = boundary.fixedClock;
    expect(detectConflicts(boundary).map((conflict) => conflict.category)).toEqual([
      "mobility",
      "opening_hours",
    ]);

    const malformed = cloneFixture();
    const malformedCapacity = malformed.constraints.find(
      (constraint) => constraint.category === "capacity",
    );
    expect(malformedCapacity).toBeDefined();
    if (malformedCapacity) malformedCapacity.validFrom = "not-a-time";
    expect(() => detectConflicts(malformed)).toThrow(/constraint.*time/i);

    const impossibleCalendarDate = cloneFixture();
    const impossibleCapacity = impossibleCalendarDate.constraints.find(
      (constraint) => constraint.category === "capacity",
    );
    expect(impossibleCapacity).toBeDefined();
    if (impossibleCapacity) {
      impossibleCapacity.validFrom = "2026-02-31T21:00:00+08:00";
    }
    expect(() => detectConflicts(impossibleCalendarDate)).toThrow(
      /constraint.*time/i,
    );
  });

  it.each(["claim", "anchor", "source"] as const)(
    "fails closed when conflict %s provenance is missing",
    (missing) => {
      const broken = cloneFixture();
      const capacity = broken.constraints.find(
        (constraint) => constraint.category === "capacity",
      );
      const claimId = capacity?.sourceClaimIds[0];
      const claim = broken.claims.find((item) => item.id === claimId);
      const anchorId = claim?.evidenceRefs[0];
      const anchor = broken.evidenceAnchors.find((item) => item.id === anchorId);
      if (missing === "claim") {
        broken.claims = broken.claims.filter((item) => item.id !== claimId);
      } else if (missing === "anchor") {
        broken.evidenceAnchors = broken.evidenceAnchors.filter(
          (item) => item.id !== anchorId,
        );
      } else {
        broken.sources = broken.sources.filter(
          (item) => item.id !== anchor?.sourceRefId,
        );
      }

      expect(() => detectConflicts(broken)).toThrow(/provenance/i);
    },
  );
});

describe("deterministic scenario simulation", () => {
  it("returns the two golden feasible branches without mutating the fixture", () => {
    const before = canonicalize(tokyoFixture);
    const conflicts = detectConflicts(tokyoFixture);
    const first = simulateScenarios(tokyoFixture, conflicts);
    const second = simulateScenarios(tokyoFixture, [...conflicts].reverse());

    expect(first).toEqual(second);
    expect(first.map((scenario) => scenario.id)).toEqual([
      "scenario_minimal_change",
      "scenario_comfort_first",
    ]);
    expect(first).toHaveLength(2);
    expect(first[0].metrics).toMatchObject({
      totalCny: 18_870,
      costDelta: 620,
      walkingKmDay2: 6.4,
      roomCapacity: 4,
      unavoidableStairs: false,
      closedAttractions: 0,
    });
    expect(first[1].metrics).toMatchObject({
      totalCny: 19_330,
      costDelta: 1_080,
      walkingKmDay2: 4.1,
      roomCapacity: 4,
      unavoidableStairs: false,
      closedAttractions: 0,
    });
    expect(
      first.map((scenario) =>
        scenario.patch.find(
          (operation) => operation.path === "/accommodation/inventoryEntityId",
        ),
      ),
    ).toMatchObject([
      { op: "replace", value: "offer_tokyo_bay_family_4_minimal" },
      { op: "replace", value: "offer_tokyo_accessible_family_4_comfort" },
    ]);
    expect(
      first.every((scenario) =>
        scenario.patch.every(
          (operation) => !operation.path.endsWith("/openAtScheduledTime"),
        ),
      ),
    ).toBe(true);
    for (const scenario of first) {
      const validation = validateScenarioPatch(tokyoFixture, scenario.patch);
      const rescheduled = validation.patchedPlan.days
        .flatMap((day) => day.activities)
        .find((activity) => activity.id === "activity_wangan_digital_art");
      expect(rescheduled).toBeDefined();
      expect(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "Asia/Tokyo",
          weekday: "long",
        }).format(new Date(rescheduled?.startAt ?? 0)),
      ).not.toBe("Tuesday");
      expect(rescheduled?.openAtScheduledTime).not.toBe(true);
    }
    expect(
      first.map(({ status, feasible, zeroHardConflict, hardViolations }) => ({
        status,
        feasible,
        zeroHardConflict,
        hardViolations,
      })),
    ).toEqual([
      {
        status: "feasible",
        feasible: true,
        zeroHardConflict: true,
        hardViolations: [],
      },
      {
        status: "feasible",
        feasible: true,
        zeroHardConflict: true,
        hardViolations: [],
      },
    ]);
    expect(canonicalize(tokyoFixture)).toBe(before);
  });

  it("reschedules multiple closed targets into unique slots without losing activities", () => {
    const variant = cloneFixture();
    const day2 = variant.plan.days.find((day) => day.dayNumber === 2);
    const openingConstraint = variant.constraints.find(
      (constraint) => constraint.category === "opening_hours",
    );
    const original = day2?.activities.find(
      (activity) => activity.id === "activity_wangan_digital_art",
    );
    expect(day2).toBeDefined();
    expect(openingConstraint).toBeDefined();
    expect(original).toBeDefined();
    if (!day2 || !openingConstraint || !original) return;
    const secondId = "activity_wangan_digital_art_second";
    day2.activities.push({ ...original, id: secondId });
    openingConstraint.appliesTo.push(secondId);
    const expectedIds = variant.plan.days
      .flatMap((day) => day.activities)
      .map((activity) => activity.id)
      .sort();

    const scenarios = simulateScenarios(variant, detectConflicts(variant));
    expect(scenarios).toHaveLength(2);
    for (const scenario of scenarios) {
      const validation = validateScenarioPatch(variant, scenario.patch);
      const activities = validation.patchedPlan.days.flatMap(
        (day) => day.activities,
      );
      expect(activities.map((activity) => activity.id).sort()).toEqual(expectedIds);
      expect(new Set(activities.map((activity) => activity.id)).size).toBe(
        activities.length,
      );
      for (const targetId of ["activity_wangan_digital_art", secondId]) {
        const target = activities.find((activity) => activity.id === targetId);
        expect(target).toBeDefined();
        expect(
          new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Tokyo",
            weekday: "long",
          }).format(new Date(target?.startAt ?? 0)),
        ).not.toBe("Tuesday");
      }
      for (const day of validation.patchedPlan.days) {
        expect(day.activities.reduce((sum, item) => sum + item.walkingKm, 0)).toBe(
          day.walkingKm,
        );
      }
    }
  });

  it("emits detached deterministic patches and run-scoped simulation metadata only", () => {
    const scenarios = simulateScenarios(tokyoFixture, detectConflicts(tokyoFixture));
    const replayed = simulateScenarios(tokyoFixture, detectConflicts(tokyoFixture));

    expect(scenarios).toEqual(replayed);
    for (const scenario of scenarios) {
      expect(scenario.hypothetical).toBe(true);
      expect(scenario.hypothesisIds).toEqual([]);
      expect(scenario.patch.length).toBeGreaterThan(0);
      expect(new Set(scenario.patch.map((operation) => operation.id)).size).toBe(
        scenario.patch.length,
      );
      for (const operation of scenario.patch) {
        expect(operation.id).toMatch(/^patch_/);
        expect(operation.path).toMatch(/^\//);
        if (operation.op === "remove") {
          expect("value" in operation).toBe(false);
        } else {
          expect(operation).toHaveProperty("value");
        }
      }

      for (const item of [...scenario.assumptions, ...scenario.simulationValues]) {
        expect(item.id).toMatch(/^sim_/);
        expect(item.scenarioId).toBe(scenario.id);
        expect(item.hypothetical).toBe(true);
        expect(item.expiresWithRun).toBe(true);
        expect(item.sourcePremiseIds.length).toBeGreaterThan(0);
        for (const premiseId of item.sourcePremiseIds) {
          expect(premiseId).not.toMatch(/^sim_/);
          expect(
            factualPrefixes.some((prefix) => premiseId.startsWith(prefix)),
            `${premiseId} must remain factual`,
          ).toBe(true);
        }
      }
    }

    const originalTitle = tokyoFixture.plan.days[1].activities[0].title;
    if (scenarios[0].patch[0]?.op !== "remove") {
      scenarios[0].patch[0].value = "detached mutation probe";
    }
    expect(tokyoFixture.plan.days[1].activities[0].title).toBe(originalTitle);

    if (false) {
      // @ts-expect-error Simulation IDs are not valid factual premise IDs.
      const simulatedPremise: FactualPremiseId = domainIds.simulation(
        "sim_invalid_factual_premise",
      );
      expect(simulatedPremise).toBeDefined();
    }
  });

  it("uses the exact validated factual premises and rejects dangling conflict refs", () => {
    const conflicts = detectConflicts(tokyoFixture);
    const scenarios = simulateScenarios(tokyoFixture, conflicts);
    const expectedPremises = [
      "claim_attractions_must_be_open",
      "claim_grandma_max_daily_walking_km",
      "claim_grandma_no_unavoidable_stairs",
      "claim_tokyo_budget_ceiling_cny",
      "claim_tokyo_party_size_4",
      "constraint_attraction_open_when_scheduled",
      "constraint_budget_cny_20000",
      "constraint_daily_walking_km_7",
      "constraint_no_unavoidable_stairs",
      "constraint_room_capacity_4",
      "inventory_attraction_wangan_digital_art_v1",
      "inventory_hotel_tokyo_bay_family_v1",
      "plan_version_tokyo_v3",
      "source_attraction_wangan_digital_art_v1",
      "source_hotel_tokyo_bay_family_v1",
    ];
    for (const scenario of scenarios) {
      for (const item of [...scenario.assumptions, ...scenario.simulationValues]) {
        expect(item.sourcePremiseIds).toEqual(expectedPremises);
      }
    }

    const dangling = structuredClone(conflicts);
    dangling[0].claimIds.push(domainIds.claim("claim_missing_conflict_premise"));
    expect(() => simulateScenarios(tokyoFixture, dangling)).toThrow(/provenance/i);

    const withUnrelatedInventory = cloneFixture();
    const attraction = withUnrelatedInventory.inventory.find(
      (snapshot) => snapshot.entityType === "attraction",
    );
    const attractionSource = withUnrelatedInventory.sources.find(
      (source) => source.id === attraction?.sourceRef,
    );
    expect(attraction).toBeDefined();
    expect(attractionSource).toBeDefined();
    if (!attraction || !attractionSource) return;
    const unrelatedSourceId = domainIds.sourceRef("source_unrelated_inventory");
    withUnrelatedInventory.sources.push({
      ...attractionSource,
      id: unrelatedSourceId,
      locator: "local://fixture/tokyo-family/inventory/unrelated",
    });
    withUnrelatedInventory.inventory.push({
      ...attraction,
      id: domainIds.inventorySnapshot("inventory_unrelated_attraction"),
      entityId: "attraction_unrelated",
      sourceRef: unrelatedSourceId,
    });
    const withExtra = simulateScenarios(
      withUnrelatedInventory,
      detectConflicts(withUnrelatedInventory),
    );
    expect(
      withExtra.every((scenario) =>
        [...scenario.assumptions, ...scenario.simulationValues].every(
          (item) =>
            !item.sourcePremiseIds.includes(
              domainIds.inventorySnapshot("inventory_unrelated_attraction"),
            ) && !item.sourcePremiseIds.includes(unrelatedSourceId),
        ),
      ),
    ).toBe(true);
  });

  it("uses the same exact inventory dependencies for freshness and provenance", () => {
    const variant = cloneFixture();
    const day4 = variant.plan.days.find((day) => day.dayNumber === 4);
    expect(day4).toBeDefined();
    if (!day4) return;
    day4.activities.push({
      id: "activity_unconstrained_entity",
      title: "不受开放时间约束的备用停留",
      entityId: "attraction_without_required_inventory",
      startAt: "2026-09-17T16:00:00+09:00",
      endAt: "2026-09-17T16:30:00+09:00",
      walkingKm: 0,
      unavoidableStairs: false,
    });

    const scenarios = simulateScenarios(variant, detectConflicts(variant));
    expect(scenarios).toHaveLength(2);
    expect(scenarios.every((scenario) => scenario.status === "feasible")).toBe(
      true,
    );
    expect(
      scenarios.every((scenario) =>
        [...scenario.assumptions, ...scenario.simulationValues].every((item) =>
          item.sourcePremiseIds.every(
            (premiseId) => !premiseId.includes("unconstrained_entity"),
          ),
        ),
      ),
    ).toBe(true);
  });

  it("rejects structurally valid but semantically fabricated conflicts", () => {
    const conflicts = detectConflicts(tokyoFixture);
    const fabricated = structuredClone(conflicts);
    fabricated[0].status = "resolved";
    expect(() => simulateScenarios(tokyoFixture, fabricated)).toThrow(
      /conflict|provenance/i,
    );

    const strippedObjectiveEvidence = structuredClone(conflicts);
    const opening = strippedObjectiveEvidence.find(
      (conflict) => conflict.category === "opening_hours",
    );
    expect(opening).toBeDefined();
    if (opening) {
      opening.evidenceRefs = opening.evidenceRefs.filter(
        (anchorId) =>
          anchorId !==
          domainIds.evidenceAnchor("anchor_attraction_closed_tuesday"),
      );
    }
    expect(() => simulateScenarios(tokyoFixture, strippedObjectiveEvidence)).toThrow(
      /conflict|provenance/i,
    );
  });

  it.each([
    ["capacity", "/accommodation/roomCapacity", 3, "constraint_room_capacity_4"],
    ["budget", "/totalCny", 20_001, "constraint_budget_cny_20000"],
    ["walking", "/days/1/walkingKm", 7.1, "constraint_daily_walking_km_7"],
    [
      "stairs",
      "/days/1/unavoidableStairs",
      true,
      "constraint_no_unavoidable_stairs",
    ],
    [
      "opening hours",
      "/days/2/activities/0/startAt",
      "2026-09-15T10:00:00+09:00",
      "constraint_attraction_open_when_scheduled",
    ],
  ] as const)("fails closed when a candidate violates %s", (_label, path, value, expected) => {
    const [minimal] = simulateScenarios(
      tokyoFixture,
      detectConflicts(tokyoFixture),
    );
    const invalidPatch = replacePatchValue(minimal.patch, path, value);
    const validation = validateScenarioPatch(tokyoFixture, invalidPatch);

    expect(validation.hardViolations).toContain(expected);
    expect(validation.valid).toBe(false);
  });

  it("rejects an unknown hotel offer and a price that disagrees with the selected offer", () => {
    const [minimal] = simulateScenarios(
      tokyoFixture,
      detectConflicts(tokyoFixture),
    );
    const unknownOffer = replacePatchValue(
      minimal.patch,
      "/accommodation/inventoryEntityId",
      "offer_unverified_capacity_4",
    );
    expect(validateScenarioPatch(tokyoFixture, unknownOffer).hardViolations).toContain(
      "constraint_room_capacity_4",
    );

    const inconsistentPrice = replacePatchValue(
      minimal.patch,
      "/totalCny",
      18_871,
    );
    expect(
      validateScenarioPatch(tokyoFixture, inconsistentPrice).hardViolations,
    ).toContain("constraint_budget_cny_20000");
  });

  it("eliminates candidates that exceed a hard budget instead of weakening the constraint", () => {
    const constrained = cloneFixture();
    const budget = constrained.constraints.find(
      (constraint) =>
        constraint.id === domainIds.constraint("constraint_budget_cny_20000"),
    );
    expect(budget).toBeDefined();
    if (budget) budget.threshold = 18_500;

    expect(simulateScenarios(constrained, detectConflicts(constrained))).toEqual([]);
  });

  it("ranks independently of input order by hard violations, risk, explicit preference, disturbance, cost, then ID", () => {
    const scenarios = simulateScenarios(tokyoFixture, detectConflicts(tokyoFixture));
    expect([...scenarios].reverse().sort(compareScenarioRank)).toEqual(scenarios);

    const common = structuredClone(scenarios[0]);
    const ranked = [
      {
        ...common,
        id: domainIds.scenario("scenario_rank_id_z"),
        rankKey: [0, 0, 0, 1, 100, "scenario_rank_id_z"],
      },
      {
        ...common,
        id: domainIds.scenario("scenario_rank_hard_failure"),
        hardViolations: ["hard"],
        rankKey: [1, 0, 0, 0, 0, "scenario_rank_hard_failure"],
      },
      {
        ...common,
        id: domainIds.scenario("scenario_rank_hard_tampered_key"),
        hardViolations: ["hard"],
        rankKey: [0, -1, -1, -1, -1, "scenario_rank_hard_tampered_key"],
      },
      {
        ...common,
        id: domainIds.scenario("scenario_rank_cost"),
        rankKey: [0, 0, 0, 1, 101, "scenario_rank_cost"],
      },
      {
        ...common,
        id: domainIds.scenario("scenario_rank_preference"),
        rankKey: [0, 0, 1, 0, 0, "scenario_rank_preference"],
      },
      {
        ...common,
        id: domainIds.scenario("scenario_rank_risk"),
        rankKey: [0, 1, 0, 0, 0, "scenario_rank_risk"],
      },
      {
        ...common,
        id: domainIds.scenario("scenario_rank_id_a"),
        rankKey: [0, 0, 0, 1, 100, "scenario_rank_id_a"],
      },
    ] as Scenario[];

    expect(ranked.sort(compareScenarioRank).map((scenario) => scenario.id)).toEqual([
      "scenario_rank_id_a",
      "scenario_rank_id_z",
      "scenario_rank_cost",
      "scenario_rank_preference",
      "scenario_rank_risk",
      "scenario_rank_hard_tampered_key",
      "scenario_rank_hard_failure",
    ]);
  });

  it("uses only a current explicit preference for preference precedence", () => {
    const variant = cloneFixture();
    variant.claims.push({
      ...variant.claims[0],
      id: domainIds.claim("claim_session_prefers_comfort_first"),
      subject: "trip_tokyo_family_2026",
      predicate: "trip.prefers_comfort_first",
      value: true,
      kind: "declared",
      scope: "session",
      evidenceRefs: [domainIds.evidenceAnchor("anchor_party_size_after_grandma")],
      recordedAt: "2026-09-01T21:29:00+08:00",
      validFrom: "2026-09-01T21:29:00+08:00",
      status: "active",
    });

    const preferred = simulateScenarios(variant, detectConflicts(variant));
    expect(preferred.map((scenario) => scenario.id)).toEqual([
      "scenario_comfort_first",
      "scenario_minimal_change",
    ]);
    expect(
      preferred.every((scenario) =>
        [...scenario.assumptions, ...scenario.simulationValues].every((item) =>
          item.sourcePremiseIds.includes(
            domainIds.claim("claim_session_prefers_comfort_first"),
          ),
        ),
      ),
    ).toBe(true);

    variant.claims[variant.claims.length - 1].allowedUses = ["planning"];
    const notRankable = simulateScenarios(variant, detectConflicts(variant));
    expect(notRankable.map((scenario) => scenario.id)).toEqual([
      "scenario_minimal_change",
      "scenario_comfort_first",
    ]);
    expect(
      notRankable.every((scenario) =>
        [...scenario.assumptions, ...scenario.simulationValues].every(
          (item) =>
            !item.sourcePremiseIds.includes(
              domainIds.claim("claim_session_prefers_comfort_first"),
            ),
        ),
      ),
    ).toBe(true);
  });

  it("ignores explicit preferences whose timestamps lack a timezone", () => {
    const variant = cloneFixture();
    variant.claims.push({
      ...variant.claims[0],
      id: domainIds.claim("claim_session_prefers_comfort_without_timezone"),
      subject: "trip_tokyo_family_2026",
      predicate: "trip.prefers_comfort_first",
      value: true,
      kind: "declared",
      scope: "session",
      evidenceRefs: [domainIds.evidenceAnchor("anchor_party_size_after_grandma")],
      recordedAt: "2026-09-01T21:29:00",
      validFrom: "2026-09-01T21:00:00+08:00",
      status: "active",
      allowedUses: ["ranking"],
    });

    expect(
      simulateScenarios(variant, detectConflicts(variant)).map(
        (scenario) => scenario.id,
      ),
    ).toEqual(["scenario_minimal_change", "scenario_comfort_first"]);
  });

  it("treats opposite explicit preferences at the same instant as unresolved", () => {
    const variant = cloneFixture();
    const common = {
      ...variant.claims[0],
      subject: "trip_tokyo_family_2026",
      value: true,
      kind: "declared" as const,
      scope: "session" as const,
      evidenceRefs: [domainIds.evidenceAnchor("anchor_party_size_after_grandma")],
      validFrom: "2026-09-01T21:00:00+08:00",
      status: "active" as const,
      allowedUses: ["ranking" as const],
    };
    variant.claims.push(
      {
        ...common,
        id: domainIds.claim("claim_session_prefers_comfort_same_instant"),
        predicate: "trip.prefers_comfort_first",
        recordedAt: "2026-09-01T22:29:00+09:00",
      },
      {
        ...common,
        id: domainIds.claim("claim_session_prefers_minimal_same_instant"),
        predicate: "trip.prefers_minimal_change",
        recordedAt: "2026-09-01T21:29:00+08:00",
      },
    );

    expect(
      simulateScenarios(variant, detectConflicts(variant)).map(
        (scenario) => scenario.id,
      ),
    ).toEqual(["scenario_minimal_change", "scenario_comfort_first"]);
  });
});

describe("dynamic premise freshness", () => {
  const budgetClaim = (fixture: DreamFixture): Claim | undefined => {
    const constraint = fixture.constraints.find(
      (item) => item.category === "budget",
    );
    return fixture.claims.find(
      (claim) => claim.id === constraint?.sourceClaimIds[0],
    );
  };

  const setInventoryTimes = (
    fixture: DreamFixture,
    field: "asOf" | "expiresAt",
    value: string,
  ): void => {
    for (const inventory of fixture.inventory) inventory[field] = value;
    const inventorySources = new Set(
      fixture.inventory.map((inventory) => inventory.sourceRef),
    );
    for (const source of fixture.sources) {
      if (inventorySources.has(source.id)) source[field] = value;
    }
  };

  it("treats expiresAt equal to fixedClock across offsets as expired", () => {
    const expired = cloneFixture();
    setInventoryTimes(
      expired,
      "expiresAt",
      "2026-09-01T22:30:00+09:00",
    );

    const scenarios = simulateScenarios(expired, detectConflicts(expired));
    expect(scenarios).toHaveLength(2);
    expect(
      scenarios.map(({ status, feasible, zeroHardConflict }) => ({
        status,
        feasible,
        zeroHardConflict,
      })),
    ).toEqual([
      { status: "needs_refresh", feasible: false, zeroHardConflict: false },
      { status: "needs_refresh", feasible: false, zeroHardConflict: false },
    ]);
  });

  it("marks future-asOf inventory stale and blocks acceptable labels", () => {
    const stale = cloneFixture();
    setInventoryTimes(stale, "asOf", "2026-09-01T21:31:00+08:00");

    const scenarios = simulateScenarios(stale, detectConflicts(stale));
    expect(scenarios.every((scenario) => scenario.status === "needs_refresh")).toBe(
      true,
    );
    expect(scenarios.every((scenario) => !scenario.feasible)).toBe(true);
    expect(scenarios.every((scenario) => !scenario.zeroHardConflict)).toBe(true);
  });

  it.each([
    ["future validFrom", "validFrom", "2026-09-01T21:31:00+08:00"],
    ["future recordedAt", "recordedAt", "2026-09-01T21:31:00+08:00"],
    ["malformed validFrom", "validFrom", "not-a-time"],
    ["malformed validTo", "validTo", "2026-02-31T21:00:00+08:00"],
    ["malformed recordedAt", "recordedAt", ""],
  ] as const)(
    "treats a required Claim with %s as planning-only",
    (_label, field, value) => {
      const unknown = cloneFixture();
      const claim = budgetClaim(unknown);
      expect(claim).toBeDefined();
      if (!claim) return;
      claim[field] = value;

      const scenarios = simulateScenarios(unknown, detectConflicts(unknown));
      expect(scenarios).toHaveLength(2);
      expect(
        scenarios.map(({ status, feasible, zeroHardConflict }) => ({
          status,
          feasible,
          zeroHardConflict,
        })),
      ).toEqual([
        { status: "planning_only", feasible: false, zeroHardConflict: false },
        { status: "planning_only", feasible: false, zeroHardConflict: false },
      ]);
    },
  );

  it("treats a required Claim whose validTo equals fixedClock as expired", () => {
    const expired = cloneFixture();
    const claim = budgetClaim(expired);
    expect(claim).toBeDefined();
    if (!claim) return;
    claim.validTo = "2026-09-01T22:30:00+09:00";

    const scenarios = simulateScenarios(expired, detectConflicts(expired));
    expect(scenarios).toHaveLength(2);
    expect(
      scenarios.map(({ status, feasible, zeroHardConflict }) => ({
        status,
        feasible,
        zeroHardConflict,
      })),
    ).toEqual([
      { status: "needs_refresh", feasible: false, zeroHardConflict: false },
      { status: "needs_refresh", feasible: false, zeroHardConflict: false },
    ]);
  });

  it("keeps a required Claim without validTo current", () => {
    const current = cloneFixture();
    const claim = budgetClaim(current);
    expect(claim).toBeDefined();
    if (!claim) return;
    delete claim.validTo;

    const scenarios = simulateScenarios(current, detectConflicts(current));
    expect(scenarios).toHaveLength(2);
    expect(scenarios.every((scenario) => scenario.status === "feasible")).toBe(
      true,
    );
  });

  it.each(["not-a-timestamp", ""])(
    "treats unknown dynamic time %j as planning-only and fails closed",
    (unknownTime) => {
      const unknown = cloneFixture();
      setInventoryTimes(unknown, "expiresAt", unknownTime);

      const scenarios = simulateScenarios(unknown, detectConflicts(unknown));
      expect(scenarios).toHaveLength(2);
      expect(scenarios.every((scenario) => scenario.status === "planning_only")).toBe(
        true,
      );
      expect(scenarios.every((scenario) => !scenario.feasible)).toBe(true);
      expect(scenarios.every((scenario) => !scenario.zeroHardConflict)).toBe(true);
    },
  );
});
