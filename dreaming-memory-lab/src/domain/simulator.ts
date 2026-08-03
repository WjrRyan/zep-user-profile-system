import {
  detectConflicts,
  getInventoryTimeStatus,
  isConstraintActiveAt,
  parseZonedTimestamp,
} from "./conflicts";
import type {
  Claim,
  Conflict,
  Constraint,
  DreamFixture,
  FactualPremiseId,
  InventorySnapshot,
  JsonValue,
  PlanActivity,
  PlanPatchOperation,
  PlanVersion,
  Scenario,
  ScenarioAssumption,
  ScenarioId,
  SimulationValue,
  TimeStatus,
} from "./types";
import { domainIds } from "./types";

const codePointCompare = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

function stableUnique<T extends string>(items: Iterable<T>): T[] {
  return [...new Set(items)].sort(codePointCompare);
}

function compareRankValue(
  left: string | number,
  right: string | number,
): number {
  if (typeof left === "number" && typeof right === "number") {
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      if (Number.isFinite(left)) return -1;
      if (Number.isFinite(right)) return 1;
      return 0;
    }
    return left - right;
  }
  return codePointCompare(String(left), String(right));
}

export function compareScenarioRank(left: Scenario, right: Scenario): number {
  const hardViolationDifference =
    left.hardViolations.length - right.hardViolations.length;
  if (hardViolationDifference !== 0) return hardViolationDifference;

  const width = Math.max(left.rankKey.length, right.rankKey.length);
  for (let index = 1; index < width; index += 1) {
    const leftValue = left.rankKey[index];
    const rightValue = right.rankKey[index];
    if (leftValue === undefined && rightValue === undefined) break;
    if (leftValue === undefined) return -1;
    if (rightValue === undefined) return 1;
    const compared = compareRankValue(leftValue, rightValue);
    if (compared !== 0) return compared;
  }
  return codePointCompare(left.id, right.id);
}

function cloneJsonValue<T>(value: T): T {
  return structuredClone(value);
}

function readOwnData(value: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (
    descriptor === undefined ||
    !descriptor.enumerable ||
    !Object.prototype.hasOwnProperty.call(descriptor, "value")
  ) {
    return undefined;
  }
  return descriptor.value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decodePointerSegment(segment: string): string {
  if (/~(?:[^01]|$)/u.test(segment)) {
    throw new TypeError(`invalid JSON Pointer escape in segment ${segment}`);
  }
  const decoded = segment.replace(/~1/gu, "/").replace(/~0/gu, "~");
  if (["__proto__", "prototype", "constructor"].includes(decoded)) {
    throw new TypeError(`unsafe JSON Pointer segment ${decoded}`);
  }
  return decoded;
}

function pointerSegments(path: string): string[] {
  if (path === "" || path === "/" || !path.startsWith("/")) {
    throw new TypeError(`patch path must identify a nested field: ${path}`);
  }
  return path.slice(1).split("/").map(decodePointerSegment);
}

function arrayIndex(segment: string, length: number, allowAppend: boolean): number {
  if (allowAppend && segment === "-") return length;
  if (!/^(?:0|[1-9][0-9]*)$/u.test(segment)) {
    throw new TypeError(`invalid array index ${segment}`);
  }
  const index = Number(segment);
  const upperBound = allowAppend ? length : length - 1;
  if (!Number.isSafeInteger(index) || index < 0 || index > upperBound) {
    throw new TypeError(`array index out of range: ${segment}`);
  }
  return index;
}

function patchParent(
  root: Record<string, unknown>,
  segments: string[],
): { parent: Record<string, unknown> | unknown[]; key: string } {
  let current: unknown = root;

  for (const segment of segments.slice(0, -1)) {
    if (Array.isArray(current)) {
      current = current[arrayIndex(segment, current.length, false)];
    } else if (current !== null && typeof current === "object") {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        throw new TypeError(`patch parent does not exist: ${segment}`);
      }
      current = (current as Record<string, unknown>)[segment];
    } else {
      throw new TypeError(`patch path crosses a scalar at ${segment}`);
    }
  }

  if (current === null || typeof current !== "object") {
    throw new TypeError("patch parent must be an object or array");
  }
  return { parent: current as Record<string, unknown> | unknown[], key: segments.at(-1)! };
}

function assertPatchValue(value: JsonValue): void {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new TypeError("patch numbers must be finite");
  }
}

function applyPlanPatch(
  plan: PlanVersion,
  patch: PlanPatchOperation[],
): PlanVersion {
  const result = cloneJsonValue(plan) as unknown as Record<string, unknown>;
  const operationIds = new Set<string>();

  for (const operation of patch) {
    if (operationIds.has(operation.id)) {
      throw new TypeError(`duplicate patch operation ID: ${operation.id}`);
    }
    operationIds.add(operation.id);
    const segments = pointerSegments(operation.path);
    const { parent, key } = patchParent(result, segments);

    if (Array.isArray(parent)) {
      if (operation.op === "add") {
        assertPatchValue(operation.value);
        parent.splice(
          arrayIndex(key, parent.length, true),
          0,
          cloneJsonValue(operation.value),
        );
      } else {
        const index = arrayIndex(key, parent.length, false);
        if (operation.op === "remove") parent.splice(index, 1);
        else {
          assertPatchValue(operation.value);
          parent[index] = cloneJsonValue(operation.value);
        }
      }
      continue;
    }

    if (operation.op === "remove") {
      if (!Object.prototype.hasOwnProperty.call(parent, key)) {
        throw new TypeError(`cannot remove missing patch path ${operation.path}`);
      }
      delete parent[key];
    } else {
      assertPatchValue(operation.value);
      if (
        operation.op === "replace" &&
        !Object.prototype.hasOwnProperty.call(parent, key)
      ) {
        throw new TypeError(`cannot replace missing patch path ${operation.path}`);
      }
      parent[key] = cloneJsonValue(operation.value);
    }
  }

  return result as unknown as PlanVersion;
}

function compareConstraintValue(
  value: string | number | boolean,
  constraint: Constraint,
): boolean {
  const threshold = constraint.threshold;
  switch (constraint.operator) {
    case "eq":
      return value === threshold;
    case "neq":
      return value !== threshold;
    case "lt":
    case "lte":
    case "gt":
    case "gte": {
      if (typeof value !== "number" || typeof threshold !== "number") {
        return false;
      }
      if (!Number.isFinite(value) || !Number.isFinite(threshold)) return false;
      if (constraint.operator === "lt") return value < threshold;
      if (constraint.operator === "lte") return value <= threshold;
      if (constraint.operator === "gt") return value > threshold;
      return value >= threshold;
    }
  }
}

function applicableActivities(
  plan: PlanVersion,
  constraint: Constraint,
): PlanActivity[] {
  const activities = plan.days.flatMap((day) => day.activities);
  const explicitTargets = new Set(
    constraint.appliesTo.filter((id) => id !== plan.id),
  );
  if (explicitTargets.size === 0) {
    return activities.filter(
      (activity) =>
        activity.entityId !== undefined || activity.openAtScheduledTime !== undefined,
    );
  }
  return activities.filter(
    (activity) =>
      explicitTargets.has(activity.id) ||
      (activity.entityId !== undefined && explicitTargets.has(activity.entityId)),
  );
}

function planActivityIds(plan: PlanVersion): string[] {
  return plan.days
    .flatMap((day) => day.activities)
    .map((activity) => activity.id)
    .sort(codePointCompare);
}

function preservesActivityIds(fixture: DreamFixture, plan: PlanVersion): boolean {
  const expected = planActivityIds(fixture.plan);
  const actual = planActivityIds(plan);
  return (
    expected.length === actual.length &&
    expected.every((activityId, index) => activityId === actual[index])
  );
}

function preservesExplicitOpeningTargets(
  fixture: DreamFixture,
  plan: PlanVersion,
  constraint: Constraint,
): boolean {
  const originalActivities = fixture.plan.days.flatMap((day) => day.activities);
  const patchedActivities = plan.days.flatMap((day) => day.activities);
  const explicitTargets = constraint.appliesTo.filter(
    (target) => target !== fixture.plan.id,
  );
  return explicitTargets.every((target) => {
    if (originalActivities.some((activity) => activity.id === target)) {
      return patchedActivities.filter((activity) => activity.id === target).length === 1;
    }
    if (originalActivities.some((activity) => activity.entityId === target)) {
      return patchedActivities.some((activity) => activity.entityId === target);
    }
    return false;
  });
}

interface HotelOffer {
  offerId: string;
  displayName: string;
  roomCapacity: number;
  totalStayCny: number;
  available: boolean;
  asOf: string;
  expiresAt: string;
}

interface AccommodationFact {
  snapshot: InventorySnapshot;
  inventoryEntityId: string;
  displayName: string;
  roomCapacity: number;
  totalStayCny: number;
  available: boolean;
  offer?: HotelOffer;
}

function parseHotelOffer(value: unknown): HotelOffer | undefined {
  if (!isRecord(value)) return undefined;
  const offerId = readOwnData(value, "offerId");
  const displayName = readOwnData(value, "displayName");
  const roomCapacity = readOwnData(value, "roomCapacity");
  const totalStayCny = readOwnData(value, "totalStayCny");
  const available = readOwnData(value, "available");
  const asOf = readOwnData(value, "asOf");
  const expiresAt = readOwnData(value, "expiresAt");
  if (
    typeof offerId !== "string" ||
    typeof displayName !== "string" ||
    typeof roomCapacity !== "number" ||
    !Number.isFinite(roomCapacity) ||
    typeof totalStayCny !== "number" ||
    !Number.isFinite(totalStayCny) ||
    typeof available !== "boolean" ||
    typeof asOf !== "string" ||
    typeof expiresAt !== "string"
  ) {
    return undefined;
  }
  return {
    offerId,
    displayName,
    roomCapacity,
    totalStayCny,
    available,
    asOf,
    expiresAt,
  };
}

function hotelOffers(value: unknown): HotelOffer[] {
  if (!isRecord(value)) return [];
  const rawOffers = readOwnData(value, "offers");
  if (!Array.isArray(rawOffers)) return [];
  return rawOffers.flatMap((rawOffer) => {
    const offer = parseHotelOffer(rawOffer);
    return offer === undefined ? [] : [offer];
  });
}

function offersMatch(left: HotelOffer, right: HotelOffer): boolean {
  return (
    left.offerId === right.offerId &&
    left.displayName === right.displayName &&
    left.roomCapacity === right.roomCapacity &&
    left.totalStayCny === right.totalStayCny &&
    left.available === right.available &&
    left.asOf === right.asOf &&
    left.expiresAt === right.expiresAt
  );
}

function selectedHotelSnapshot(fixture: DreamFixture): InventorySnapshot | undefined {
  return selectRequiredInventory(
    fixture,
    (snapshot) =>
      snapshot.entityType === "hotel" &&
      snapshot.entityId === fixture.plan.accommodation.inventoryEntityId,
  );
}

function selectedAccommodationFact(
  fixture: DreamFixture,
  plan: PlanVersion,
): AccommodationFact | undefined {
  const snapshot = selectedHotelSnapshot(fixture);
  if (snapshot === undefined) return undefined;
  const source = fixture.sources.find((item) => item.id === snapshot.sourceRef);
  if (source === undefined) return undefined;

  if (plan.accommodation.inventoryEntityId === snapshot.entityId) {
    const displayName = readOwnData(snapshot.fields, "displayName");
    const roomCapacity = readOwnData(snapshot.fields, "roomCapacity");
    const totalStayCny = readOwnData(snapshot.fields, "totalStayCny");
    const available = readOwnData(snapshot.fields, "available");
    if (
      typeof displayName !== "string" ||
      typeof roomCapacity !== "number" ||
      !Number.isFinite(roomCapacity) ||
      typeof totalStayCny !== "number" ||
      !Number.isFinite(totalStayCny) ||
      typeof available !== "boolean" ||
      !isRecord(source.content) ||
      readOwnData(source.content, "displayName") !== displayName ||
      readOwnData(source.content, "roomCapacity") !== roomCapacity ||
      readOwnData(source.content, "totalStayCny") !== totalStayCny ||
      readOwnData(source.content, "available") !== available
    ) {
      return undefined;
    }
    return {
      snapshot,
      inventoryEntityId: snapshot.entityId,
      displayName,
      roomCapacity,
      totalStayCny,
      available,
    };
  }

  const offer = hotelOffers(snapshot.fields).find(
    (item) => item.offerId === plan.accommodation.inventoryEntityId,
  );
  if (offer === undefined) return undefined;
  const sourceOffer = hotelOffers(source.content).find(
    (item) => item.offerId === offer.offerId,
  );
  if (sourceOffer === undefined || !offersMatch(offer, sourceOffer)) return undefined;
  return {
    snapshot,
    inventoryEntityId: offer.offerId,
    displayName: offer.displayName,
    roomCapacity: offer.roomCapacity,
    totalStayCny: offer.totalStayCny,
    available: offer.available,
    offer,
  };
}

function weekdayAt(value: string, timeZone: string): string | undefined {
  const instant = parseZonedTimestamp(value);
  if (instant === undefined) return undefined;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "long",
    }).format(instant);
  } catch {
    return undefined;
  }
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    return undefined;
  }
  return value.slice() as string[];
}

function activityOpenByInventory(
  fixture: DreamFixture,
  activity: PlanActivity,
): boolean | undefined {
  if (activity.entityId === undefined) return activity.openAtScheduledTime;
  const snapshot = selectRequiredInventory(
    fixture,
    (item) =>
      item.entityType === "attraction" && item.entityId === activity.entityId,
  );
  if (snapshot === undefined) return undefined;
  const source = fixture.sources.find((item) => item.id === snapshot.sourceRef);
  const closedWeekdays = stringArray(
    readOwnData(snapshot.fields, "closedWeekdays"),
  );
  const sourceClosedWeekdays =
    source !== undefined && isRecord(source.content)
      ? stringArray(readOwnData(source.content, "closedWeekdays"))
      : undefined;
  if (
    closedWeekdays === undefined ||
    sourceClosedWeekdays === undefined ||
    closedWeekdays.length !== sourceClosedWeekdays.length ||
    closedWeekdays.some((day, index) => day !== sourceClosedWeekdays[index])
  ) {
    return undefined;
  }
  const weekday = weekdayAt(activity.startAt, snapshot.timezone);
  return weekday === undefined ? undefined : !closedWeekdays.includes(weekday);
}

function violatesConstraint(
  fixture: DreamFixture,
  plan: PlanVersion,
  constraint: Constraint,
): boolean {
  switch (constraint.category) {
    case "capacity": {
      const accommodation = selectedAccommodationFact(fixture, plan);
      return (
        accommodation === undefined ||
        !accommodation.available ||
        plan.accommodation.displayName !== accommodation.displayName ||
        plan.accommodation.roomCapacity !== accommodation.roomCapacity ||
        !compareConstraintValue(accommodation.roomCapacity, constraint)
      );
    }
    case "budget": {
      const accommodation = selectedAccommodationFact(fixture, plan);
      const originalHotelCost = fixture.plan.costItems.find(
        (item) => item.category === "hotel",
      );
      const patchedHotelCost = plan.costItems.find(
        (item) => item.category === "hotel",
      );
      if (
        accommodation === undefined ||
        originalHotelCost === undefined ||
        patchedHotelCost === undefined
      ) {
        return true;
      }
      const expectedTotal =
        fixture.plan.totalCny -
        originalHotelCost.amountCny +
        accommodation.totalStayCny;
      return (
        patchedHotelCost.amountCny !== accommodation.totalStayCny ||
        plan.totalCny !== expectedTotal ||
        !compareConstraintValue(plan.totalCny, constraint)
      );
    }
    case "mobility":
      return plan.days.some(
        (day) =>
          !Number.isFinite(day.walkingKm) ||
          Math.abs(
            day.activities.reduce(
              (sum, activity) => sum + activity.walkingKm,
              0,
            ) - day.walkingKm,
          ) > 1e-9 ||
          !compareConstraintValue(day.walkingKm, constraint),
      );
    case "accessibility":
      return plan.days.some(
        (day) =>
          !compareConstraintValue(day.unavoidableStairs, constraint) ||
          day.activities.some(
            (activity) =>
              !compareConstraintValue(activity.unavoidableStairs, constraint),
          ),
      );
    case "opening_hours": {
      const activities = applicableActivities(plan, constraint);
      return (
        !preservesActivityIds(fixture, plan) ||
        !preservesExplicitOpeningTargets(fixture, plan, constraint) ||
        activities.length === 0 ||
        activities.some(
          (activity) => {
            const open = activityOpenByInventory(fixture, activity);
            return (
              typeof open !== "boolean" ||
              !compareConstraintValue(open, constraint)
            );
          },
        )
      );
    }
    case "preference":
      return false;
  }
}

export interface ScenarioPatchMetrics {
  totalCny: number;
  costDelta: number;
  walkingKmDay2: number;
  roomCapacity: number;
  unavoidableStairs: boolean;
  closedAttractions: number;
}

export interface ScenarioPatchValidation {
  valid: boolean;
  hardViolations: string[];
  metrics: ScenarioPatchMetrics;
  patchedPlan: PlanVersion;
}

export function validateScenarioPatch(
  fixture: DreamFixture,
  patch: PlanPatchOperation[],
): ScenarioPatchValidation {
  const patchedPlan = applyPlanPatch(fixture.plan, patch);
  const constraints = fixture.constraints
    .filter(
      (constraint) =>
        constraint.hard &&
        constraint.confirmationStatus === "confirmed" &&
        isConstraintActiveAt(constraint, fixture.fixedClock),
    )
    .slice()
    .sort((left, right) => codePointCompare(left.id, right.id));
  const hardViolations = constraints
    .filter((constraint) => violatesConstraint(fixture, patchedPlan, constraint))
    .map((constraint) => constraint.id);
  const day2 = patchedPlan.days.find((day) => day.dayNumber === 2);
  const openingConstraints = constraints.filter(
    (constraint) => constraint.category === "opening_hours",
  );
  const openingActivities = new Map<string, PlanActivity>();
  for (const constraint of openingConstraints) {
    for (const activity of applicableActivities(patchedPlan, constraint)) {
      openingActivities.set(activity.id, activity);
    }
  }
  const closedAttractions = [...openingActivities.values()].filter(
    (activity) => activityOpenByInventory(fixture, activity) !== true,
  ).length;
  const unavoidableStairs =
    day2 === undefined ||
    day2.unavoidableStairs ||
    day2.activities.some((activity) => activity.unavoidableStairs);

  return {
    valid: hardViolations.length === 0,
    hardViolations,
    metrics: {
      totalCny: patchedPlan.totalCny,
      costDelta: patchedPlan.totalCny - fixture.plan.totalCny,
      walkingKmDay2: day2?.walkingKm ?? Number.POSITIVE_INFINITY,
      roomCapacity: patchedPlan.accommodation.roomCapacity,
      unavoidableStairs,
      closedAttractions,
    },
    patchedPlan,
  };
}

type BranchKind = "minimal_change" | "comfort_first";

interface BranchTemplate {
  kind: BranchKind;
  id: ScenarioId;
  offerId: string;
  walkingKmDay2: number;
  activityWalkingKm: number[];
  disturbanceScore: number;
}

const branchTemplates: readonly BranchTemplate[] = [
  {
    kind: "minimal_change",
    id: domainIds.scenario("scenario_minimal_change"),
    offerId: "offer_tokyo_bay_family_4_minimal",
    walkingKmDay2: 6.4,
    activityWalkingKm: [3.2, 3.2],
    disturbanceScore: 1,
  },
  {
    kind: "comfort_first",
    id: domainIds.scenario("scenario_comfort_first"),
    offerId: "offer_tokyo_accessible_family_4_comfort",
    walkingKmDay2: 4.1,
    activityWalkingKm: [2, 2.1],
    disturbanceScore: 2,
  },
];

function replacement(
  id: string,
  path: string,
  value: JsonValue,
): PlanPatchOperation {
  return { id, op: "replace", path, value };
}

function openingConflictItems(conflicts: Conflict[]): Set<string> {
  return new Set(
    conflicts
      .filter((conflict) => conflict.category === "opening_hours")
      .flatMap((conflict) => conflict.affectedPlanItems),
  );
}

function branchDay2WalkingKm(
  day2: PlanVersion["days"][number],
  template: BranchTemplate,
  activityIndex: number,
): number {
  const explicit = template.activityWalkingKm[activityIndex];
  if (explicit !== undefined) return explicit;
  if (activityIndex !== day2.activities.length - 1) return 0;
  return (
    template.walkingKmDay2 -
    template.activityWalkingKm.reduce((sum, value) => sum + value, 0)
  );
}

function branchAccommodation(
  fixture: DreamFixture,
  template: BranchTemplate,
): AccommodationFact | undefined {
  const probe = cloneJsonValue(fixture.plan);
  probe.accommodation.inventoryEntityId = template.offerId;
  return selectedAccommodationFact(fixture, probe);
}

function activityPatchValue(
  activity: PlanActivity,
  overrides: Pick<
    PlanActivity,
    "startAt" | "endAt" | "walkingKm" | "unavoidableStairs"
  >,
  keepOpenFlag: boolean,
): JsonValue {
  return {
    id: activity.id,
    title: activity.title,
    ...(activity.entityId === undefined ? {} : { entityId: activity.entityId }),
    startAt: overrides.startAt,
    endAt: overrides.endAt,
    walkingKm: overrides.walkingKm,
    unavoidableStairs: overrides.unavoidableStairs,
    ...(keepOpenFlag && activity.openAtScheduledTime !== undefined
      ? { openAtScheduledTime: activity.openAtScheduledTime }
      : {}),
  };
}

function buildBranchPatch(
  fixture: DreamFixture,
  conflicts: Conflict[],
  template: BranchTemplate,
): PlanPatchOperation[] {
  const prefix = `patch_${template.kind}`;
  const accommodation = branchAccommodation(fixture, template);
  if (accommodation === undefined) return [];
  const day2Index = fixture.plan.days.findIndex((day) => day.dayNumber === 2);
  if (day2Index < 0) return [];
  const day2 = fixture.plan.days[day2Index];
  const hotelCostIndex = fixture.plan.costItems.findIndex(
    (item) => item.category === "hotel",
  );
  const patch: PlanPatchOperation[] = [
    replacement(
      `${prefix}_total_cny`,
      "/totalCny",
      fixture.plan.totalCny -
        (fixture.plan.costItems[hotelCostIndex]?.amountCny ?? 0) +
        accommodation.totalStayCny,
    ),
    replacement(
      `${prefix}_accommodation_offer`,
      "/accommodation/inventoryEntityId",
      accommodation.inventoryEntityId,
    ),
    replacement(
      `${prefix}_accommodation_name`,
      "/accommodation/displayName",
      accommodation.displayName,
    ),
    replacement(
      `${prefix}_room_capacity`,
      "/accommodation/roomCapacity",
      accommodation.roomCapacity,
    ),
    replacement(
      `${prefix}_day_2_walking_km`,
      `/days/${day2Index}/walkingKm`,
      template.walkingKmDay2,
    ),
    replacement(
      `${prefix}_day_2_unavoidable_stairs`,
      `/days/${day2Index}/unavoidableStairs`,
      false,
    ),
  ];

  if (hotelCostIndex >= 0) {
    patch.splice(
      1,
      0,
      replacement(
        `${prefix}_hotel_cost`,
        `/costItems/${hotelCostIndex}/amountCny`,
        accommodation.totalStayCny,
      ),
    );
  }

  const openingItems = openingConflictItems(conflicts);
  const swappedDay2ActivityIndices = new Set<number>();
  const reservedPartnerPaths = new Set<string>();
  for (let dayIndex = 0; dayIndex < fixture.plan.days.length; dayIndex += 1) {
    const day = fixture.plan.days[dayIndex];
    for (
      let activityIndex = 0;
      activityIndex < day.activities.length;
      activityIndex += 1
    ) {
      const target = day.activities[activityIndex];
      if (!openingItems.has(target.id)) continue;
      const partnerLocation = fixture.plan.days
        .flatMap((candidateDay, candidateDayIndex) =>
          candidateDay.activities.map((activity, candidateActivityIndex) => ({
            activity,
            dayIndex: candidateDayIndex,
            activityIndex: candidateActivityIndex,
          })),
        )
        .find(
          (candidate) => {
            const candidatePath =
              `/days/${candidate.dayIndex}/activities/${candidate.activityIndex}`;
            return (
              candidate.dayIndex > dayIndex &&
              !reservedPartnerPaths.has(candidatePath) &&
              !openingItems.has(candidate.activity.id) &&
              activityOpenByInventory(fixture, {
                ...target,
                startAt: candidate.activity.startAt,
                endAt: candidate.activity.endAt,
              }) === true
            );
          },
        );
      if (partnerLocation === undefined) continue;
      reservedPartnerPaths.add(
        `/days/${partnerLocation.dayIndex}/activities/${partnerLocation.activityIndex}`,
      );

      const targetWalkingKm =
        dayIndex === day2Index
          ? branchDay2WalkingKm(day2, template, activityIndex)
          : target.walkingKm;
      patch.push(
        replacement(
          `${prefix}_move_partner_to_${target.id}`,
          `/days/${dayIndex}/activities/${activityIndex}`,
          activityPatchValue(
            partnerLocation.activity,
            {
              startAt: target.startAt,
              endAt: target.endAt,
              walkingKm: targetWalkingKm,
              unavoidableStairs: false,
            },
            true,
          ),
        ),
        replacement(
          `${prefix}_reschedule_${target.id}`,
          `/days/${partnerLocation.dayIndex}/activities/${partnerLocation.activityIndex}`,
          activityPatchValue(
            target,
            {
              startAt: partnerLocation.activity.startAt,
              endAt: partnerLocation.activity.endAt,
              walkingKm: partnerLocation.activity.walkingKm,
              unavoidableStairs: false,
            },
            false,
          ),
        ),
      );
      if (dayIndex === day2Index) {
        swappedDay2ActivityIndices.add(activityIndex);
      }
    }
  }

  day2.activities.forEach((activity, activityIndex) => {
    if (swappedDay2ActivityIndices.has(activityIndex)) return;
    const walkingKm = branchDay2WalkingKm(day2, template, activityIndex);
    patch.push(
      replacement(
        `${prefix}_day_2_activity_${activityIndex}_walking_km`,
        `/days/${day2Index}/activities/${activityIndex}/walkingKm`,
        walkingKm,
      ),
      replacement(
        `${prefix}_day_2_activity_${activityIndex}_unavoidable_stairs`,
        `/days/${day2Index}/activities/${activityIndex}/unavoidableStairs`,
        false,
      ),
    );
  });

  return patch;
}

function statusRank(status: TimeStatus): number {
  if (status === "current") return 0;
  if (status === "unknown") return 2;
  return 1;
}

function selectRequiredInventory(
  fixture: DreamFixture,
  predicate: (snapshot: InventorySnapshot) => boolean,
): InventorySnapshot | undefined {
  const candidates = fixture.inventory.filter(predicate).slice();
  candidates.sort((left, right) => {
    const leftStatus = combineTimeStatuses([
      getInventoryTimeStatus(left, fixture.fixedClock, fixture.timezone),
      sourceTimeStatus(fixture, left),
    ]);
    const rightStatus = combineTimeStatuses([
      getInventoryTimeStatus(right, fixture.fixedClock, fixture.timezone),
      sourceTimeStatus(fixture, right),
    ]);
    const statusDifference =
      statusRank(leftStatus) - statusRank(rightStatus);
    const leftInstant = parseZonedTimestamp(left.asOf);
    const rightInstant = parseZonedTimestamp(right.asOf);
    const newestFirst =
      leftInstant === undefined && rightInstant !== undefined
        ? 1
        : leftInstant !== undefined && rightInstant === undefined
          ? -1
          : leftInstant === undefined || rightInstant === undefined
            ? 0
            : rightInstant - leftInstant;
    return statusDifference || newestFirst || codePointCompare(left.id, right.id);
  });
  return candidates[0];
}

function sourceTimeStatus(
  fixture: DreamFixture,
  snapshot: InventorySnapshot,
): TimeStatus {
  const source = fixture.sources.find((item) => item.id === snapshot.sourceRef);
  if (
    source === undefined ||
    source.asOf === undefined ||
    source.expiresAt === undefined
  ) {
    return "unknown";
  }
  return getInventoryTimeStatus(
    { ...snapshot, asOf: source.asOf, expiresAt: source.expiresAt },
    fixture.fixedClock,
    fixture.timezone,
  );
}

function combineTimeStatuses(statuses: TimeStatus[]): TimeStatus {
  if (statuses.length === 0 || statuses.includes("unknown")) return "unknown";
  if (statuses.includes("expired")) return "expired";
  if (statuses.includes("stale")) return "stale";
  return "current";
}

function requiredDynamicPremiseStatus(
  fixture: DreamFixture,
  plan: PlanVersion,
  accommodation: AccommodationFact | undefined,
  premiseClaims: Claim[],
): TimeStatus {
  const required = selectedDynamicInventory(
    fixture,
    plan,
    accommodation,
    activeHardConstraints(fixture),
  );
  const statuses = required.flatMap((snapshot) => [
    getInventoryTimeStatus(snapshot, fixture.fixedClock, fixture.timezone),
    sourceTimeStatus(fixture, snapshot),
  ]);
  if (accommodation?.offer !== undefined) {
    statuses.push(
      getInventoryTimeStatus(
        {
          ...accommodation.snapshot,
          asOf: accommodation.offer.asOf,
          expiresAt: accommodation.offer.expiresAt,
        },
        fixture.fixedClock,
        fixture.timezone,
      ),
    );
  }
  statuses.push(
    ...premiseClaims.map((claim) =>
      getClaimTimeStatus(claim, fixture.fixedClock),
    ),
  );
  return combineTimeStatuses(statuses);
}

function getClaimTimeStatus(claim: Claim, fixedClock: string): TimeStatus {
  const clock = parseZonedTimestamp(fixedClock);
  const recordedAt = parseZonedTimestamp(claim.recordedAt);
  const validFrom =
    claim.validFrom === undefined
      ? undefined
      : parseZonedTimestamp(claim.validFrom);
  const validTo =
    claim.validTo === undefined ? undefined : parseZonedTimestamp(claim.validTo);
  if (clock === undefined || recordedAt === undefined) return "unknown";
  if (claim.validFrom !== undefined && validFrom === undefined) {
    return "unknown";
  }
  if (claim.validTo !== undefined && validTo === undefined) return "unknown";
  if (
    validFrom !== undefined &&
    validTo !== undefined &&
    validTo <= validFrom
  ) {
    return "unknown";
  }
  if (validTo !== undefined && validTo <= clock) return "expired";
  if (clock < recordedAt || (validFrom !== undefined && clock < validFrom)) {
    return "unknown";
  }
  return "current";
}

function isClaimCurrent(claim: Claim, fixedClock: string): boolean {
  return getClaimTimeStatus(claim, fixedClock) === "current";
}

function claimRecordedInstant(claim: Claim): number | undefined {
  return parseZonedTimestamp(claim.recordedAt);
}

type ExplicitPreference = BranchKind | "none";

interface ExplicitPreferenceResolution {
  value: ExplicitPreference;
  premiseClaims: Claim[];
}

function preferenceFromClaim(claim: Claim): ExplicitPreference {
  if (!/(?:prefers?|preference|intent)/iu.test(claim.predicate)) return "none";
  if (claim.value === false || claim.value === null) return "none";
  const normalized = `${claim.predicate} ${String(claim.value)}`.toLowerCase();
  if (/(?:comfort|relax|low[_ -]?walk|slow[_ -]?pace)/u.test(normalized)) {
    return "comfort_first";
  }
  if (/(?:minimal[_ -]?change|preserve|keep[_ -]?plan)/u.test(normalized)) {
    return "minimal_change";
  }
  return "none";
}

function currentExplicitPreference(
  fixture: DreamFixture,
): ExplicitPreferenceResolution {
  const scopeRank: Record<Claim["scope"], number> = {
    session: 0,
    trip: 1,
    "family-trip": 2,
    traveler: 3,
    global: 4,
  };
  const eligible = fixture.claims
    .filter(
      (claim) =>
        claim.kind === "declared" &&
        (claim.status === "active" || claim.status === "confirmed") &&
        claim.allowedUses.includes("ranking") &&
        claimRecordedInstant(claim) !== undefined &&
        isClaimCurrent(claim, fixture.fixedClock) &&
        preferenceFromClaim(claim) !== "none",
    )
    .slice()
    .sort(
      (left, right) =>
        scopeRank[left.scope] - scopeRank[right.scope] ||
        claimRecordedInstant(right)! - claimRecordedInstant(left)! ||
        codePointCompare(left.id, right.id),
    );
  const winner = eligible[0];
  if (winner === undefined) return { value: "none", premiseClaims: [] };
  const winnerPreference = preferenceFromClaim(winner);
  const tied = eligible.filter(
    (claim) =>
      scopeRank[claim.scope] === scopeRank[winner.scope] &&
      claimRecordedInstant(claim) === claimRecordedInstant(winner),
  );
  if (new Set(tied.map(preferenceFromClaim)).size > 1) {
    return { value: "none", premiseClaims: tied };
  }
  return { value: winnerPreference, premiseClaims: tied };
}

function activeHardConstraints(fixture: DreamFixture): Constraint[] {
  return fixture.constraints
    .filter(
      (constraint) =>
        constraint.hard &&
        constraint.confirmationStatus === "confirmed" &&
        isConstraintActiveAt(constraint, fixture.fixedClock),
    )
    .slice()
    .sort((left, right) => codePointCompare(left.id, right.id));
}

function assertClaimProvenance(
  fixture: DreamFixture,
  claimId: Constraint["sourceClaimIds"][number],
): Claim {
  const claim = fixture.claims.find((item) => item.id === claimId);
  if (claim === undefined) {
    throw new TypeError(`scenario provenance missing claim ${claimId}`);
  }
  if (claim.evidenceRefs.length === 0) {
    throw new TypeError(`scenario provenance missing anchor for claim ${claimId}`);
  }
  for (const evidenceRef of claim.evidenceRefs) {
    const anchor = fixture.evidenceAnchors.find((item) => item.id === evidenceRef);
    if (anchor === undefined) {
      throw new TypeError(`scenario provenance missing anchor ${evidenceRef}`);
    }
    if (!fixture.sources.some((source) => source.id === anchor.sourceRefId)) {
      throw new TypeError(
        `scenario provenance missing source ${anchor.sourceRefId}`,
      );
    }
  }
  return claim;
}

function selectedPremiseClaims(
  fixture: DreamFixture,
  rankingClaims: Claim[],
): Claim[] {
  const selected = new Map<Claim["id"], Claim>();
  for (const constraint of activeHardConstraints(fixture)) {
    if (constraint.sourceClaimIds.length === 0) {
      throw new TypeError(
        `scenario provenance missing claim for constraint ${constraint.id}`,
      );
    }
    for (const claimId of constraint.sourceClaimIds) {
      const claim = assertClaimProvenance(fixture, claimId);
      selected.set(claim.id, claim);
    }
  }
  for (const rankingClaim of rankingClaims) {
    const claim = assertClaimProvenance(fixture, rankingClaim.id);
    selected.set(claim.id, claim);
  }
  return [...selected.values()].sort((left, right) =>
    codePointCompare(left.id, right.id),
  );
}

function conflictInputSignature(conflicts: Conflict[]): string {
  return JSON.stringify(
    conflicts
      .map((conflict) => ({
        id: conflict.id,
        category: conflict.category,
        claimIds: conflict.claimIds.slice().sort(codePointCompare),
        constraintIds: conflict.constraintIds.slice().sort(codePointCompare),
        evidenceRefs: conflict.evidenceRefs.slice().sort(codePointCompare),
        severity: conflict.severity,
        resolutionPolicy: conflict.resolutionPolicy,
        status: conflict.status,
        affectedPlanItems: conflict.affectedPlanItems
          .slice()
          .sort(codePointCompare),
      }))
      .sort((left, right) => codePointCompare(left.id, right.id)),
  );
}

function assertScenarioProvenance(
  fixture: DreamFixture,
  conflicts: Conflict[],
): void {
  const detectedConflicts = detectConflicts(fixture);
  if (
    conflictInputSignature(conflicts) !==
    conflictInputSignature(detectedConflicts)
  ) {
    throw new TypeError(
      "scenario conflict provenance does not match detected conflicts",
    );
  }
  const constraintsById = new Map(
    fixture.constraints.map((constraint) => [constraint.id, constraint]),
  );
  const claimsById = new Map(fixture.claims.map((claim) => [claim.id, claim]));
  const anchorsById = new Map(
    fixture.evidenceAnchors.map((anchor) => [anchor.id, anchor]),
  );
  const sourceIds = new Set(fixture.sources.map((source) => source.id));
  const knownPlanItems = new Set([
    fixture.plan.id,
    fixture.plan.accommodation.id,
    ...fixture.plan.days.map((day) => day.id),
    ...fixture.plan.days.flatMap((day) =>
      day.activities.flatMap((activity) => [activity.id, activity.entityId ?? ""]),
    ),
  ]);

  for (const conflict of conflicts) {
    if (
      conflict.claimIds.length === 0 ||
      conflict.constraintIds.length === 0 ||
      conflict.evidenceRefs.length === 0
    ) {
      throw new TypeError(`scenario provenance incomplete for conflict ${conflict.id}`);
    }
    const referencedClaims = new Set<string>();
    for (const constraintId of conflict.constraintIds) {
      const constraint = constraintsById.get(constraintId);
      if (constraint === undefined) {
        throw new TypeError(
          `scenario provenance missing constraint ${constraintId}`,
        );
      }
      for (const claimId of constraint.sourceClaimIds) {
        referencedClaims.add(claimId);
        if (!conflict.claimIds.includes(claimId)) {
          throw new TypeError(
            `scenario provenance conflict ${conflict.id} omits claim ${claimId}`,
          );
        }
      }
    }
    for (const claimId of conflict.claimIds) {
      const claim = claimsById.get(claimId);
      if (claim === undefined || !referencedClaims.has(claimId)) {
        throw new TypeError(`scenario provenance invalid claim ${claimId}`);
      }
      for (const evidenceRef of claim.evidenceRefs) {
        if (!conflict.evidenceRefs.includes(evidenceRef)) {
          throw new TypeError(
            `scenario provenance conflict ${conflict.id} omits anchor ${evidenceRef}`,
          );
        }
      }
    }
    for (const evidenceRef of conflict.evidenceRefs) {
      const anchor = anchorsById.get(evidenceRef);
      if (anchor === undefined) {
        throw new TypeError(`scenario provenance missing anchor ${evidenceRef}`);
      }
      if (!sourceIds.has(anchor.sourceRefId)) {
        throw new TypeError(
          `scenario provenance missing source ${anchor.sourceRefId}`,
        );
      }
    }
    for (const affectedItem of conflict.affectedPlanItems) {
      if (!knownPlanItems.has(affectedItem)) {
        throw new TypeError(
          `scenario provenance missing affected plan item ${affectedItem}`,
        );
      }
    }
  }
}

function openingInventoryPremises(
  fixture: DreamFixture,
  plan: PlanVersion,
  constraints: Constraint[],
): InventorySnapshot[] {
  const selected = new Map<string, InventorySnapshot>();
  for (const constraint of constraints) {
    if (constraint.category !== "opening_hours") continue;
    for (const activity of applicableActivities(plan, constraint)) {
      if (activity.entityId === undefined) continue;
      const snapshot = selectRequiredInventory(
        fixture,
        (item) =>
          item.entityType === "attraction" && item.entityId === activity.entityId,
      );
      if (snapshot === undefined) {
        throw new TypeError(
          `scenario provenance missing inventory for ${activity.entityId}`,
        );
      }
      selected.set(snapshot.id, snapshot);
    }
  }
  return [...selected.values()].sort((left, right) =>
    codePointCompare(left.id, right.id),
  );
}

function selectedDynamicInventory(
  fixture: DreamFixture,
  plan: PlanVersion,
  accommodation: AccommodationFact | undefined,
  constraints: Constraint[],
): InventorySnapshot[] {
  const hotel = accommodation?.snapshot ?? selectedHotelSnapshot(fixture);
  if (hotel === undefined) {
    throw new TypeError("scenario provenance missing hotel inventory");
  }
  const selected = new Map<string, InventorySnapshot>([[hotel.id, hotel]]);
  for (const snapshot of openingInventoryPremises(fixture, plan, constraints)) {
    selected.set(snapshot.id, snapshot);
  }
  return [...selected.values()].sort((left, right) =>
    codePointCompare(left.id, right.id),
  );
}

function factualPremises(
  fixture: DreamFixture,
  plan: PlanVersion,
  accommodation: AccommodationFact | undefined,
  premiseClaims: Claim[],
): FactualPremiseId[] {
  const constraints = activeHardConstraints(fixture);
  const inventory = selectedDynamicInventory(
    fixture,
    plan,
    accommodation,
    constraints,
  );
  for (const snapshot of inventory) {
    if (!fixture.sources.some((source) => source.id === snapshot.sourceRef)) {
      throw new TypeError(
        `scenario provenance missing source ${snapshot.sourceRef}`,
      );
    }
  }

  return stableUnique<FactualPremiseId>([
    fixture.plan.id,
    ...constraints.map((constraint) => constraint.id),
    ...premiseClaims.map((claim) => claim.id),
    ...inventory.map((snapshot) => snapshot.id),
    ...inventory.map((snapshot) => snapshot.sourceRef),
  ]);
}

function makeAssumptions(
  scenarioId: ScenarioId,
  branch: BranchKind,
  premiseIds: FactualPremiseId[],
): ScenarioAssumption[] {
  return [
    {
      id: domainIds.simulation(`sim_${branch}_room_capacity`),
      scenarioId,
      sourcePremiseIds: premiseIds.slice(),
      name: "alternative_room_capacity",
      value: 4,
      unit: "people",
      hypothetical: true,
      expiresWithRun: true,
    },
    {
      id: domainIds.simulation(`sim_${branch}_accessible_route`),
      scenarioId,
      sourcePremiseIds: premiseIds.slice(),
      name: "alternative_route_has_unavoidable_stairs",
      value: false,
      hypothetical: true,
      expiresWithRun: true,
    },
    {
      id: domainIds.simulation(`sim_${branch}_rescheduled_attraction_open`),
      scenarioId,
      sourcePremiseIds: premiseIds.slice(),
      name: "rescheduled_attraction_open",
      value: true,
      hypothetical: true,
      expiresWithRun: true,
    },
  ];
}

function makeSimulationValues(
  scenarioId: ScenarioId,
  branch: BranchKind,
  premiseIds: FactualPremiseId[],
  metrics: ScenarioPatchMetrics,
): SimulationValue[] {
  return [
    ["total_cny", metrics.totalCny, "CNY"],
    ["cost_delta_cny", metrics.costDelta, "CNY"],
    ["day_2_walking_km", metrics.walkingKmDay2, "km"],
    ["room_capacity", metrics.roomCapacity, "people"],
    ["unavoidable_stairs", metrics.unavoidableStairs, undefined],
    ["closed_attractions", metrics.closedAttractions, "count"],
  ].map(([name, value, unit]) => ({
    id: domainIds.simulation(`sim_${branch}_${name}`),
    scenarioId,
    sourcePremiseIds: premiseIds.slice(),
    name: String(name),
    value: value as string | number | boolean,
    ...(unit === undefined ? {} : { unit: String(unit) }),
    hypothetical: true,
    expiresWithRun: true,
  }));
}

function evaluateBranch(
  fixture: DreamFixture,
  conflicts: Conflict[],
  template: BranchTemplate,
  preference: ExplicitPreferenceResolution,
): Scenario {
  const accommodation = branchAccommodation(fixture, template);
  const patch = buildBranchPatch(fixture, conflicts, template);
  const validation = validateScenarioPatch(fixture, patch);
  const premiseClaims = selectedPremiseClaims(
    fixture,
    preference.premiseClaims,
  );
  const premiseStatus = requiredDynamicPremiseStatus(
    fixture,
    validation.patchedPlan,
    accommodation,
    premiseClaims,
  );
  const preferencePenalty =
    preference.value === "none" || preference.value === template.kind ? 0 : 1;
  const riskScore = premiseStatus === "current" ? 0 : statusRank(premiseStatus);
  const rankKey: Array<string | number> = [
    validation.hardViolations.length,
    riskScore,
    preferencePenalty,
    template.disturbanceScore,
    validation.metrics.totalCny,
    template.id,
  ];
  const premiseIds = factualPremises(
    fixture,
    validation.patchedPlan,
    accommodation,
    premiseClaims,
  );
  const metrics = {
    ...validation.metrics,
    riskScore,
    preferencePenalty,
    disturbanceScore: template.disturbanceScore,
  } as unknown as Record<string, number>;
  const common = {
    id: template.id,
    hypothesisIds: [],
    assumptions: makeAssumptions(template.id, template.kind, premiseIds),
    simulationValues: makeSimulationValues(
      template.id,
      template.kind,
      premiseIds,
      validation.metrics,
    ),
    patch,
    metrics,
    hardViolations: validation.hardViolations,
    warnings:
      premiseStatus === "current"
        ? []
        : [`dynamic_inventory_${premiseStatus}`],
    rankKey,
    hypothetical: true as const,
  };

  if (!validation.valid) {
    return {
      ...common,
      status: "not_feasible",
      feasible: false,
      zeroHardConflict: false,
    };
  }
  if (premiseStatus === "unknown") {
    return {
      ...common,
      status: "planning_only",
      feasible: false,
      zeroHardConflict: false,
    };
  }
  if (premiseStatus !== "current") {
    return {
      ...common,
      status: "needs_refresh",
      feasible: false,
      zeroHardConflict: false,
    };
  }
  return {
    ...common,
    status: "feasible",
    feasible: true,
    zeroHardConflict: true,
  };
}

export function simulateScenarios(
  fixture: DreamFixture,
  conflicts: Conflict[],
): Scenario[] {
  assertScenarioProvenance(fixture, conflicts);
  const categories = new Set(conflicts.map((conflict) => conflict.category));
  if (
    !categories.has("capacity") ||
    !categories.has("mobility") ||
    !categories.has("opening_hours")
  ) {
    return [];
  }

  const stableConflicts = conflicts
    .slice()
    .sort((left, right) => codePointCompare(left.id, right.id));
  const preference = currentExplicitPreference(fixture);

  return branchTemplates
    .map((template) =>
      evaluateBranch(
        fixture,
        stableConflicts,
        template,
        preference,
      ),
    )
    .filter((scenario) => scenario.hardViolations.length === 0)
    .sort(compareScenarioRank);
}
