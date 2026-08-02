import { describe, expect, it, vi } from "vitest";

import { DeterministicAdapter } from "../adapters/DeterministicAdapter";
import type {
  ClaimCandidate,
  DreamingAdapter,
  ExtractRequest,
  NarrativeRequest,
} from "../adapters/DreamingAdapter";
import {
  adapterFailure,
  adapterSuccess,
} from "../adapters/DreamingAdapter";
import { tokyoFixture } from "../data/tokyoFixture";
import {
  computeProposalIdempotencyKey,
  computeProposalValidationSignature,
  proposalIdempotencyPayload,
  proposalValidationPayload,
  runDream,
  type ProposalValidationContext,
  type RunDreamOptions,
} from "./runDream";
import type { DomainId, DreamFixture, Proposal } from "./types";
import { domainIds } from "./types";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe("runDream", () => {
  it("replays the same frozen manifest to the same signatures and golden counts", async () => {
    const first = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
    );
    const second = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
    );

    expect(first.inputSnapshotSignature).toBe(
      second.inputSnapshotSignature,
    );
    expect(first.dreamOutputSignature).toBe(second.dreamOutputSignature);
    expect(first.outputSignature).toBe(first.dreamOutputSignature);
    expect(first.counts).toEqual({
      episodes: 9,
      claims: 12,
      conflicts: 3,
      hypotheses: 3,
      scenarios: 2,
      proposals: 2,
    });
  });

  it("records the exact closed eleven-stage trace and review-ready outputs", async () => {
    const first = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
    );
    const second = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
    );

    expect(first.run.status).toBe("completed");
    expect(first.stages.map((stage) => stage.stage)).toEqual([
      "freeze",
      "replay",
      "extract",
      "consolidate",
      "resolve",
      "incubate",
      "simulate",
      "critique",
      "rank",
      "wake",
      "review_ready",
    ]);
    expect(first.stages.map((stage) => stage.id)).toEqual(
      second.stages.map((stage) => stage.id),
    );
    expect(new Set(first.stages.map((stage) => stage.id)).size).toBe(11);
    expect(
      first.stages.every(
        (stage) =>
          stage.status === "completed" &&
          stage.durationUnits > 0 &&
          stage.inputIds.length > 0 &&
          Array.isArray(stage.warnings),
      ),
    ).toBe(true);

    const realIds = new Set<DomainId>([
      tokyoFixture.id,
      tokyoFixture.plan.id,
      ...tokyoFixture.episodes.map((item) => item.id),
      ...tokyoFixture.claims.map((item) => item.id),
      ...tokyoFixture.constraints.map((item) => item.id),
      ...tokyoFixture.inventory.map((item) => item.id),
      ...tokyoFixture.sources.map((item) => item.id),
      ...tokyoFixture.evidenceAnchors.map((item) => item.id),
      ...first.claims.map((item) => item.id),
      ...first.conflicts.map((item) => item.id),
      ...first.hypotheses.map((item) => item.id),
      ...first.scenarios.map((item) => item.id),
      ...first.proposals.map((item) => item.id),
      ...first.memoryProposals.map((item) => item.id),
    ]);
    for (const stage of first.stages) {
      for (const id of [...stage.inputIds, ...stage.outputIds]) {
        expect(realIds.has(id), `${stage.stage} contains ${id}`).toBe(true);
      }
    }

    const hypothesisIds = first.hypotheses.map((item) => item.id);
    expect(hypothesisIds).toHaveLength(3);
    expect(
      first.scenarios.every(
        (scenario) =>
          scenario.hypothesisIds.length === 3 &&
          scenario.hypothesisIds.every((id) => hypothesisIds.includes(id)),
      ),
    ).toBe(true);
  });

  it("builds two current closed proposals and separates itinerary from candidate-memory changes", async () => {
    const result = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
    );

    expect(result.proposals.map((item) => item.id)).toEqual([
      "proposal_minimal_change",
      "proposal_comfort_first",
    ]);
    expect(result.validationSignatures).toEqual(
      result.proposals.map((item) => item.validationSignature),
    );
    expect(result.planContentSignature).toMatch(/^[a-f0-9]{64}$/u);
    for (const proposal of result.proposals) {
      expect(proposal).toMatchObject({
        basePlanVersionId: tokyoFixture.plan.id,
        inputSnapshotSignature: result.inputSnapshotSignature,
        earliestPremiseExpiry: "2026-09-02T20:00:00+08:00",
        timeStatus: "current",
        reviewStatus: "ready",
        expiresAt: "2026-09-02T20:00:00+08:00",
      });
      expect(proposal.validationSignature).toMatch(/^[a-f0-9]{64}$/u);
      expect(proposal.idempotencyKey).toMatch(/^[a-f0-9]{64}$/u);
      expect(proposal.planDiff.length).toBeGreaterThan(0);
      expect(proposal.evidenceRefs.length).toBeGreaterThan(0);
      expect(proposal.requiredPremiseIds.length).toBeGreaterThan(0);
      expect(
        proposal.requiredPremiseIds.every(
          (id) =>
            !id.startsWith("anchor_") &&
            !id.startsWith("hypothesis_") &&
            !id.startsWith("scenario_") &&
            !id.startsWith("sim_"),
        ),
      ).toBe(true);
    }

    expect(result.memoryProposals).toHaveLength(1);
    expect(result.memoryProposals[0]).toMatchObject({
      scope: "family-trip",
      status: "needs_confirmation",
      candidateClaim: { status: "candidate", scope: "family-trip" },
    });
    expect(result.memoryProposals[0].allowedUses).not.toContain("planning");
    expect(result.memoryProposals[0].allowedUses).not.toContain("ranking");
    const knownAnchors = new Set(
      tokyoFixture.evidenceAnchors.map((item) => item.id),
    );
    for (const anchor of [
      ...result.memoryProposals[0].supportEvidenceAnchors,
      ...result.memoryProposals[0].counterEvidenceAnchors,
    ]) {
      expect(knownAnchors.has(anchor.id)).toBe(true);
    }

    expect(result.wakeReport?.summaryLines.some((line) => line.startsWith("行程变化："))).toBe(true);
    expect(
      result.wakeReport?.summaryLines.some((line) =>
        line.startsWith("候选记忆变化："),
      ),
    ).toBe(true);
    expect(result.narration).toContain("行程变化：");
    expect(result.narration).toContain("候选记忆变化：");
    expect(result.narration).not.toMatch(/<[^>]+>/u);
  });

  it("exports non-circular proposal integrity payloads that Task 7 can recompute", async () => {
    expect(typeof proposalValidationPayload).toBe(
      "function",
    );
    expect(typeof proposalIdempotencyPayload).toBe(
      "function",
    );
    expect(typeof computeProposalValidationSignature).toBe(
      "function",
    );
    expect(typeof computeProposalIdempotencyKey).toBe(
      "function",
    );
    const result = await runDream(tokyoFixture, new DeterministicAdapter());
    const proposal = result.proposals[0];
    if (proposal === undefined) throw new TypeError("proposal is missing");
    const scenario = result.scenarios.find(
      (item) => item.id === proposal.scenarioId,
    );
    if (scenario === undefined) throw new TypeError("scenario is missing");
    const context: ProposalValidationContext = {
      engineVersion: result.run.engineVersion,
      ruleVersion: result.run.ruleVersion,
      schemaVersion: result.run.schemaVersion,
      planContentSignature: result.planContentSignature,
      scenarioMetrics: scenario.metrics,
      scenarioHardViolations: scenario.hardViolations,
    };

    const validationPayload = proposalValidationPayload(
      proposal,
      context,
    );
    const idempotencyPayload = proposalIdempotencyPayload(
      proposal,
      proposal.validationSignature,
    );

    expect(Object.isFrozen(validationPayload)).toBe(true);
    expect(Object.isFrozen(idempotencyPayload)).toBe(true);
    expect(validationPayload).toMatchObject({
      kind: "plan_proposal_validation",
      proposal: {
        id: proposal.id,
        scenarioId: proposal.scenarioId,
        dreamRunId: proposal.dreamRunId,
        basePlanVersionId: proposal.basePlanVersionId,
        inputSnapshotSignature: proposal.inputSnapshotSignature,
        requiredPremiseIds: proposal.requiredPremiseIds,
        earliestPremiseExpiry: proposal.earliestPremiseExpiry,
        planDiff: proposal.planDiff,
        rationale: proposal.rationale,
        evidenceRefs: proposal.evidenceRefs,
        cognitiveConfidenceBand: proposal.cognitiveConfidenceBand,
        sourceQualityBand: proposal.sourceQualityBand,
        timeStatus: proposal.timeStatus,
        risk: proposal.risk,
        reviewStatus: proposal.reviewStatus,
        expiresAt: proposal.expiresAt,
      },
    });
    expect(JSON.stringify(validationPayload)).not.toContain(
      proposal.validationSignature,
    );
    expect(JSON.stringify(validationPayload)).not.toContain(
      proposal.idempotencyKey,
    );
    expect(JSON.stringify(idempotencyPayload)).toContain(
      proposal.validationSignature,
    );
    expect(JSON.stringify(idempotencyPayload)).not.toContain(
      proposal.idempotencyKey,
    );
    await expect(
      computeProposalValidationSignature(
        proposal,
        context,
      ),
    ).resolves.toBe(proposal.validationSignature);
    await expect(
      computeProposalIdempotencyKey(
        proposal,
        proposal.validationSignature,
      ),
    ).resolves.toBe(proposal.idempotencyKey);
  });

  it("changes both proposal integrity hashes when any reviewable provenance changes", async () => {
    expect(typeof computeProposalValidationSignature).toBe(
      "function",
    );
    expect(typeof computeProposalIdempotencyKey).toBe(
      "function",
    );
    const result = await runDream(tokyoFixture, new DeterministicAdapter());
    const proposal = result.proposals[0];
    if (proposal === undefined) throw new TypeError("proposal is missing");
    const scenario = result.scenarios.find(
      (item) => item.id === proposal.scenarioId,
    );
    if (scenario === undefined) throw new TypeError("scenario is missing");
    const context: ProposalValidationContext = {
      engineVersion: result.run.engineVersion,
      ruleVersion: result.run.ruleVersion,
      schemaVersion: result.run.schemaVersion,
      planContentSignature: result.planContentSignature,
      scenarioMetrics: scenario.metrics,
      scenarioHardViolations: scenario.hardViolations,
    };
    const mutations: Array<[
      string,
      (value: Proposal) => Proposal,
    ]> = [
      [
        "id",
        (value) => ({
          ...value,
          id: domainIds.proposal("proposal_tampered"),
        }),
      ],
      [
        "scenarioId",
        (value) => ({
          ...value,
          scenarioId: domainIds.scenario("scenario_tampered"),
        }),
      ],
      [
        "dreamRunId",
        (value) => ({
          ...value,
          dreamRunId: domainIds.dreamRun("run_tampered"),
        }),
      ],
      [
        "basePlanVersionId",
        (value) => ({
          ...value,
          basePlanVersionId: domainIds.planVersion("plan_version_tampered"),
        }),
      ],
      [
        "inputSnapshotSignature",
        (value) => ({ ...value, inputSnapshotSignature: "0".repeat(64) }),
      ],
      [
        "requiredPremiseIds",
        (value) => ({ ...value, requiredPremiseIds: [] }),
      ],
      [
        "earliestPremiseExpiry",
        (value) => ({
          ...value,
          earliestPremiseExpiry: "2026-09-03T20:00:00+08:00",
        }),
      ],
      [
        "planDiff",
        (value) => ({
          ...value,
          planDiff: [
            {
              id: "patch_tampered",
              op: "replace",
              path: "/label",
              value: "tampered",
            },
          ],
        }),
      ],
      ["rationale", (value) => ({ ...value, rationale: ["tampered"] })],
      ["evidenceRefs", (value) => ({ ...value, evidenceRefs: [] })],
      [
        "cognitiveConfidenceBand",
        (value) => ({ ...value, cognitiveConfidenceBand: "low" }),
      ],
      [
        "sourceQualityBand",
        (value) => ({ ...value, sourceQualityBand: "low" }),
      ],
      ["timeStatus", (value) => ({ ...value, timeStatus: "stale" })],
      ["risk", (value) => ({ ...value, risk: "medium" })],
      [
        "reviewStatus",
        (value) => ({ ...value, reviewStatus: "deferred" }),
      ],
      [
        "expiresAt",
        (value) => ({
          ...value,
          expiresAt: "2026-09-03T20:00:00+08:00",
        }),
      ],
    ];

    for (const [field, mutate] of mutations) {
      const tampered = mutate(proposal);
      const validationSignature =
        await computeProposalValidationSignature(
          tampered,
          context,
        );
      const idempotencyKey =
        await computeProposalIdempotencyKey(
          tampered,
          validationSignature,
        );
      expect(validationSignature, field).not.toBe(
        proposal.validationSignature,
      );
      expect(idempotencyKey, field).not.toBe(proposal.idempotencyKey);
    }

    const contextMutations: Array<[
      string,
      ProposalValidationContext,
    ]> = [
      ["engineVersion", { ...context, engineVersion: "tampered" }],
      ["ruleVersion", { ...context, ruleVersion: "tampered" }],
      ["schemaVersion", { ...context, schemaVersion: "tampered" }],
      [
        "planContentSignature",
        { ...context, planContentSignature: "0".repeat(64) },
      ],
      ["scenarioMetrics", { ...context, scenarioMetrics: { tampered: 1 } }],
      [
        "scenarioHardViolations",
        { ...context, scenarioHardViolations: ["tampered"] },
      ],
    ];
    for (const [field, tamperedContext] of contextMutations) {
      const validationSignature =
        await computeProposalValidationSignature(
          proposal,
          tamperedContext,
        );
      expect(validationSignature, field).not.toBe(
        proposal.validationSignature,
      );
    }
  });

  it("returns a structured schema failure and no derived proposals for an ungrounded candidate", async () => {
    class InvalidCandidateAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        const result = await super.extractClaims(request);
        if (!result.ok) return result;
        const candidates = structuredClone(result.data);
        candidates[0] = {
          ...candidates[0],
          evidenceRefs: [],
        };
        return adapterSuccess(candidates, result.meta);
      }
    }

    const result = await runDream(
      tokyoFixture,
      new InvalidCandidateAdapter(),
    );

    expect(result.run.status).toBe("failed");
    expect(result.stages.find((stage) => stage.stage === "extract")?.status).toBe(
      "failed",
    );
    expect(result.error).toMatchObject({
      stage: "extract",
      source: "schema",
      retryable: false,
    });
    expect(result.proposals).toEqual([]);
    expect(result.memoryProposals).toEqual([]);
    expect(result.dreamOutputSignature).toBeUndefined();
  });

  it("does not mix fallback data into an explicit adapter failure", async () => {
    class FailingAdapter extends DeterministicAdapter {
      override extractClaims(
        _request: ExtractRequest,
      ): ReturnType<DeterministicAdapter["extractClaims"]> {
        return Promise.resolve(
          adapterFailure<ClaimCandidate[]>(this.describe(), {
            code: "adapter_offline",
            message: "adapter unavailable",
            retryable: true,
          }),
        );
      }
    }

    const result = await runDream(tokyoFixture, new FailingAdapter());

    expect(result.run.status).toBe("failed");
    expect(result.error).toEqual({
      stage: "extract",
      code: "adapter_offline",
      message: "adapter unavailable",
      retryable: true,
      source: "adapter",
    });
    expect(result.claims).toEqual([]);
    expect(result.conflicts).toEqual([]);
    expect(result.hypotheses).toEqual([]);
    expect(result.scenarios).toEqual([]);
    expect(result.proposals).toEqual([]);
  });

  it("keeps the public result detached and immutable", async () => {
    const fixture = structuredClone(tokyoFixture) as DreamFixture;
    const result = await runDream(fixture, new DeterministicAdapter());
    const originalTitle = result.claims[0].subject;

    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.stages)).toBe(true);
    expect(Object.isFrozen(result.proposals[0].planDiff)).toBe(true);
    expect(() => result.stages[0].warnings.push("mutation")).toThrow(TypeError);
    fixture.plan.label = "mutated after completion";
    fixture.episodes.splice(0);
    expect(result.claims[0].subject).toBe(originalTitle);
    expect(result.counts.episodes).toBe(9);
  });

  it("cancels an in-flight adapter stage and leaves later stages pending with no proposals", async () => {
    const started = deferred<void>();
    const release = deferred<void>();
    class DelayedAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        started.resolve();
        await release.promise;
        return super.extractClaims(request);
      }
    }
    const controller = new AbortController();
    const pending = runDream(tokyoFixture, new DelayedAdapter(), {
      signal: controller.signal,
    });

    await started.promise;
    controller.abort("test cancellation");
    release.resolve();
    const result = await pending;

    expect(result.run.status).toBe("canceled");
    expect(result.error).toMatchObject({
      stage: "extract",
      code: "aborted",
      source: "cancellation",
    });
    expect(result.stages.map((stage) => stage.status)).toEqual([
      "completed",
      "completed",
      "canceled",
      "pending",
      "pending",
      "pending",
      "pending",
      "pending",
      "pending",
      "pending",
      "pending",
    ]);
    expect(result.proposals).toEqual([]);
    expect(result.memoryProposals).toEqual([]);
    expect(result.wakeReport).toBeNull();
    expect(result.narration).toBe("");
    expect(result.dreamOutputSignature).toBeUndefined();
  });

  it("keeps frozen inputs but binds the final watermark and pending-event state into the output signature", async () => {
    const started = deferred<void>();
    const release = deferred<void>();
    let watermark = "watermark_9";
    class DelayedAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        started.resolve();
        await release.promise;
        return super.extractClaims(request);
      }
    }
    const pending = runDream(tokyoFixture, new DelayedAdapter(), {
      latestWatermark: () => watermark,
    });

    await started.promise;
    watermark = "watermark_10";
    release.resolve();
    const withPendingEvent = await pending;
    watermark = "watermark_9";
    const replay = await runDream(tokyoFixture, new DeterministicAdapter(), {
      latestWatermark: () => watermark,
    });

    expect(withPendingEvent.inputWatermark).toBe("watermark_9");
    expect(withPendingEvent.newEventsPending).toBe(true);
    expect(withPendingEvent.run.newEventsPending).toBe(true);
    expect(withPendingEvent.counts.episodes).toBe(9);
    expect(withPendingEvent.inputSnapshotSignature).toBe(
      replay.inputSnapshotSignature,
    );
    expect(withPendingEvent.dreamOutputSignature).not.toBe(
      replay.dreamOutputSignature,
    );
    expect(withPendingEvent.latestWatermark).toBe("watermark_10");
    expect(withPendingEvent.run.latestWatermark).toBe("watermark_10");
    expect(replay.latestWatermark).toBe("watermark_9");
    expect(replay.run.latestWatermark).toBe("watermark_9");
  });

  it("freezes the fixture synchronously before the first await", async () => {
    const fixture = structuredClone(tokyoFixture) as DreamFixture;
    const started = deferred<void>();
    const release = deferred<void>();
    class DelayedAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        started.resolve();
        await release.promise;
        return super.extractClaims(request);
      }
    }
    const pristine = await runDream(
      structuredClone(tokyoFixture),
      new DeterministicAdapter(),
    );
    const pending = runDream(fixture, new DelayedAdapter());
    fixture.episodes.splice(0);
    fixture.plan.totalCny = 1;
    fixture.sources.splice(0);
    await started.promise;
    release.resolve();
    const frozen = await pending;

    expect(frozen.run.status).toBe("completed");
    expect(frozen.counts.episodes).toBe(9);
    expect(frozen.counts).toEqual(pristine.counts);
    expect(frozen.inputSnapshotSignature).toBe(
      pristine.inputSnapshotSignature,
    );
    expect(frozen.dreamOutputSignature).not.toBe(pristine.dreamOutputSignature);
    expect(frozen.newEventsPending).toBe(true);
  });

  it("ignores unrelated hostile mutations when checking the implicit episode watermark", async () => {
    const fixture = structuredClone(tokyoFixture) as DreamFixture;
    const started = deferred<void>();
    const release = deferred<void>();
    let getterReads = 0;
    class DelayedAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        started.resolve();
        await release.promise;
        return super.extractClaims(request);
      }
    }
    const pristine = await runDream(
      structuredClone(tokyoFixture),
      new DeterministicAdapter(),
    );
    const pending = runDream(fixture, new DelayedAdapter());

    await started.promise;
    Object.defineProperty(fixture.plan, "label", {
      enumerable: true,
      configurable: true,
      get() {
        getterReads += 1;
        return "must not be read after Freeze";
      },
    });
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    fixture.episodes[0].payload = cycle as never;
    (fixture as unknown as Record<string, unknown>).irrelevantFunction = () =>
      "ignored";
    release.resolve();
    const result = await pending;

    expect(getterReads).toBe(0);
    expect(result.run.status).toBe("completed");
    expect(result.newEventsPending).toBe(false);
    expect(result.inputSnapshotSignature).toBe(
      pristine.inputSnapshotSignature,
    );
    expect(result.dreamOutputSignature).toBe(pristine.dreamOutputSignature);
  });

  it("only marks pending when implicit episode watermark metadata changes", async () => {
    const fixture = structuredClone(tokyoFixture) as DreamFixture;
    const started = deferred<void>();
    const release = deferred<void>();
    class DelayedAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        started.resolve();
        await release.promise;
        return super.extractClaims(request);
      }
    }
    const pristine = await runDream(
      structuredClone(tokyoFixture),
      new DeterministicAdapter(),
    );
    const pending = runDream(fixture, new DelayedAdapter());

    await started.promise;
    const latestEpisode = fixture.episodes
      .slice()
      .sort((left, right) =>
        left.ingestedAt < right.ingestedAt
          ? -1
          : left.ingestedAt > right.ingestedAt
            ? 1
            : left.id < right.id
              ? -1
              : left.id > right.id
                ? 1
                : 0,
      )
      .at(-1);
    if (latestEpisode === undefined) throw new TypeError("fixture has no episode");
    latestEpisode.contentHash = "f".repeat(64);
    (fixture as unknown as Record<string, unknown>).irrelevantFunction = () =>
      "ignored";
    release.resolve();
    const result = await pending;

    expect(result.run.status).toBe("completed");
    expect(result.newEventsPending).toBe(true);
    expect(result.run.newEventsPending).toBe(true);
    expect(result.inputSnapshotSignature).toBe(
      pristine.inputSnapshotSignature,
    );
    expect(result.dreamOutputSignature).not.toBe(pristine.dreamOutputSignature);
  });

  it("rejects accessors during Freeze without invoking them", async () => {
    const fixture = structuredClone(tokyoFixture) as DreamFixture;
    let getterReads = 0;
    Object.defineProperty(fixture.plan, "label", {
      enumerable: true,
      configurable: true,
      get() {
        getterReads += 1;
        return "must not be read";
      },
    });

    const result = await runDream(fixture, new DeterministicAdapter());

    expect(getterReads).toBe(0);
    expect(result.run.status).toBe("failed");
    expect(result.stages[0].status).toBe("failed");
    expect(result.error).toMatchObject({
      stage: "freeze",
      code: "snapshot_schema_invalid",
      source: "schema",
    });
    expect(result.proposals).toEqual([]);
  });

  it("snapshots adapter returns before later external mutation", async () => {
    let mutableData: unknown[] | undefined;
    class MutableAdapter extends DeterministicAdapter {
      override async extractClaims(request: ExtractRequest) {
        const result = await super.extractClaims(request);
        const mutable = structuredClone(result);
        if (mutable.ok) {
          mutableData = mutable.data;
          setTimeout(() => mutable.data.splice(0), 0);
        }
        return mutable;
      }
    }

    const result = await runDream(tokyoFixture, new MutableAdapter());
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(mutableData).toHaveLength(0);
    expect(result.run.status).toBe("completed");
    expect(result.claims).toHaveLength(12);
    expect(result.counts.claims).toBe(12);
  });

  it("keeps stale or expired scenarios non-executable and asks for refresh without weakening constraints", async () => {
    const expired = structuredClone(tokyoFixture) as DreamFixture;
    for (const snapshot of expired.inventory) {
      snapshot.expiresAt = "2026-09-01T21:00:00+08:00";
      const source = expired.sources.find(
        (item) => item.id === snapshot.sourceRef,
      );
      if (source !== undefined) {
        source.expiresAt = "2026-09-01T21:00:00+08:00";
      }
    }

    const result = await runDream(expired, new DeterministicAdapter());

    expect(result.run.status).toBe("completed");
    expect(result.scenarios).toHaveLength(2);
    expect(
      result.scenarios.every(
        (scenario) =>
          scenario.status === "needs_refresh" &&
          !scenario.feasible &&
          !scenario.zeroHardConflict,
      ),
    ).toBe(true);
    expect(result.proposals).toEqual([]);
    expect(result.counts.proposals).toBe(0);
    expect(result.wakeReport?.questions.join("\n")).toMatch(
      /刷新.*放宽硬约束.*不会自动降低/u,
    );
    expect(result.narration).toMatch(/刷新.*放宽硬约束/u);
  });

  it("fails Wake on narration outside the approved token whitelist without fallback", async () => {
    class HallucinatingNarrator extends DeterministicAdapter {
      override narrate() {
        return adapterSuccess(
          "新增事实：已完成酒店预订",
          this.describe(),
        );
      }
    }

    const result = await runDream(
      tokyoFixture,
      new HallucinatingNarrator(),
    );

    expect(result.run.status).toBe("failed");
    expect(result.error).toMatchObject({
      stage: "wake",
      code: "narrative_token_forbidden",
      source: "schema",
    });
    expect(result.stages.find((stage) => stage.stage === "wake")?.status).toBe(
      "failed",
    );
    expect(result.proposals).toEqual([]);
    expect(result.memoryProposals).toEqual([]);
    expect(result.wakeReport).toBeNull();
    expect(result.narration).toBe("");
  });

  it("fail-closes when a narrator tries to mutate its report and token whitelist", async () => {
    class MutatingNarrator extends DeterministicAdapter {
      tokenMutationBlocked = false;
      reportMutationBlocked = false;

      override narrate(request: NarrativeRequest) {
        try {
          request.allowedTokens.push("伪造事实：酒店已经预订");
        } catch (error) {
          this.tokenMutationBlocked = error instanceof TypeError;
        }
        try {
          request.model.summaryLines[0] = "伪造事实：酒店已经预订";
        } catch (error) {
          this.reportMutationBlocked = error instanceof TypeError;
        }
        return adapterSuccess("伪造事实：酒店已经预订", this.describe());
      }
    }
    const adapter = new MutatingNarrator();

    const result = await runDream(tokyoFixture, adapter);

    expect(adapter.tokenMutationBlocked).toBe(true);
    expect(adapter.reportMutationBlocked).toBe(true);
    expect(result.run.status).toBe("failed");
    expect(result.error).toMatchObject({
      stage: "wake",
      code: "narrative_token_forbidden",
      source: "schema",
    });
    expect(result.stages.find((stage) => stage.stage === "wake")?.status).toBe(
      "failed",
    );
    expect(result.stages.find((stage) => stage.stage === "review_ready")?.status).toBe(
      "pending",
    );
    expect(result.proposals).toEqual([]);
    expect(result.memoryProposals).toEqual([]);
    expect(result.wakeReport).toBeNull();
    expect(result.narration).toBe("");
    expect(result.dreamOutputSignature).toBeUndefined();
  });

  it("does not depend on wall clock, randomness, localeCompare, or network", async () => {
    const dateNow = vi
      .spyOn(Date, "now")
      .mockImplementation(() => {
        throw new Error("wall clock forbidden");
      });
    const random = vi
      .spyOn(Math, "random")
      .mockImplementation(() => {
        throw new Error("randomness forbidden");
      });
    const localeCompare = vi
      .spyOn(String.prototype, "localeCompare")
      .mockImplementation(() => {
        throw new Error("locale comparison forbidden");
      });
    const originalFetch = globalThis.fetch;
    const forbiddenFetch = vi.fn(() => {
      throw new Error("network forbidden");
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      writable: true,
      value: forbiddenFetch,
    });

    try {
      const first = await runDream(
        tokyoFixture,
        new DeterministicAdapter(),
      );
      const second = await runDream(
        tokyoFixture,
        new DeterministicAdapter(),
      );
      expect(first.run.status).toBe("completed");
      expect(first.dreamOutputSignature).toBe(second.dreamOutputSignature);
      expect(forbiddenFetch).not.toHaveBeenCalled();
    } finally {
      dateNow.mockRestore();
      random.mockRestore();
      localeCompare.mockRestore();
      Object.defineProperty(globalThis, "fetch", {
        configurable: true,
        writable: true,
        value: originalFetch,
      });
    }
  });

  it("freezes signature-relevant options before the first await", async () => {
    let observedLocale = "";
    class LocaleCapturingAdapter extends DeterministicAdapter {
      override extractClaims(request: ExtractRequest) {
        observedLocale = request.locale;
        return super.extractClaims(request);
      }
    }
    const options: RunDreamOptions = { locale: "zh-CN" };
    const pending = runDream(
      tokyoFixture,
      new LocaleCapturingAdapter(),
      options,
    );
    options.locale = "en-US";

    const frozen = await pending;
    const chinese = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
      { locale: "zh-CN" },
    );
    const english = await runDream(
      tokyoFixture,
      new DeterministicAdapter(),
      { locale: "en-US" },
    );

    expect(observedLocale).toBe("zh-CN");
    expect(frozen.inputSnapshotSignature).toBe(
      chinese.inputSnapshotSignature,
    );
    expect(chinese.inputSnapshotSignature).not.toBe(
      english.inputSnapshotSignature,
    );
  });

  it("classifies a thrown adapter exception safely without exposing its message", async () => {
    class ThrowingAdapter extends DeterministicAdapter {
      override generateHypotheses(): never {
        throw new Error("private provider detail must not escape");
      }
    }

    const result = await runDream(tokyoFixture, new ThrowingAdapter());

    expect(result.run.status).toBe("failed");
    expect(result.error).toEqual({
      stage: "incubate",
      code: "adapter_exception",
      message: "Adapter invocation failed safely.",
      retryable: false,
      source: "adapter",
    });
    expect(result.error?.message).not.toContain("private provider detail");
    expect(result.proposals).toEqual([]);
  });

  it("classifies a malformed adapter envelope as schema failure", async () => {
    class MissingMetaAdapter extends DeterministicAdapter {
      override extractClaims(): ReturnType<DreamingAdapter["extractClaims"]> {
        return Promise.resolve({
          ok: true,
          data: [],
          warnings: [],
          responseHash: "0".repeat(64),
        } as never);
      }
    }

    const result = await runDream(tokyoFixture, new MissingMetaAdapter());

    expect(result.run.status).toBe("failed");
    expect(result.error).toMatchObject({
      stage: "extract",
      code: "adapter_meta_invalid",
      source: "schema",
    });
    expect(result.proposals).toEqual([]);
  });

  it("classifies a malformed adapter failure envelope as schema failure", async () => {
    class MissingFailureAdapter extends DeterministicAdapter {
      override extractClaims(): ReturnType<DreamingAdapter["extractClaims"]> {
        return Promise.resolve({
          ok: false,
          meta: this.describe(),
          warnings: [],
        } as never);
      }
    }

    const result = await runDream(tokyoFixture, new MissingFailureAdapter());

    expect(result.run.status).toBe("failed");
    expect(result.error).toMatchObject({
      stage: "extract",
      code: "adapter_failure_invalid",
      source: "schema",
    });
    expect(result.stages.find((stage) => stage.stage === "extract")?.status).toBe(
      "failed",
    );
    expect(result.proposals).toEqual([]);
  });

  it("attributes a malformed final watermark to ReviewReady", async () => {
    let reads = 0;
    const result = await runDream(tokyoFixture, new DeterministicAdapter(), {
      latestWatermark: () => {
        reads += 1;
        return reads === 1 ? "watermark_9" : "";
      },
    });

    expect(result.run.status).toBe("failed");
    expect(result.error).toMatchObject({
      stage: "review_ready",
      code: "watermark_invalid",
      source: "schema",
    });
    expect(result.stages[0].status).toBe("completed");
    expect(result.stages.at(-1)?.status).toBe("failed");
    expect(result.stages.some((stage) => stage.status === "running")).toBe(false);
    expect(result.proposals).toEqual([]);
    expect(result.memoryProposals).toEqual([]);
    expect(result.dreamOutputSignature).toBeUndefined();
  });
});
