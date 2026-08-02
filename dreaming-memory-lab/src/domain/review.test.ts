import { beforeAll, describe, expect, it } from "vitest";

import { DeterministicAdapter } from "../adapters/DeterministicAdapter";
import { tokyoFixture } from "../data/tokyoFixture";
import {
  computeProposalIdempotencyKey,
  computeProposalValidationSignature,
  runDream,
  type DreamRunResult,
} from "./runDream";
import {
  acceptProposal,
  confirmMemory,
  createLabProjection,
  deferMemory,
  deleteMemory,
  expireMemory,
  isPlanUndoResolution,
  rejectMemory,
  undoMemoryReview,
  undoPlanReview,
  type ReviewProjection,
} from "./review";
import type { LabProjection, MemoryProposal, Proposal } from "./types";
import { domainIds } from "./types";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function latestRun(projection: LabProjection) {
  const run = projection.dreamRuns.at(-1);
  if (run === undefined) throw new TypeError("missing run");
  return run;
}

async function resignProposal(
  projection: LabProjection,
  proposal: Proposal,
): Promise<Proposal> {
  const run = latestRun(projection);
  const scenario = projection.scenarios.find(
    (item) => item.id === proposal.scenarioId,
  );
  if (scenario === undefined) throw new TypeError("missing scenario");
  const {
    validationSignature: _validationSignature,
    idempotencyKey: _idempotencyKey,
    ...unsigned
  } = proposal;
  const validationSignature = await computeProposalValidationSignature(
    unsigned,
    {
      engineVersion: run.engineVersion,
      ruleVersion: run.ruleVersion,
      schemaVersion: run.schemaVersion,
      planContentSignature: projection.planContentSignature,
      scenarioMetrics: scenario.metrics,
      scenarioHardViolations: scenario.hardViolations,
    },
  );
  return {
    ...proposal,
    validationSignature,
    idempotencyKey: await computeProposalIdempotencyKey(
      unsigned,
      validationSignature,
    ),
  };
}

describe("dream proposal review", () => {
  let result: DreamRunResult;
  let base: ReviewProjection;

  beforeAll(async () => {
    result = await runDream(tokyoFixture, new DeterministicAdapter());
    base = await createLabProjection(tokyoFixture, result);
  });

  it("initializes a closed defensive projection without promoting candidate memory", () => {
    expect(base).toMatchObject({
      fixtureId: tokyoFixture.id,
      activePlan: { id: tokyoFixture.plan.id },
      snapshotSignature: result.inputSnapshotSignature,
      planContentSignature: result.planContentSignature,
      dreamOutputSignature: result.dreamOutputSignature,
    });
    expect(base.auditSignature).toMatch(/^[a-f0-9]{64}$/u);
    expect(
      base.claims.some(
        (claim) =>
          claim.id === result.memoryProposals[0]?.candidateClaim.id,
      ),
    ).toBe(false);

    const originalDestination = base.activePlan.destination;
    tokyoFixture.plan.destination = "被外部修改";
    expect(base.activePlan.destination).toBe(originalDestination);
    tokyoFixture.plan.destination = originalDestination;
  });

  it("accepts only against the matching plan head and frozen snapshot", async () => {
    const comfort = base.proposals[1]!;
    const next = await acceptProposal(base, comfort);

    expect(next.activePlan).toMatchObject({
      id: domainIds.planVersion("plan_version_tokyo_v4_draft"),
      version: 4,
      status: "draft",
      parentVersionId: tokyoFixture.plan.id,
      sourceProposalId: comfort.id,
    });
    expect(next.activePlan.totalCny).toBe(19_330);
    expect(next.activePlan.validationResult).toMatchObject({
      valid: true,
      hardViolationIds: [],
    });
    await expect(acceptProposal(next, comfort)).rejects.toThrow(/stale/iu);

    const wrongSnapshot = clone(base.proposals[0]!);
    wrongSnapshot.inputSnapshotSignature = "0".repeat(64);
    await expect(acceptProposal(base, wrongSnapshot)).rejects.toThrow(
      /stale|snapshot/iu,
    );
  });

  it("is deterministic for concurrent identical calls and does not mutate the base", async () => {
    const before = JSON.stringify(base);
    const proposal = base.proposals[0]!;
    const [left, right] = await Promise.all([
      acceptProposal(base, proposal),
      acceptProposal(base, proposal),
    ]);

    expect(left).toEqual(right);
    expect(JSON.stringify(base)).toBe(before);
    expect(left.lastReview?.id).toBe(right.lastReview?.id);
  });

  it("recomputes validation, idempotency, plan head integrity, and scenario feasibility", async () => {
    const validationTamper = clone(base.proposals[0]!);
    validationTamper.validationSignature = "f".repeat(64);
    await expect(acceptProposal(base, validationTamper)).rejects.toThrow(
      /validation|tamper|integrity/iu,
    );

    const idempotencyTamper = clone(base.proposals[0]!);
    idempotencyTamper.idempotencyKey = "e".repeat(64);
    await expect(acceptProposal(base, idempotencyTamper)).rejects.toThrow(
      /idempotency|tamper|integrity/iu,
    );

    const planTamper = clone(base);
    planTamper.activePlan.totalCny += 1;
    planTamper.planVersions[0] = planTamper.activePlan;
    await expect(
      acceptProposal(planTamper, planTamper.proposals[0]!),
    ).rejects.toThrow(/plan.*signature|integrity|tamper/iu);

    const infeasible = clone(base);
    const scenario = infeasible.scenarios[0]!;
    Object.assign(scenario, {
      status: "not_feasible",
      feasible: false,
      zeroHardConflict: false,
      hardViolations: ["constraint_room_capacity_4"],
    });
    const proposal = await resignProposal(infeasible, infeasible.proposals[0]!);
    infeasible.proposals[0] = proposal;
    await expect(acceptProposal(infeasible, proposal)).rejects.toThrow(
      /feasible|hard conflict/iu,
    );
  });

  it("rejects expired premises and source snapshots at the deterministic run clock", async () => {
    const staleInventory = clone(base);
    const run = latestRun(staleInventory);
    const inventory = staleInventory.inventory.find((item) =>
      base.proposals[0]!.requiredPremiseIds.includes(item.id),
    );
    if (inventory === undefined) throw new TypeError("missing premise inventory");
    inventory.expiresAt = run.fixedClock;
    await expect(
      acceptProposal(staleInventory, staleInventory.proposals[0]!),
    ).rejects.toThrow(/premise|expired|current/iu);

    const staleSource = clone(base);
    const source = staleSource.sources.find(
      (item) => item.expiresAt !== undefined,
    );
    if (source === undefined) throw new TypeError("missing expiring source");
    source.expiresAt = latestRun(staleSource).fixedClock;
    await expect(
      acceptProposal(staleSource, staleSource.proposals[0]!),
    ).rejects.toThrow(/source|premise|expired|current/iu);
  });

  it("rejects a re-signed unsafe patch before it can touch object prototypes", async () => {
    const malicious = clone(base);
    const scenario = malicious.scenarios[0]!;
    scenario.patch = [
      {
        id: "patch_pollution",
        op: "replace",
        path: "/__proto__/polluted",
        value: true,
      },
    ];
    const proposal = await resignProposal(malicious, {
      ...malicious.proposals[0]!,
      planDiff: scenario.patch,
    });
    malicious.proposals[0] = proposal;

    await expect(acceptProposal(malicious, proposal)).rejects.toThrow(
      /unsafe|patch|prototype/iu,
    );
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it("rejects accessor and circular inputs without invoking application accessors", async () => {
    let reads = 0;
    const accessor = clone(base.proposals[0]!) as Proposal;
    Object.defineProperty(accessor, "rationale", {
      enumerable: true,
      get() {
        reads += 1;
        return [];
      },
    });
    await expect(acceptProposal(base, accessor)).rejects.toThrow(
      /accessor|snapshot/iu,
    );
    expect(reads).toBe(0);

    const circular = clone(base) as LabProjection & { loop?: unknown };
    circular.loop = circular;
    await expect(
      acceptProposal(circular, circular.proposals[0]!),
    ).rejects.toThrow(/circular|snapshot/iu);
  });

  it("changes plan and audit signatures on accept while preserving dream output", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);

    expect(accepted.planContentSignature).not.toBe(
      base.planContentSignature,
    );
    expect(accepted.dreamOutputSignature).toBe(base.dreamOutputSignature);
    expect(accepted.auditSignature).not.toBe(base.auditSignature);
    expect(accepted.activePlan.planContentSignature).toBe(
      accepted.planContentSignature,
    );
    expect(accepted.activePlan.dreamOutputSignature).toBe(
      base.dreamOutputSignature,
    );
    expect(accepted.activePlan.auditSignature).toBe(accepted.auditSignature);
  });

  it("undoes a leaf review idempotently, restoring content but advancing audit", async () => {
    const accepted = await acceptProposal(base, base.proposals[1]!);
    const reviewId = accepted.lastReview!.id;
    const undone = await undoPlanReview(accepted, reviewId);
    if (isPlanUndoResolution(undone)) throw new TypeError("unexpected resolution");

    expect(undone.activePlan.id).toBe(base.activePlan.id);
    expect(undone.planContentSignature).toBe(base.planContentSignature);
    expect(undone.dreamOutputSignature).toBe(base.dreamOutputSignature);
    expect(undone.auditSignature).not.toBe(base.auditSignature);
    expect(undone.auditSignature).not.toBe(accepted.auditSignature);

    const duplicate = await undoPlanReview(undone, reviewId);
    if (isPlanUndoResolution(duplicate)) throw new TypeError("unexpected resolution");
    expect(duplicate).toEqual(undone);
  });

  it("requires an explicit cascade, branch, or cancel decision when a successor exists", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);
    const withSuccessor = clone(accepted);
    withSuccessor.planVersions.push({
      ...clone(accepted.activePlan),
      id: domainIds.planVersion("plan_version_tokyo_v5_draft"),
      version: 5,
      parentVersionId: accepted.activePlan.id,
    });
    const before = JSON.stringify(withSuccessor);
    const outcome = await undoPlanReview(
      withSuccessor,
      accepted.lastReview!.id,
    );

    expect(isPlanUndoResolution(outcome)).toBe(true);
    if (!isPlanUndoResolution(outcome)) throw new TypeError("missing resolution");
    expect(outcome).toEqual({
      status: "requires_resolution",
      reviewId: accepted.lastReview!.id,
      options: ["cascade", "branch", "cancel"],
    });
    expect(JSON.stringify(withSuccessor)).toBe(before);
  });
});

describe("candidate memory review", () => {
  let base: ReviewProjection;

  beforeAll(async () => {
    const result = await runDream(tokyoFixture, new DeterministicAdapter());
    base = await createLabProjection(tokyoFixture, result);
  });

  it("confirms only current, closed needs-confirmation memory into family-trip scope", async () => {
    const candidate = base.memoryProposals[0]!;
    const confirmed = await confirmMemory(base, candidate);
    const stored = confirmed.memoryProposals[0]!;
    const claim = confirmed.claims.find(
      (item) => item.id === candidate.candidateClaim.id,
    );

    expect(stored).toMatchObject({
      status: "confirmed",
      committedClaimId: candidate.candidateClaim.id,
    });
    expect(claim).toMatchObject({
      status: "confirmed",
      scope: "family-trip",
      allowedUses: ["personalization", "narration"],
    });
    expect(claim?.allowedUses).not.toContain("ranking");
    expect(claim?.allowedUses).not.toContain("planning");
    expect(confirmed.lastReview).toMatchObject({
      targetKind: "memory",
      action: "confirm_memory",
    });
    expect(confirmed.planContentSignature).toBe(base.planContentSignature);
    expect(confirmed.dreamOutputSignature).toBe(base.dreamOutputSignature);
    expect(confirmed.auditSignature).not.toBe(base.auditSignature);
  });

  it("keeps duplicate confirmation deterministic and rejects stale or unclosed candidates", async () => {
    const candidate = base.memoryProposals[0]!;
    const first = await confirmMemory(base, candidate);
    const duplicate = await confirmMemory(first, candidate);
    expect(duplicate).toEqual(first);

    const stale = clone(base);
    stale.memoryProposals[0]!.expiresAt = latestRun(stale).fixedClock;
    await expect(
      confirmMemory(stale, stale.memoryProposals[0]!),
    ).rejects.toThrow(/expired|current/iu);

    const unclosed = clone(base);
    unclosed.memoryProposals[0]!.supportEvidenceAnchors = [];
    await expect(
      confirmMemory(unclosed, unclosed.memoryProposals[0]!),
    ).rejects.toThrow(/evidence|anchor|closure/iu);
  });

  it("supports reject and defer as audit-only lifecycle decisions", async () => {
    const rejected = await rejectMemory(
      base,
      base.memoryProposals[0]!,
      "并非稳定偏好",
    );
    const deferred = await deferMemory(
      base,
      base.memoryProposals[0]!,
      "旅行后再确认",
    );

    expect(rejected.memoryProposals[0]).toMatchObject({
      status: "rejected",
      decisionReason: "并非稳定偏好",
    });
    expect(deferred.memoryProposals[0]).toMatchObject({
      status: "deferred",
      decisionReason: "旅行后再确认",
    });
    for (const next of [rejected, deferred]) {
      expect(next.planContentSignature).toBe(base.planContentSignature);
      expect(next.dreamOutputSignature).toBe(base.dreamOutputSignature);
      expect(next.auditSignature).not.toBe(base.auditSignature);
    }
  });

  it("expires only at the deterministic clock and deletes without erasing history", async () => {
    await expect(
      expireMemory(base, base.memoryProposals[0]!),
    ).rejects.toThrow(/not.*expired|current/iu);

    const due = clone(base);
    latestRun(due).fixedClock = due.memoryProposals[0]!.expiresAt;
    const expired = await expireMemory(due, due.memoryProposals[0]!);
    expect(expired.memoryProposals[0]?.status).toBe("expired");

    const confirmed = await confirmMemory(base, base.memoryProposals[0]!);
    const deleted = await deleteMemory(
      confirmed,
      confirmed.memoryProposals[0]!,
      "用户删除",
    );
    expect(deleted.memoryProposals[0]?.status).toBe("deleted");
    expect(
      deleted.claims.find(
        (claim) => claim.id === base.memoryProposals[0]!.candidateClaim.id,
      ),
    ).toMatchObject({ status: "invalidated" });
    expect(deleted.reviewActions).toHaveLength(2);
    expect(deleted.reviewActions[0]).toEqual(confirmed.reviewActions[0]);
  });

  it("undoes confirmed memory by invalidating the claim while preserving audit history", async () => {
    const confirmed = await confirmMemory(base, base.memoryProposals[0]!);
    const undone = await undoMemoryReview(
      confirmed,
      confirmed.lastReview!.id,
    );
    const claim = undone.claims.find(
      (item) => item.id === base.memoryProposals[0]!.candidateClaim.id,
    );

    expect(undone.memoryProposals[0]?.status).toBe("undone");
    expect(claim).toMatchObject({ status: "invalidated" });
    expect(undone.reviewActions).toHaveLength(2);
    expect(undone.lastReview).toMatchObject({
      targetKind: "memory",
      action: "undo",
      reversalOf: confirmed.lastReview!.id,
    });
    expect(undone.planContentSignature).toBe(base.planContentSignature);
    expect(undone.dreamOutputSignature).toBe(base.dreamOutputSignature);
    expect(undone.auditSignature).not.toBe(confirmed.auditSignature);

    const duplicate = await undoMemoryReview(
      undone,
      confirmed.lastReview!.id,
    );
    expect(duplicate).toEqual(undone);
  });

  it("rejects tampered memory input and evidence accessors without invoking them", async () => {
    const tampered = clone(base.memoryProposals[0]!);
    tampered.candidateClaim.value = "任意伪造偏好";
    await expect(confirmMemory(base, tampered)).rejects.toThrow(
      /tamper|stale|integrity/iu,
    );

    let reads = 0;
    const accessor = clone(base.memoryProposals[0]!) as MemoryProposal;
    Object.defineProperty(accessor, "supportEvidenceAnchors", {
      enumerable: true,
      get() {
        reads += 1;
        return [];
      },
    });
    await expect(confirmMemory(base, accessor)).rejects.toThrow(
      /accessor|snapshot/iu,
    );
    expect(reads).toBe(0);
  });
});
