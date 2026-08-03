import { describe, expect, it, vi } from "vitest";

import { DeterministicAdapter } from "../adapters/DeterministicAdapter";
import type { DreamingAdapter } from "../adapters/DreamingAdapter";
import {
  DEFAULT_DEMO_SESSION_ID,
  createLabStore,
  labStoreStorageKey,
  type PlaybackScheduler,
  type StorageLike,
} from "./labStore";

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function gatedSecondRunAdapter(gate: ReturnType<typeof deferred<void>>): DreamingAdapter {
  const deterministic = new DeterministicAdapter();
  let extractCount = 0;
  return {
    describe: () => deterministic.describe(),
    async extractClaims(request) {
      extractCount += 1;
      if (extractCount === 2) await gate.promise;
      return deterministic.extractClaims(request);
    },
    generateHypotheses: (request) => deterministic.generateHypotheses(request),
    narrate: (request) => deterministic.narrate(request),
  };
}

function blockNextDigest() {
  const entered = deferred<void>();
  const release = deferred<void>();
  const original = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle);
  let shouldBlock = true;
  const spy = vi
    .spyOn(globalThis.crypto.subtle, "digest")
    .mockImplementation(async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
      if (shouldBlock) {
        shouldBlock = false;
        entered.resolve();
        await release.promise;
      }
      return original(algorithm, data);
    });
  return { entered: entered.promise, release: release.resolve, restore: () => spy.mockRestore() };
}

describe("lab application store", () => {
  it("provides a stable useSyncExternalStore snapshot and notifies subscribers once per change", async () => {
    const storage = new MemoryStorage();
    const store = createLabStore({ storage });
    await store.ready;

    const initial = store.getSnapshot();
    expect(store.getSnapshot()).toBe(initial);
    expect(initial).toMatchObject({
      demoSessionId: DEFAULT_DEMO_SESSION_ID,
      phase: "awake",
      projection: null,
      result: null,
      selectedScenarioId: null,
      route: "guided",
      perspective: "product",
      guidedStep: 1,
      readOnly: false,
      externalOperations: 0,
    });

    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.commands.setGuidedStep(2);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).not.toBe(initial);
    expect(store.getSnapshot()).toBe(store.getSnapshot());
    expect(store.getSnapshot().guidedStep).toBe(2);

    store.commands.switchPerspective("engineer");
    store.commands.setRoute("research");
    expect(store.getSnapshot()).toMatchObject({
      perspective: "engineer",
      route: "research",
    });
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    store.commands.setGuidedStep(3);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("runs the deterministic dream immediately when playback is skipped", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;

    const run = store.commands.startDream({ skipPlayback: true });
    expect(store.getSnapshot()).toMatchObject({
      phase: "dreaming",
      playback: { status: "playing", macro: "recall", engineStage: "freeze" },
    });

    await run;

    const wake = store.getSnapshot();
    expect(wake.phase).toBe("wake");
    expect(wake.result?.run.status).toBe("completed");
    expect(wake.result?.stages).toHaveLength(11);
    expect(wake.projection?.activePlan.version).toBe(3);
    expect(wake.projection?.memoryProposals[0]?.status).toBe("needs_confirmation");
    expect(
      wake.projection?.claims.some(
        (claim) => String(claim.id) === "claim_candidate_family_trip_relaxed_pacing",
      ),
    ).toBe(false);
    expect(wake.selectedScenarioId).toBe("scenario_minimal_change");
    expect(wake.playback).toEqual({
      status: "completed",
      macro: "wake",
      engineStage: "review_ready",
    });
    expect(wake.externalOperations).toBe(0);
  });

  it("cancels playback and discards a late compute result", async () => {
    const gate = deferred<void>();
    const scheduler: PlaybackScheduler = {
      wait: vi.fn(() => gate.promise),
    };
    const store = createLabStore({
      storage: new MemoryStorage(),
      playbackScheduler: scheduler,
    });
    await store.ready;

    const run = store.commands.startDream();
    expect(store.getSnapshot().phase).toBe("dreaming");
    store.commands.cancelDream();
    await run;

    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      projection: null,
      result: null,
      playback: { status: "canceled", macro: "idle", engineStage: null },
      externalOperations: 0,
    });
    gate.resolve();
  });

  it("settles playback when the Dream kernel fails", async () => {
    const deterministic = new DeterministicAdapter();
    const failingAdapter: DreamingAdapter = {
      describe: () => deterministic.describe(),
      async extractClaims() {
        throw new Error("fixture adapter failed");
      },
      generateHypotheses: (request) => deterministic.generateHypotheses(request),
      narrate: (request) => deterministic.narrate(request),
    };
    const store = createLabStore({
      storage: new MemoryStorage(),
      adapter: failingAdapter,
    });
    await store.ready;

    await store.commands.startDream();
    expect(store.getSnapshot()).toMatchObject({
      phase: "failed",
      result: null,
      projection: null,
      playback: { status: "canceled", macro: "idle", engineStage: null },
      error: { code: "dream_failed", recoverable: true },
    });
    store.commands.resetFailure();
    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      playback: { status: "canceled", macro: "idle", engineStage: null },
      error: null,
    });
  });

  it("fast-forwards an active playback without canceling its kernel result", async () => {
    const gate = deferred<void>();
    const scheduler: PlaybackScheduler = {
      wait: vi.fn(() => gate.promise),
    };
    const store = createLabStore({
      storage: new MemoryStorage(),
      playbackScheduler: scheduler,
    });
    await store.ready;
    store.commands.setGuidedStep(3);

    const originalRun = store.commands.startDream();
    expect(store.getSnapshot()).toMatchObject({
      phase: "dreaming",
      guidedStep: 3,
      playback: { status: "playing", engineStage: "freeze" },
    });

    const fastForwardedRun = store.commands.startDream({ skipPlayback: true });
    await fastForwardedRun;
    await originalRun;

    expect(store.getSnapshot()).toMatchObject({
      phase: "wake",
      guidedStep: 3,
      playback: {
        status: "completed",
        macro: "wake",
        engineStage: "review_ready",
      },
      externalOperations: 0,
    });
    expect(store.getSnapshot().result?.run.status).toBe("completed");
    gate.resolve();
  });

  it("uses a visible browser-only playback cadence that skip can terminate immediately", async () => {
    vi.useFakeTimers();
    const userAgent = vi
      .spyOn(window.navigator, "userAgent", "get")
      .mockReturnValue("DreamingLabBrowser/1.0");
    try {
      const store = createLabStore({ storage: new MemoryStorage() });
      await store.ready;

      const run = store.commands.startDream();
      await vi.advanceTimersByTimeAsync(100);
      expect(store.getSnapshot()).toMatchObject({
        phase: "dreaming",
        playback: { status: "playing", macro: "recall", engineStage: "freeze" },
      });

      const skipped = store.commands.startDream({ skipPlayback: true });
      await skipped;
      await run;
      expect(store.getSnapshot()).toMatchObject({
        phase: "wake",
        playback: {
          status: "completed",
          macro: "wake",
          engineStage: "review_ready",
        },
      });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      userAgent.mockRestore();
      vi.useRealTimers();
    }
  });

  it("does not navigate into Wake or Review without a completed signed run", async () => {
    const gate = deferred<void>();
    const store = createLabStore({
      storage: new MemoryStorage(),
      playbackScheduler: { wait: () => gate.promise },
    });
    await store.ready;
    store.commands.setGuidedStep(3);

    const run = store.commands.startDream();
    store.commands.cancelDream();
    await run;
    store.commands.setGuidedStep(4);
    store.commands.setGuidedStep(5);

    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      guidedStep: 3,
      result: null,
      projection: null,
    });
    gate.resolve();
  });

  it("keeps plan acceptance and candidate-memory confirmation independent and undoes each ledger entry", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });

    store.commands.selectScenario("scenario_comfort_first");
    expect(store.getSnapshot().selectedScenarioId).toBe("scenario_comfort_first");

    await store.commands.acceptPlan("proposal_comfort_first");
    const accepted = store.getSnapshot();
    expect(accepted.phase).toBe("accepted");
    expect(accepted.projection?.activePlan).toMatchObject({
      version: 4,
      status: "draft",
      totalCny: 19_330,
    });
    expect(accepted.projection?.memoryProposals[0]?.status).toBe(
      "needs_confirmation",
    );
    const acceptedPlanId = accepted.projection?.activePlan.id;
    const planReview = accepted.projection?.reviewActions.find(
      (action) => action.targetKind === "plan" && action.action === "accept_plan",
    );
    expect(planReview).toBeDefined();

    await store.commands.confirmMemory(
      "memory_proposal_family_trip_relaxed_pacing",
    );
    const confirmed = store.getSnapshot();
    expect(confirmed.phase).toBe("accepted");
    expect(confirmed.projection?.activePlan.id).toBe(acceptedPlanId);
    expect(confirmed.projection?.memoryProposals[0]?.status).toBe("confirmed");
    expect(
      confirmed.projection?.claims.find(
        (claim) => String(claim.id) === "claim_candidate_family_trip_relaxed_pacing",
      )?.status,
    ).toBe("confirmed");
    const memoryReview = confirmed.projection?.reviewActions.find(
      (action) =>
        action.targetKind === "memory" && action.action === "confirm_memory",
    );
    expect(memoryReview).toBeDefined();

    await store.commands.undoMemory(memoryReview!.id);
    const memoryUndone = store.getSnapshot();
    expect(memoryUndone.phase).toBe("undone");
    expect(memoryUndone.projection?.activePlan.id).toBe(acceptedPlanId);
    expect(memoryUndone.projection?.memoryProposals[0]?.status).toBe("undone");
    expect(
      memoryUndone.projection?.claims.find(
        (claim) => String(claim.id) === "claim_candidate_family_trip_relaxed_pacing",
      )?.status,
    ).toBe("invalidated");

    await store.commands.undoPlan(planReview!.id);
    const planUndone = store.getSnapshot();
    expect(planUndone.phase).toBe("undone");
    expect(planUndone.projection?.activePlan).toMatchObject({
      id: "plan_version_tokyo_v3",
      version: 3,
    });
    expect(planUndone.projection?.planVersions).toHaveLength(2);
    expect(planUndone.lastUndoResolution).toBeNull();
    expect(planUndone.externalOperations).toBe(0);
  });

  it("fails closed for unknown reviews but treats concurrent duplicate acceptance as an idempotent success", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });

    const beforeUnknown = store.getSnapshot().projection;
    await store.commands.acceptPlan("proposal_not_in_snapshot");
    expect(store.getSnapshot()).toMatchObject({
      phase: "failed",
      projection: beforeUnknown,
      error: { code: "proposal_not_found" },
    });

    store.commands.resetFailure();
    expect(store.getSnapshot().phase).toBe("wake");
    const proposalId = "proposal_minimal_change";
    await Promise.all([
      store.commands.acceptPlan(proposalId),
      store.commands.acceptPlan(proposalId),
    ]);

    expect(
      store
        .getSnapshot()
        .projection?.reviewActions.filter(
          (action) => action.targetKind === "plan" && action.action === "accept_plan",
        ),
    ).toHaveLength(1);
    expect(store.getSnapshot()).toMatchObject({
      phase: "accepted",
      error: null,
      externalOperations: 0,
    });
  });

  it("does not expose a sibling proposal after the active plan head advances", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });
    await store.commands.acceptPlan("proposal_minimal_change");

    store.commands.selectScenario("scenario_comfort_first");
    await store.commands.acceptPlan("proposal_comfort_first");

    expect(store.getSnapshot()).toMatchObject({
      phase: "accepted",
      selectedScenarioId: "scenario_minimal_change",
      projection: {
        activePlan: { version: 4, totalCny: 18_870 },
        reviewActions: [{ targetKind: "plan", action: "accept_plan" }],
      },
      error: null,
    });
  });

  it("invalidates an in-flight review when resetDemo clears the session", async () => {
    const storage = new MemoryStorage();
    const store = createLabStore({ storage });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });
    const digest = blockNextDigest();

    try {
      const acceptance = store.commands.acceptPlan("proposal_minimal_change");
      await digest.entered;
      await store.commands.resetDemo();
      digest.release();
      await acceptance;

      expect(store.getSnapshot()).toMatchObject({
        phase: "awake",
        projection: null,
        result: null,
        guidedStep: 1,
        error: null,
      });
      expect(storage.getItem(labStoreStorageKey(DEFAULT_DEMO_SESSION_ID))).toBeNull();
    } finally {
      digest.release();
      digest.restore();
    }
  });

  it("does not let a rerun/cancel baseline erase a concurrently accepted V4", async () => {
    const runGate = deferred<void>();
    const store = createLabStore({
      storage: new MemoryStorage(),
      adapter: gatedSecondRunAdapter(runGate),
    });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });
    const digest = blockNextDigest();

    try {
      const acceptance = store.commands.acceptPlan("proposal_minimal_change");
      await digest.entered;
      const rerun = store.commands.startDream({ skipPlayback: true });
      digest.release();
      await acceptance;
      store.commands.cancelDream();
      runGate.resolve();
      await rerun;

      expect(store.getSnapshot()).toMatchObject({
        phase: "accepted",
        projection: {
          activePlan: { version: 4, totalCny: 18_870 },
          reviewActions: [{ targetKind: "plan", action: "accept_plan" }],
        },
        error: null,
      });
    } finally {
      digest.release();
      runGate.resolve();
      digest.restore();
    }
  });

  it("buffers pre-ready UI preferences without overwriting the persisted review ledger", async () => {
    const storage = new MemoryStorage();
    const first = createLabStore({ storage });
    await first.ready;
    await first.commands.startDream({ skipPlayback: true });
    await first.commands.acceptPlan("proposal_comfort_first");

    const replayGate = deferred<void>();
    const deterministic = new DeterministicAdapter();
    const delayedAdapter: DreamingAdapter = {
      describe: () => deterministic.describe(),
      async extractClaims(request) {
        await replayGate.promise;
        return deterministic.extractClaims(request);
      },
      generateHypotheses: (request) => deterministic.generateHypotheses(request),
      narrate: (request) => deterministic.narrate(request),
    };
    const restored = createLabStore({ storage, adapter: delayedAdapter });

    restored.commands.setGuidedStep(5);
    restored.commands.switchPerspective("engineer");
    const beforeReady = JSON.parse(
      storage.getItem(labStoreStorageKey(DEFAULT_DEMO_SESSION_ID))!,
    ) as { reviewActions: unknown[] };
    expect(beforeReady.reviewActions).toHaveLength(1);

    replayGate.resolve();
    await restored.ready;
    expect(restored.getSnapshot()).toMatchObject({
      phase: "accepted",
      guidedStep: 5,
      perspective: "engineer",
      projection: {
        activePlan: { version: 4, totalCny: 19_330 },
        reviewActions: [{ targetKind: "plan", action: "accept_plan" }],
      },
    });
    const afterReady = JSON.parse(
      storage.getItem(labStoreStorageKey(DEFAULT_DEMO_SESSION_ID))!,
    ) as { reviewActions: unknown[]; guidedStep: number; perspective: string };
    expect(afterReady).toMatchObject({
      guidedStep: 5,
      perspective: "engineer",
    });
    expect(afterReady.reviewActions).toHaveLength(1);

    const nextReload = createLabStore({ storage });
    await nextReload.ready;
    expect(nextReload.getSnapshot()).toMatchObject({
      phase: "accepted",
      guidedStep: 5,
      perspective: "engineer",
      projection: {
        activePlan: { version: 4, totalCny: 19_330 },
        reviewActions: [{ targetKind: "plan", action: "accept_plan" }],
      },
    });
  });

  it("keeps equivalent accept, confirm, and undo commands idempotent", async () => {
    const storage = new MemoryStorage();
    const store = createLabStore({ storage });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });

    await store.commands.acceptPlan("proposal_minimal_change");
    await store.commands.acceptPlan("proposal_minimal_change");
    await store.commands.confirmMemory("memory_proposal_family_trip_relaxed_pacing");
    await store.commands.confirmMemory("memory_proposal_family_trip_relaxed_pacing");

    const accepted = store.getSnapshot().projection!;
    const planReview = accepted.reviewActions.find(
      (action) => action.targetKind === "plan" && action.action === "accept_plan",
    )!;
    const memoryReview = accepted.reviewActions.find(
      (action) => action.targetKind === "memory" && action.action === "confirm_memory",
    )!;
    await store.commands.undoMemory(memoryReview.id);
    await store.commands.undoMemory(memoryReview.id);
    await store.commands.undoPlan(planReview.id);
    await store.commands.undoPlan(planReview.id);

    const final = store.getSnapshot();
    expect(final.phase).toBe("undone");
    expect(final.error).toBeNull();
    expect(
      final.projection?.reviewActions.filter(
        (action) => action.targetKind === "plan" && action.action === "accept_plan",
      ),
    ).toHaveLength(1);
    expect(
      final.projection?.reviewActions.filter(
        (action) => action.targetKind === "memory" && action.action === "confirm_memory",
      ),
    ).toHaveLength(1);
    expect(
      final.projection?.reviewActions.filter(
        (action) => action.targetKind === "plan" && action.action === "undo",
      ),
    ).toHaveLength(1);
    expect(
      final.projection?.reviewActions.filter(
        (action) => action.targetKind === "memory" && action.action === "undo",
      ),
    ).toHaveLength(1);

    const persisted = JSON.parse(
      storage.getItem(labStoreStorageKey(DEFAULT_DEMO_SESSION_ID))!,
    ) as { reviewActions: unknown[] };
    expect(persisted.reviewActions).toEqual([
      { action: "accept_plan", proposalId: "proposal_minimal_change" },
      {
        action: "confirm_memory",
        memoryProposalId: "memory_proposal_family_trip_relaxed_pacing",
      },
      { action: "undo_memory", reversalOf: memoryReview.id },
      { action: "undo_plan", reversalOf: planReview.id },
    ]);

    const rehydrated = createLabStore({ storage });
    await rehydrated.ready;
    expect(rehydrated.getSnapshot()).toMatchObject({
      phase: "undone",
      projection: {
        activePlan: { id: "plan_version_tokyo_v3", version: 3 },
        memoryProposals: [{ status: "undone" }],
      },
      error: null,
      readOnly: false,
    });
    expect(rehydrated.getSnapshot().projection?.reviewActions).toEqual(
      final.projection?.reviewActions,
    );
  });

  it("persists only the versioned UI/event whitelist and deterministically rehydrates review state", async () => {
    const storage = new MemoryStorage();
    const first = createLabStore({ storage });
    await first.ready;
    await first.commands.startDream({ skipPlayback: true });
    first.commands.setGuidedStep(5);
    first.commands.switchPerspective("engineer");
    first.commands.setRoute("research");
    first.commands.selectScenario("scenario_comfort_first");
    await first.commands.acceptPlan("proposal_comfort_first");
    await first.commands.confirmMemory(
      "memory_proposal_family_trip_relaxed_pacing",
    );

    const key = labStoreStorageKey(DEFAULT_DEMO_SESSION_ID);
    const raw = storage.getItem(key);
    expect(raw).not.toBeNull();
    const persisted = JSON.parse(raw!) as Record<string, unknown>;
    expect(Object.keys(persisted).sort()).toEqual([
      "demoSessionId",
      "guidedStep",
      "perspective",
      "reviewActions",
      "selectedScenarioId",
      "version",
    ]);
    expect(persisted).toMatchObject({
      version: 2,
      demoSessionId: DEFAULT_DEMO_SESSION_ID,
      guidedStep: 5,
      selectedScenarioId: "scenario_comfort_first",
      perspective: "engineer",
    });
    expect(persisted.reviewActions).toEqual([
      {
        action: "accept_plan",
        proposalId: "proposal_comfort_first",
      },
      {
        action: "confirm_memory",
        memoryProposalId: "memory_proposal_family_trip_relaxed_pacing",
      },
    ]);
    expect(raw).not.toContain('"fixture"');
    expect(raw).not.toContain('"projection"');
    expect(raw).not.toContain('"result"');
    expect(raw).not.toMatch(/signature|patch|claim|occurredAt|idempotencyKey/iu);

    const restored = createLabStore({ storage });
    expect(restored.commands.initialize()).toBe(restored.ready);
    await restored.ready;
    const snapshot = restored.getSnapshot();
    expect(snapshot).toMatchObject({
      phase: "accepted",
      guidedStep: 5,
      selectedScenarioId: "scenario_comfort_first",
      perspective: "engineer",
      route: "guided",
      readOnly: false,
      warning: null,
      externalOperations: 0,
    });
    expect(snapshot.result?.run.status).toBe("completed");
    expect(snapshot.projection?.activePlan).toMatchObject({
      version: 4,
      totalCny: 19_330,
    });
    expect(snapshot.projection?.memoryProposals[0]?.status).toBe("confirmed");
    expect(snapshot.projection?.reviewActions).toEqual(
      first.getSnapshot().projection?.reviewActions,
    );
  });

  it("falls back to a read-only fixture on corrupt storage and resetDemo recovers cleanly", async () => {
    const storage = new MemoryStorage();
    const key = labStoreStorageKey(DEFAULT_DEMO_SESSION_ID);
    storage.setItem(key, '{"version":2,"reviewActions":[{"action":"accept_plan"}]}');

    const store = createLabStore({ storage });
    await store.ready;
    const fallback = store.getSnapshot();
    expect(fallback).toMatchObject({
      phase: "awake",
      projection: null,
      result: null,
      readOnly: true,
      warning: {
        code: "storage_corrupt",
        recoverable: true,
      },
      externalOperations: 0,
    });

    await store.commands.startDream({ skipPlayback: true });
    expect(store.getSnapshot()).toMatchObject({
      phase: "failed",
      readOnly: true,
      error: { code: "read_only" },
      projection: null,
    });

    await store.commands.resetDemo();
    expect(storage.getItem(key)).toBeNull();
    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      readOnly: false,
      warning: null,
      error: null,
      guidedStep: 1,
      perspective: "product",
      route: "guided",
    });
    await store.commands.startDream({ skipPlayback: true });
    expect(store.getSnapshot().phase).toBe("wake");
  });

  it("fails closed when persistence claims a review step without a signed wake", async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      labStoreStorageKey(DEFAULT_DEMO_SESSION_ID),
      JSON.stringify({
        version: 2,
        demoSessionId: DEFAULT_DEMO_SESSION_ID,
        guidedStep: 5,
        selectedScenarioId: null,
        perspective: "product",
        reviewActions: [],
      }),
    );

    const store = createLabStore({ storage });
    await store.ready;
    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      guidedStep: 1,
      result: null,
      projection: null,
      readOnly: true,
      warning: { code: "storage_corrupt", recoverable: true },
    });
  });

  it("ignores the retired full-action v1 storage key", async () => {
    const storage = new MemoryStorage();
    const oldKey = `ota-dreaming-memory-lab:v1:${DEFAULT_DEMO_SESSION_ID}`;
    storage.setItem(
      oldKey,
      JSON.stringify({
        version: 1,
        demoSessionId: DEFAULT_DEMO_SESSION_ID,
        guidedStep: 5,
        selectedScenarioId: "scenario_minimal_change",
        perspective: "engineer",
        reviewActions: [{ action: "legacy_full_action" }],
      }),
    );

    const store = createLabStore({ storage });
    await store.ready;
    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      guidedStep: 1,
      result: null,
      projection: null,
      readOnly: false,
      warning: null,
    });
    expect(storage.getItem(oldKey)).not.toBeNull();
    expect(storage.getItem(labStoreStorageKey(DEFAULT_DEMO_SESSION_ID))).toBeNull();
  });

  it("keeps failure previews non-committing and resetFailure restores the derived phase", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });
    store.commands.setGuidedStep(4);
    const projection = store.getSnapshot().projection;
    const selectedScenarioId = store.getSnapshot().selectedScenarioId;

    store.commands.previewFailure("adapter_timeout");
    expect(store.getSnapshot()).toMatchObject({
      phase: "failed",
      projection,
      failurePreview: {
        code: "adapter_timeout",
        blocksCommit: true,
      },
      externalOperations: 0,
    });

    store.commands.setGuidedStep(5);
    store.commands.selectScenario("scenario_comfort_first");
    expect(store.getSnapshot()).toMatchObject({
      guidedStep: 4,
      selectedScenarioId,
      phase: "failed",
      failurePreview: { code: "adapter_timeout", blocksCommit: true },
    });

    await store.commands.acceptPlan("proposal_minimal_change");
    expect(store.getSnapshot()).toMatchObject({
      phase: "failed",
      projection,
      failurePreview: { code: "adapter_timeout", blocksCommit: true },
      error: null,
    });
    expect(store.getSnapshot().projection?.reviewActions).toHaveLength(0);

    store.commands.resetFailure();
    expect(store.getSnapshot()).toMatchObject({
      phase: "wake",
      projection,
      failurePreview: null,
      error: null,
    });
  });

  it("invalidates an in-flight acceptance when a failure preview opens", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });
    const digest = blockNextDigest();

    try {
      const acceptance = store.commands.acceptPlan("proposal_minimal_change");
      await digest.entered;
      store.commands.previewFailure("adapter_timeout");
      digest.release();
      await acceptance;

      expect(store.getSnapshot()).toMatchObject({
        phase: "failed",
        projection: {
          activePlan: { version: 3 },
          reviewActions: [],
        },
        failurePreview: {
          code: "adapter_timeout",
          blocksCommit: true,
        },
        error: null,
      });
    } finally {
      digest.release();
      digest.restore();
    }
  });

  it("cancels active playback when a failure preview takes ownership", async () => {
    const gate = deferred<void>();
    const store = createLabStore({
      storage: new MemoryStorage(),
      playbackScheduler: { wait: () => gate.promise },
    });
    await store.ready;

    const run = store.commands.startDream();
    store.commands.previewFailure("adapter_timeout");
    await run;
    expect(store.getSnapshot()).toMatchObject({
      phase: "failed",
      result: null,
      projection: null,
      playback: { status: "canceled", macro: "idle", engineStage: null },
      failurePreview: { code: "adapter_timeout", blocksCommit: true },
    });

    store.commands.resetFailure();
    expect(store.getSnapshot()).toMatchObject({
      phase: "awake",
      playback: { status: "canceled", macro: "idle", engineStage: null },
      failurePreview: null,
    });
    gate.resolve();
  });

  it("deep-freezes nested snapshots exposed to consumers", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });

    const exposed = store.getSnapshot();
    expect(Object.isFrozen(exposed)).toBe(true);
    expect(Object.isFrozen(exposed.fixture)).toBe(true);
    expect(Object.isFrozen(exposed.fixture.sources)).toBe(true);
    expect(Object.isFrozen(exposed.fixture.sources[0]?.content)).toBe(true);
    expect(Object.isFrozen(exposed.projection)).toBe(true);
    expect(Object.isFrozen(exposed.projection?.activePlan.days)).toBe(true);
  });
});
