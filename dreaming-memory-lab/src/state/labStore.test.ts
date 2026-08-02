import { describe, expect, it, vi } from "vitest";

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

  it("fails closed for unknown or concurrent duplicate review mutations and can reset the failure", async () => {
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
      phase: "failed",
      error: { code: "review_failed" },
      externalOperations: 0,
    });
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
      version: 1,
      demoSessionId: DEFAULT_DEMO_SESSION_ID,
      guidedStep: 5,
      selectedScenarioId: "scenario_comfort_first",
      perspective: "engineer",
    });
    expect(raw).not.toContain('"fixture"');
    expect(raw).not.toContain('"projection"');
    expect(raw).not.toContain('"result"');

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
    storage.setItem(key, '{"version":1,"reviewActions":[{"action":"accept_plan"}]}');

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

  it("keeps failure previews non-committing and resetFailure restores the derived phase", async () => {
    const store = createLabStore({ storage: new MemoryStorage() });
    await store.ready;
    await store.commands.startDream({ skipPlayback: true });
    const projection = store.getSnapshot().projection;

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

    store.commands.resetFailure();
    expect(store.getSnapshot()).toMatchObject({
      phase: "wake",
      projection,
      failurePreview: null,
      error: null,
    });
  });
});
