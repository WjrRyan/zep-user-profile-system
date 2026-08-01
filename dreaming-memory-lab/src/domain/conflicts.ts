import type {
  Claim,
  Conflict,
  Constraint,
  DreamFixture,
  EvidenceAnchorId,
  InventorySnapshot,
  TimeStatus,
} from "./types";
import { domainIds } from "./types";

const rfc3339WithZone =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|([+-])(\d{2}):(\d{2}))$/u;

const codePointCompare = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

function stableUnique<T extends string>(items: Iterable<T>): T[] {
  return [...new Set(items)].sort(codePointCompare);
}

export function parseZonedTimestamp(value: string): number | undefined {
  const match = rfc3339WithZone.exec(value);
  if (match === null) return undefined;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = match[8] === undefined ? 0 : Number(match[8]);
  const offsetMinute = match[9] === undefined ? 0 : Number(match[9]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  const maximumDay = daysInMonth[month - 1] ?? 0;
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > maximumDay ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59
  ) {
    return undefined;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function requiredConstraintTimestamp(
  value: string,
  field: "fixedClock" | "validFrom" | "validTo",
): number {
  const parsed = parseZonedTimestamp(value);
  if (parsed === undefined) {
    throw new TypeError(`constraint ${field} must be a zoned RFC3339 time`);
  }
  return parsed;
}

export function isConstraintActiveAt(
  constraint: Constraint,
  fixedClock: string,
): boolean {
  const clock = requiredConstraintTimestamp(fixedClock, "fixedClock");
  const validFrom =
    constraint.validFrom === undefined
      ? undefined
      : requiredConstraintTimestamp(constraint.validFrom, "validFrom");
  const validTo =
    constraint.validTo === undefined
      ? undefined
      : requiredConstraintTimestamp(constraint.validTo, "validTo");

  if (
    validFrom !== undefined &&
    validTo !== undefined &&
    validTo <= validFrom
  ) {
    throw new TypeError("constraint validity time window must have validFrom < validTo");
  }
  return (
    (validFrom === undefined || validFrom <= clock) &&
    (validTo === undefined || clock < validTo)
  );
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function getInventoryTimeStatus(
  snapshot: InventorySnapshot,
  fixedClock: string,
  fixtureTimeZone: string,
): TimeStatus {
  if (
    !isValidTimeZone(fixtureTimeZone) ||
    !isValidTimeZone(snapshot.timezone)
  ) {
    return "unknown";
  }

  const clock = parseZonedTimestamp(fixedClock);
  const asOf = parseZonedTimestamp(snapshot.asOf);
  const expiresAt = parseZonedTimestamp(snapshot.expiresAt);

  if (
    clock === undefined ||
    asOf === undefined ||
    expiresAt === undefined ||
    expiresAt <= asOf
  ) {
    return "unknown";
  }

  if (clock < asOf) return "stale";
  if (clock >= expiresAt) return "expired";
  return "current";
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

function currentInventory(
  context: DreamFixture,
  predicate: (snapshot: InventorySnapshot) => boolean,
): InventorySnapshot | undefined {
  return context.inventory
    .filter(
      (snapshot) =>
        predicate(snapshot) &&
        getInventoryTimeStatus(snapshot, context.fixedClock, context.timezone) ===
          "current" &&
        getInventorySourceTimeStatus(context, snapshot) === "current",
    )
    .slice()
    .sort((left, right) => {
      const leftInstant = parseZonedTimestamp(left.asOf);
      const rightInstant = parseZonedTimestamp(right.asOf);
      const newestFirst =
        leftInstant === undefined || rightInstant === undefined
          ? 0
          : rightInstant - leftInstant;
      return newestFirst || codePointCompare(left.id, right.id);
    })[0];
}

function getInventorySourceTimeStatus(
  context: DreamFixture,
  snapshot: InventorySnapshot,
): TimeStatus {
  const source = context.sources.find((item) => item.id === snapshot.sourceRef);
  if (
    source === undefined ||
    source.asOf === undefined ||
    source.expiresAt === undefined
  ) {
    return "unknown";
  }
  return getInventoryTimeStatus(
    { ...snapshot, asOf: source.asOf, expiresAt: source.expiresAt },
    context.fixedClock,
    context.timezone,
  );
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

function hardConstraints(
  context: DreamFixture,
  predicate: (constraint: Constraint) => boolean,
): Constraint[] {
  return context.constraints
    .filter(
      (constraint) =>
        constraint.hard &&
        constraint.confirmationStatus === "confirmed" &&
        isConstraintActiveAt(constraint, context.fixedClock) &&
        predicate(constraint),
    )
    .slice()
    .sort((left, right) => codePointCompare(left.id, right.id));
}

interface ConflictDependencies {
  claimIds: Conflict["claimIds"];
  constraintIds: Conflict["constraintIds"];
  evidenceRefs: Conflict["evidenceRefs"];
}

function collectDependencies(
  context: DreamFixture,
  constraints: Constraint[],
  objectiveEvidence: EvidenceAnchorId[] = [],
): ConflictDependencies {
  const claimsById = new Map(context.claims.map((claim) => [claim.id, claim]));
  const evidenceById = new Map(
    context.evidenceAnchors.map((anchor) => [anchor.id, anchor]),
  );
  const sourceIds = new Set(context.sources.map((source) => source.id));
  const claims: Claim[] = [];

  for (const constraint of constraints) {
    if (constraint.sourceClaimIds.length === 0) {
      throw new TypeError(
        `conflict provenance missing claim for constraint ${constraint.id}`,
      );
    }
    for (const claimId of constraint.sourceClaimIds) {
      const claim = claimsById.get(claimId);
      if (claim === undefined) {
        throw new TypeError(`conflict provenance missing claim ${claimId}`);
      }
      if (claim.evidenceRefs.length === 0) {
        throw new TypeError(`conflict provenance missing anchor for claim ${claimId}`);
      }
      claims.push(claim);
    }
  }

  const evidenceRefs = stableUnique([
    ...claims.flatMap((claim) => claim.evidenceRefs),
    ...objectiveEvidence,
  ]);
  for (const evidenceRef of evidenceRefs) {
    const anchor = evidenceById.get(evidenceRef);
    if (anchor === undefined) {
      throw new TypeError(`conflict provenance missing anchor ${evidenceRef}`);
    }
    if (!sourceIds.has(anchor.sourceRefId)) {
      throw new TypeError(
        `conflict provenance missing source ${anchor.sourceRefId} for ${evidenceRef}`,
      );
    }
  }

  return {
    claimIds: stableUnique(claims.map((claim) => claim.id)),
    constraintIds: stableUnique(constraints.map((constraint) => constraint.id)),
    evidenceRefs,
  };
}

function inventoryEvidence(
  context: DreamFixture,
  snapshot: InventorySnapshot | undefined,
  predicates: ReadonlySet<string>,
): EvidenceAnchorId[] {
  if (snapshot === undefined) return [];
  const evidence = context.evidenceAnchors
    .filter(
      (anchor) =>
        anchor.sourceRefId === snapshot.sourceRef && predicates.has(anchor.predicate),
    )
    .map((anchor) => anchor.id);
  if (evidence.length === 0) {
    throw new TypeError(
      `conflict provenance missing objective anchor for inventory ${snapshot.id}`,
    );
  }
  return evidence;
}

function planEvidence(
  context: DreamFixture,
  predicates: ReadonlySet<string>,
): EvidenceAnchorId[] {
  const planSourceIds = new Set(
    context.sources
      .filter((source) => source.sourceType === "plan")
      .map((source) => source.id),
  );
  const evidence = context.evidenceAnchors
    .filter(
      (anchor) =>
        planSourceIds.has(anchor.sourceRefId) && predicates.has(anchor.predicate),
    )
    .map((anchor) => anchor.id);
  if (evidence.length === 0) {
    throw new TypeError("conflict provenance missing objective anchor for plan");
  }
  return evidence;
}

function detectCapacityConflict(context: DreamFixture): Conflict[] {
  const constraints = hardConstraints(
    context,
    (constraint) => constraint.category === "capacity",
  );
  if (constraints.length === 0) return [];

  const hotel = currentInventory(
    context,
    (snapshot) =>
      snapshot.entityType === "hotel" &&
      snapshot.entityId === context.plan.accommodation.inventoryEntityId,
  );
  const inventoryCapacity =
    hotel === undefined ? undefined : readOwnData(hotel.fields, "roomCapacity");
  const roomCapacity =
    typeof inventoryCapacity === "number" && Number.isFinite(inventoryCapacity)
      ? inventoryCapacity
      : context.plan.accommodation.roomCapacity;
  const violated = constraints.filter(
    (constraint) => !compareConstraintValue(roomCapacity, constraint),
  );
  if (violated.length === 0) return [];

  return [
    {
      id: domainIds.conflict("conflict_capacity_hotel_room"),
      category: "capacity",
      ...collectDependencies(
        context,
        violated,
        inventoryEvidence(
          context,
          hotel,
          new Set(["inventory.room_capacity"]),
        ),
      ),
      severity: "blocking",
      resolutionPolicy: "replace_with_capacity_compliant_room",
      status: "open",
      affectedPlanItems: [context.plan.accommodation.id],
    },
  ];
}

function detectBudgetConflict(context: DreamFixture): Conflict[] {
  const constraints = hardConstraints(
    context,
    (constraint) => constraint.category === "budget",
  );
  const violated = constraints.filter(
    (constraint) => !compareConstraintValue(context.plan.totalCny, constraint),
  );
  if (violated.length === 0) return [];

  return [
    {
      id: domainIds.conflict("conflict_budget_total_cny"),
      category: "budget",
      ...collectDependencies(
        context,
        violated,
        planEvidence(context, new Set(["plan.total_cny"])),
      ),
      severity: "blocking",
      resolutionPolicy: "reduce_total_below_confirmed_budget_ceiling",
      status: "open",
      affectedPlanItems: [context.plan.id],
    },
  ];
}

function detectMobilityConflict(context: DreamFixture): Conflict[] {
  const walkingConstraints = hardConstraints(
    context,
    (constraint) => constraint.category === "mobility",
  );
  const stairConstraints = hardConstraints(
    context,
    (constraint) => constraint.category === "accessibility",
  );
  const orderedDays = context.plan.days
    .slice()
    .sort(
      (left, right) =>
        left.dayNumber - right.dayNumber || codePointCompare(left.id, right.id),
    );
  const violatedWalking = walkingConstraints.filter((constraint) =>
    orderedDays.some(
      (day) => !compareConstraintValue(day.walkingKm, constraint),
    ),
  );
  const violatedStairs = stairConstraints.filter((constraint) =>
    orderedDays.some(
      (day) =>
        !compareConstraintValue(day.unavoidableStairs, constraint) ||
        day.activities.some(
          (activity) =>
            !compareConstraintValue(activity.unavoidableStairs, constraint),
        ),
    ),
  );
  const violated = [...violatedWalking, ...violatedStairs];
  if (violated.length === 0) return [];

  const affectedDays = orderedDays.filter(
    (day) =>
      violatedWalking.some(
        (constraint) => !compareConstraintValue(day.walkingKm, constraint),
      ) ||
      violatedStairs.some(
        (constraint) =>
          !compareConstraintValue(day.unavoidableStairs, constraint) ||
          day.activities.some(
            (activity) =>
              !compareConstraintValue(activity.unavoidableStairs, constraint),
          ),
      ),
  );
  const affectedItems = stableUnique([
    ...affectedDays.map((day) => day.id),
    ...affectedDays.flatMap((day) =>
      day.activities
        .filter((activity) =>
          violatedStairs.some(
            (constraint) =>
              !compareConstraintValue(activity.unavoidableStairs, constraint),
          ),
        )
        .map((activity) => activity.id),
    ),
  ]);
  const firstDay = affectedDays[0];
  const suffix = firstDay === undefined ? "itinerary" : `day_${firstDay.dayNumber}`;

  return [
    {
      id: domainIds.conflict(`conflict_mobility_${suffix}`),
      category: "mobility",
      ...collectDependencies(context, violated),
      severity: "blocking",
      resolutionPolicy: "reduce_walking_and_remove_unavoidable_stairs",
      status: "open",
      affectedPlanItems: affectedItems,
    },
  ];
}

function constraintActivities(
  context: DreamFixture,
  constraint: Constraint,
): Array<{ id: string; entityId?: string; openAtScheduledTime?: boolean }> {
  const allActivities = context.plan.days.flatMap((day) => day.activities);
  const explicitTargets = new Set(
    constraint.appliesTo.filter((id) => id !== context.plan.id),
  );
  if (explicitTargets.size === 0) {
    return allActivities.filter(
      (activity) =>
        activity.entityId !== undefined || activity.openAtScheduledTime !== undefined,
    );
  }
  return allActivities.filter(
    (activity) =>
      explicitTargets.has(activity.id) ||
      (activity.entityId !== undefined && explicitTargets.has(activity.entityId)),
  );
}

function detectOpeningHoursConflict(context: DreamFixture): Conflict[] {
  const constraints = hardConstraints(
    context,
    (constraint) => constraint.category === "opening_hours",
  );
  const violatedConstraints: Constraint[] = [];
  const affectedItems = new Set<string>();
  const usedSnapshots = new Map<string, InventorySnapshot>();

  for (const constraint of constraints) {
    let hasViolation = false;
    for (const activity of constraintActivities(context, constraint)) {
      const snapshot =
        activity.entityId === undefined
          ? undefined
          : currentInventory(
              context,
              (item) =>
                item.entityType === "attraction" &&
                item.entityId === activity.entityId,
            );
      const inventoryOpen =
        snapshot === undefined
          ? undefined
          : readOwnData(snapshot.fields, "openAtScheduledTime");
      const openAtScheduledTime =
        typeof inventoryOpen === "boolean"
          ? inventoryOpen
          : activity.openAtScheduledTime;
      const valid =
        typeof openAtScheduledTime === "boolean" &&
        compareConstraintValue(openAtScheduledTime, constraint);
      if (!valid) {
        hasViolation = true;
        affectedItems.add(activity.id);
        if (snapshot !== undefined) usedSnapshots.set(snapshot.id, snapshot);
      }
    }
    if (hasViolation) violatedConstraints.push(constraint);
  }

  if (violatedConstraints.length === 0) return [];
  const objectiveEvidence = [...usedSnapshots.values()].flatMap((snapshot) =>
    inventoryEvidence(
      context,
      snapshot,
      new Set([
        "inventory.closed_weekday",
        "inventory.open_at_scheduled_time",
      ]),
    ),
  );
  const firstActivity = [...affectedItems].sort(codePointCompare)[0];
  const suffix =
    firstActivity === undefined
      ? "itinerary"
      : firstActivity.replace(/^activity_/u, "");

  return [
    {
      id: domainIds.conflict(`conflict_opening_hours_${suffix}`),
      category: "opening_hours",
      ...collectDependencies(context, violatedConstraints, objectiveEvidence),
      severity: "blocking",
      resolutionPolicy: "reschedule_or_replace_closed_attraction",
      status: "open",
      affectedPlanItems: [...affectedItems].sort(codePointCompare),
    },
  ];
}

export function detectConflicts(context: DreamFixture): Conflict[] {
  return [
    ...detectCapacityConflict(context),
    ...detectBudgetConflict(context),
    ...detectMobilityConflict(context),
    ...detectOpeningHoursConflict(context),
  ].sort((left, right) => codePointCompare(left.id, right.id));
}
