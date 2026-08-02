import { beforeAll, describe, expect, it } from "vitest";

import { DeterministicAdapter } from "../adapters/DeterministicAdapter";
import { tokyoFixture } from "../data/tokyoFixture";
import { sha256 } from "./canonical";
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
  verifyReviewProjection,
  type ReviewProjection,
} from "./review";
import type {
  LabProjection,
  MemoryProposal,
  Proposal,
  ReviewAction,
} from "./types";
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

async function resignDreamResult(input: DreamRunResult): Promise<DreamRunResult> {
  const result = clone(input);
  const dreamOutputSignature = await sha256({
    inputSnapshotSignature: result.inputSnapshotSignature,
    planContentSignature: result.planContentSignature,
    manifest: {
      snapshotId: result.run.snapshotId,
      fixedClock: result.run.fixedClock,
      timezone: result.run.timezone,
      seed: result.run.seed,
      engineVersion: result.run.engineVersion,
      ruleVersion: result.run.ruleVersion,
      schemaVersion: result.run.schemaVersion,
      adapterMeta: result.run.adapterMeta,
      inputWatermark: result.run.inputWatermark,
      locale: "zh-CN",
    },
    stages: result.stages,
    claims: result.claims,
    conflicts: result.conflicts,
    hypotheses: result.hypotheses,
    scenarios: result.scenarios,
    proposals: result.proposals,
    memoryProposals: result.memoryProposals,
    wakeReport: result.wakeReport,
    narration: result.narration,
    watermark: {
      inputWatermark: result.inputWatermark,
      latestWatermark: result.latestWatermark,
      newEventsPending: result.newEventsPending,
    },
  });
  const validationSignatures = result.proposals.map(
    (proposal) => proposal.validationSignature,
  );
  result.dreamOutputSignature = dreamOutputSignature;
  result.outputSignature = dreamOutputSignature;
  result.run.outputSignature = dreamOutputSignature;
  result.signatures.dreamOutputSignature = dreamOutputSignature;
  result.signatures.validationSignatures = validationSignatures;
  result.validationSignatures = validationSignatures;
  return result;
}

async function makeDueMemoryProjection(
  input: DreamRunResult,
): Promise<ReviewProjection> {
  const due = clone(input);
  const memory = due.memoryProposals[0];
  if (memory === undefined) throw new TypeError("missing memory proposal");
  memory.expiresAt = due.run.fixedClock;
  return createLabProjection(tokyoFixture, await resignDreamResult(due));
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

  it("recomputes the signed fixture and dream payload instead of trusting duplicate strings", async () => {
    const sourceTamper = clone(tokyoFixture);
    const feedback = sourceTamper.sources.find((source) =>
      source.id.includes("osaka_feedback"),
    );
    if (feedback === undefined || typeof feedback.content !== "object") {
      throw new TypeError("missing feedback source");
    }
    feedback.content = {
      topic: "osaka_trip_feedback",
      feedback: "被篡改的反馈",
      trip: "大阪",
    };
    await expect(createLabProjection(sourceTamper, result)).rejects.toThrow(
      /input|snapshot|signature|evidence/iu,
    );

    const outputTamper = clone(result);
    outputTamper.conflicts[0]!.severity = "low";
    await expect(createLabProjection(tokyoFixture, outputTamper)).rejects.toThrow(
      /dream|output|signature/iu,
    );
  });

  it("validates anchor locators and quote hashes against the exact source content", async () => {
    const anchorTamper = clone(tokyoFixture);
    anchorTamper.evidenceAnchors[0]!.quoteHash = "0".repeat(64);
    const manifest = {
      snapshotId: anchorTamper.id,
      fixedClock: anchorTamper.fixedClock,
      timezone: anchorTamper.timezone,
      seed: anchorTamper.seed,
      engineVersion: result.run.engineVersion,
      ruleVersion: result.run.ruleVersion,
      schemaVersion: result.run.schemaVersion,
      locale: "zh-CN",
      adapterMeta: result.run.adapterMeta,
      inputWatermark: result.run.inputWatermark,
    };
    const matching = clone(result);
    matching.inputSnapshotSignature = await sha256({
      manifest,
      fixture: anchorTamper,
    });
    matching.inputSignature = matching.inputSnapshotSignature;
    matching.run.inputSignature = matching.inputSnapshotSignature;
    matching.signatures.inputSnapshotSignature = matching.inputSnapshotSignature;
    matching.run.id = domainIds.dreamRun(
      `run_${matching.inputSnapshotSignature.slice(0, 24)}`,
    );
    await expect(createLabProjection(anchorTamper, matching)).rejects.toThrow(
      /anchor|quote|evidence/iu,
    );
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
    ).rejects.toThrow(/plan.*signature|integrity|tamper|replay/iu);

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
      /feasible|hard conflict|snapshot|integrity/iu,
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
    ).rejects.toThrow(/premise|expired|current|snapshot|integrity/iu);

    const staleSource = clone(base);
    const source = staleSource.sources.find(
      (item) => item.expiresAt !== undefined,
    );
    if (source === undefined) throw new TypeError("missing expiring source");
    source.expiresAt = latestRun(staleSource).fixedClock;
    await expect(
      acceptProposal(staleSource, staleSource.proposals[0]!),
    ).rejects.toThrow(/source|premise|expired|current|snapshot|integrity/iu);
  });

  it("rejects exact-closure tampering even when proposal and dream signatures are recomputed", async () => {
    const irrelevant = clone(result);
    const proposal = irrelevant.proposals[0]!;
    const unrelated = tokyoFixture.evidenceAnchors.find(
      (anchor) => !proposal.evidenceRefs.includes(anchor.id),
    );
    if (unrelated === undefined) throw new TypeError("missing unrelated anchor");
    proposal.evidenceRefs.push(unrelated.id);
    const projectionShape = {
      ...base,
      proposals: irrelevant.proposals,
    };
    irrelevant.proposals[0] = await resignProposal(projectionShape, proposal);
    const signedIrrelevant = await resignDreamResult(irrelevant);
    await expect(
      createLabProjection(tokyoFixture, signedIrrelevant),
    ).rejects.toThrow(/evidence.*closure|exact.*evidence/iu);

    const extraPremise = clone(result);
    const extraProposal = extraPremise.proposals[0]!;
    const unusedSource = tokyoFixture.sources.find(
      (source) => !extraProposal.requiredPremiseIds.includes(source.id),
    );
    if (unusedSource === undefined) throw new TypeError("missing unused source");
    extraProposal.requiredPremiseIds.push(unusedSource.id);
    const extraProjectionShape = {
      ...base,
      proposals: extraPremise.proposals,
    };
    extraPremise.proposals[0] = await resignProposal(
      extraProjectionShape,
      extraProposal,
    );
    const signedExtra = await resignDreamResult(extraPremise);
    await expect(createLabProjection(tokyoFixture, signedExtra)).rejects.toThrow(
      /premise.*closure|exact.*premise/iu,
    );
  });

  it("revalidates the signed source payload before every transition", async () => {
    const tampered = clone(base);
    const feedback = tampered.sources.find((source) =>
      source.id.includes("osaka_feedback"),
    );
    if (feedback === undefined) throw new TypeError("missing feedback source");
    feedback.content = {
      topic: "osaka_trip_feedback",
      feedback: "被篡改的反馈",
      trip: "大阪",
    };
    await expect(
      acceptProposal(tampered, tampered.proposals[0]!),
    ).rejects.toThrow(/input|snapshot|signature|evidence/iu);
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
      /unsafe|patch|prototype|snapshot|integrity/iu,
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

  it("keeps historical plan versions immutable and can accept the alternate V4 after undo", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);
    const historicalV3 = clone(accepted.planVersions[0]!);
    const firstV4Id = accepted.activePlan.id;
    const undone = await undoPlanReview(accepted, accepted.lastReview!.id);
    if (isPlanUndoResolution(undone)) throw new TypeError("unexpected resolution");

    expect(undone.planVersions[0]).toEqual(historicalV3);
    const alternate = await acceptProposal(undone, undone.proposals[1]!);
    expect(alternate.activePlan.version).toBe(4);
    expect(alternate.activePlan.label).toMatch(/V4 Draft/u);
    expect(alternate.activePlan.id).not.toBe(firstV4Id);
    expect(alternate.planVersions.map((plan) => plan.id)).toContain(firstV4Id);
  });

  it("rejects forged reversals and edited audit actions before duplicate-undo handling", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);
    const forged = clone(accepted);
    const target = forged.lastReview!;
    forged.reviewActions.push({
      ...target,
      id: domainIds.reviewAction("review_forged_undo"),
      action: "undo",
      reversalOf: target.id,
    } as unknown as ReviewAction);
    await expect(undoPlanReview(forged, target.id)).rejects.toThrow(
      /audit|ledger|integrity|replay/iu,
    );

    const edited = clone(accepted);
    edited.reviewActions[0]!.deterministicForwardPatch[0]!.path = "/totalCny";
    edited.reviewActions[0]!.deterministicForwardPatch[0]!.value = 1;
    await expect(
      undoPlanReview(edited, edited.reviewActions[0]!.id),
    ).rejects.toThrow(/audit|ledger|integrity|replay/iu);
  });

  it("replays the complete ledger to the materialized projection", async () => {
    const accepted = await acceptProposal(base, base.proposals[1]!);
    const confirmed = await confirmMemory(
      accepted,
      accepted.memoryProposals[0]!,
    );
    await expect(verifyReviewProjection(confirmed)).resolves.toBeUndefined();
    const memoryUndone = await undoMemoryReview(
      confirmed,
      confirmed.lastReview!.id,
    );
    const planUndone = await undoPlanReview(
      memoryUndone,
      accepted.lastReview!.id,
    );
    if (isPlanUndoResolution(planUndone)) throw new TypeError("unexpected resolution");
    await expect(verifyReviewProjection(planUndone)).resolves.toBeUndefined();
  });

  it("rejects an unaudited successor instead of bypassing ledger verification", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);
    const withSuccessor = clone(accepted);
    withSuccessor.planVersions.push({
      ...clone(accepted.activePlan),
      id: domainIds.planVersion("plan_version_tokyo_v5_draft"),
      version: 5,
      parentVersionId: accepted.activePlan.id,
    });
    await expect(
      undoPlanReview(withSuccessor, accepted.lastReview!.id),
    ).rejects.toThrow(/audit|integrity|ledger|replay/iu);
  });
});

describe("candidate memory review", () => {
  let result: DreamRunResult;
  let base: ReviewProjection;

  beforeAll(async () => {
    result = await runDream(tokyoFixture, new DeterministicAdapter());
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
    ).rejects.toThrow(/expired|current|integrity|replay/iu);

    const unclosed = clone(base);
    unclosed.memoryProposals[0]!.supportEvidenceAnchors = [];
    await expect(
      confirmMemory(unclosed, unclosed.memoryProposals[0]!),
    ).rejects.toThrow(/evidence|anchor|closure|integrity|replay/iu);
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

    const due = await makeDueMemoryProjection(result);
    const expired = await expireMemory(due, due.memoryProposals[0]!);
    expect(expired.memoryProposals[0]?.status).toBe("expired");
    const expiredDeleted = await deleteMemory(
      expired,
      expired.memoryProposals[0]!,
      "用户清理过期候选",
    );
    expect(expiredDeleted.memoryProposals[0]?.status).toBe("deleted");
    expect(expiredDeleted.reviewActions).toHaveLength(2);
    await expect(
      undoMemoryReview(expired, expired.lastReview!.id),
    ).rejects.toThrow(/expired|pending|restore/iu);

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

  it("binds full memory and claim mutations and rejects committed-claim hijacking", async () => {
    const confirmed = await confirmMemory(base, base.memoryProposals[0]!);
    expect(
      confirmed.lastReview?.deterministicForwardPatch.map((item) => item.path),
    ).toEqual(
      expect.arrayContaining(["/memoryProposals/0", `/claims/${base.claims.length}`]),
    );

    const hijacked = clone(confirmed);
    hijacked.memoryProposals[0]!.committedClaimId = hijacked.claims[0]!.id;
    await expect(
      deleteMemory(hijacked, hijacked.memoryProposals[0]!),
    ).rejects.toThrow(/audit|claim|hijack|integrity|replay/iu);

    const deleted = await deleteMemory(
      confirmed,
      confirmed.memoryProposals[0]!,
    );
    expect(
      deleted.lastReview?.deterministicForwardPatch.map((item) => item.path),
    ).toContain(`/claims/${deleted.claims.length - 1}`);
    await expect(verifyReviewProjection(deleted)).resolves.toBeUndefined();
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

  it("binds the latest watermark and pending-event bit into the signed dream envelope", async () => {
    const tampered = clone(result);
    tampered.newEventsPending = true;
    tampered.run.newEventsPending = true;

    await expect(createLabProjection(tokyoFixture, tampered)).rejects.toThrow(
      /watermark|pending|output|signature|integrity/iu,
    );
  });

  it("blocks candidate-memory confirmation when a newly signed episode is pending", async () => {
    let reads = 0;
    const pending = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
      {
        latestWatermark: () => {
          reads += 1;
          return reads === 1 ? "watermark_9" : "watermark_10";
        },
      },
    );
    expect(pending.newEventsPending).toBe(true);
    const projection = await createLabProjection(tokyoFixture, pending);

    await expect(
      confirmMemory(projection, projection.memoryProposals[0]!),
    ).rejects.toThrow(/pending|stale|watermark|refresh/iu);
  });

  it("applies the same current-window gate in public memory review and semantic replay", async () => {
    const due = await makeDueMemoryProjection(result);

    await expect(
      confirmMemory(due, due.memoryProposals[0]!),
    ).rejects.toThrow(/expired|current/iu);
  });

  it("rejects edit-plan ledger entries because no signed public edit API exists", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);
    const forged = clone(accepted);
    const original = forged.reviewActions[0];
    if (
      original === undefined ||
      original.targetKind !== "plan" ||
      original.action !== "accept_plan"
    ) {
      throw new TypeError("missing accepted plan review");
    }
    const editDigest = await sha256({
      kind: "edit_plan",
      key: original.idempotencyKey,
      previousAudit: base.auditSignature,
    });
    const action: ReviewAction = {
      ...original,
      id: domainIds.reviewAction(
        `review_edit_plan_${editDigest.slice(0, 20)}`,
      ),
      action: "edit_plan",
    };
    const auditSignature = await sha256({
      kind: "review_audit_transition",
      version: "1",
      previousAudit: base.auditSignature,
      action,
      planContentSignature: forged.planContentSignature,
      dreamOutputSignature: forged.dreamOutputSignature,
    });
    forged.reviewActions = [action];
    forged.lastReview = action;
    forged.proposals = clone(base.proposals);
    forged.auditSignature = auditSignature;
    forged.activePlan.auditSignature = auditSignature;
    forged.planVersions[1]!.auditSignature = auditSignature;

    await expect(verifyReviewProjection(forged)).rejects.toThrow(
      /edit|unsupported|public/iu,
    );
  });

  it("does not undo deletion into an already-expired pending state", async () => {
    const due = await makeDueMemoryProjection(result);
    const deleted = await deleteMemory(
      due,
      due.memoryProposals[0]!,
      "清理已过期候选",
    );

    await expect(
      undoMemoryReview(deleted, deleted.lastReview!.id),
    ).rejects.toThrow(/expired|pending|restore/iu);
  });

  it("uses an allow-list for memory uses and rejects unknown executable capabilities", async () => {
    const unsafe = clone(result);
    const memory = unsafe.memoryProposals[0];
    if (memory === undefined) throw new TypeError("missing memory proposal");
    (memory.allowedUses as unknown as string[]).push("execute_booking");
    (memory.candidateClaim.allowedUses as unknown as string[]).push(
      "execute_booking",
    );
    memory.idempotencyKey = await sha256({
      kind: "memory_proposal",
      inputSnapshotSignature: unsafe.inputSnapshotSignature,
      candidateClaim: memory.candidateClaim,
      supportEvidenceAnchorIds: memory.supportEvidenceAnchors.map(
        (anchor) => anchor.id,
      ),
      counterEvidenceAnchorIds: memory.counterEvidenceAnchors.map(
        (anchor) => anchor.id,
      ),
      status: "needs_confirmation",
    });
    const signed = await resignDreamResult(unsafe);

    await expect(async () => {
      const projection = await createLabProjection(tokyoFixture, signed);
      await confirmMemory(projection, projection.memoryProposals[0]!);
    }).rejects.toThrow(/allowed|unsafe|execute|memory/iu);
  });

  it("audit-binds dependency invalidation on plan undo while preserving an independent branch", async () => {
    const accepted = await acceptProposal(base, base.proposals[0]!);
    const undone = await undoPlanReview(accepted, accepted.lastReview!.id);
    if (isPlanUndoResolution(undone)) {
      throw new TypeError("unexpected undo resolution");
    }

    expect(
      undone.scenarios.find(
        (scenario) => scenario.id === base.proposals[0]!.scenarioId,
      ),
    ).toMatchObject({
      status: "needs_refresh",
      feasible: false,
      zeroHardConflict: false,
    });
    expect(
      undone.lastReview?.deterministicForwardPatch.map((item) => item.path),
    ).toEqual(
      expect.arrayContaining([
        "/proposals/0/reviewStatus",
        "/scenarios/0/status",
        "/scenarios/0/feasible",
        "/scenarios/0/zeroHardConflict",
      ]),
    );
    await expect(verifyReviewProjection(undone)).resolves.toBeUndefined();

    const unboundRestore = clone(undone);
    unboundRestore.scenarios[0] = clone(base.scenarios[0]!);
    await expect(verifyReviewProjection(unboundRestore)).rejects.toThrow(
      /audit|dependency|replay|projection|integrity/iu,
    );

    const alternate = await acceptProposal(undone, undone.proposals[1]!);
    expect(alternate.activePlan.sourceProposalId).toBe(
      undone.proposals[1]!.id,
    );
  });
});
