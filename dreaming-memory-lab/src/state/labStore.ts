import { DeterministicAdapter } from "../adapters/DeterministicAdapter";
import type { DreamingAdapter } from "../adapters/DreamingAdapter";
import { tokyoFixture } from "../data/tokyoFixture";
import { canonicalize } from "../domain/canonical";
import { runDream, type DreamRunResult } from "../domain/runDream";
import {
  acceptProposal,
  confirmMemory,
  createLabProjection,
  isPlanUndoResolution,
  undoMemoryReview,
  undoPlanReview,
  type PlanUndoResolution,
  type ReviewProjection,
} from "../domain/review";
import type {
  DreamFixture,
  DreamStage,
  ReviewAction,
  ScenarioId,
  WakeReportModel,
} from "../domain/types";

export const DEFAULT_DEMO_SESSION_ID = "demo_session_tokyo_family_v1";
export const LAB_STORE_STORAGE_VERSION = 1 as const;
const LAB_STORE_STORAGE_PREFIX = "ota-dreaming-memory-lab";
const MAX_PERSISTED_BYTES = 256 * 1024;
const MAX_REVIEW_ACTIONS = 100;

export function labStoreStorageKey(demoSessionId: string): string {
  return `${LAB_STORE_STORAGE_PREFIX}:v${LAB_STORE_STORAGE_VERSION}:${demoSessionId}`;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LabPhase =
  | "awake"
  | "dreaming"
  | "wake"
  | "accepted"
  | "undone"
  | "failed";

export type LabRoute = "guided" | "lab" | "research";
export type LabPerspective = "product" | "engineer";

export type FailurePreviewCode =
  | "adapter_timeout"
  | "stale_snapshot"
  | "expired_inventory"
  | "no_feasible_branch"
  | "invalid_evidence"
  | "corrupted_storage";

export type PlaybackMacro =
  | "idle"
  | "recall"
  | "reconcile"
  | "imagine"
  | "wake";

export interface PlaybackState {
  status: "idle" | "playing" | "completed" | "canceled";
  macro: PlaybackMacro;
  engineStage: DreamStage | null;
}

export interface PlaybackFrame {
  macro: Exclude<PlaybackMacro, "idle">;
  engineStage: DreamStage;
}

export interface PlaybackScheduler {
  wait(frame: PlaybackFrame, signal: AbortSignal): Promise<void>;
}

export interface LabProblem {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface LabFailurePreview extends LabProblem {
  code: FailurePreviewCode;
  blocksCommit: true;
}

export interface LabStoreSnapshot {
  demoSessionId: string;
  fixture: DreamFixture;
  projection: ReviewProjection | null;
  result: DreamRunResult | null;
  wakeReport: WakeReportModel | null;
  phase: LabPhase;
  playback: PlaybackState;
  selectedScenarioId: ScenarioId | null;
  route: LabRoute;
  perspective: LabPerspective;
  guidedStep: 1 | 2 | 3 | 4 | 5;
  readOnly: boolean;
  warning: LabProblem | null;
  error: LabProblem | null;
  failurePreview: LabFailurePreview | null;
  lastUndoResolution: PlanUndoResolution | null;
  externalOperations: 0;
}

export interface LabStoreOptions {
  storage?: StorageLike;
  demoSessionId?: string;
  fixture?: DreamFixture;
  adapter?: DreamingAdapter;
  playbackScheduler?: PlaybackScheduler;
}

export interface LabCommands {
  initialize(): Promise<void>;
  resetDemo(): Promise<void>;
  setGuidedStep(step: number): void;
  setRoute(route: LabRoute): void;
  switchPerspective(perspective?: LabPerspective): void;
  startDream(options?: { skipPlayback?: boolean }): Promise<void>;
  cancelDream(): void;
  selectScenario(scenarioId: string): void;
  acceptPlan(proposalId: string): Promise<void>;
  confirmMemory(memoryProposalId: string): Promise<void>;
  undoPlan(reviewId: string): Promise<void>;
  undoMemory(reviewId: string): Promise<void>;
  previewFailure(code?: FailurePreviewCode): void;
  resetFailure(): void;
}

export interface LabStore {
  getSnapshot(): LabStoreSnapshot;
  subscribe(listener: () => void): () => void;
  readonly commands: LabCommands;
  readonly ready: Promise<void>;
}

interface PersistedLabStateV1 {
  version: typeof LAB_STORE_STORAGE_VERSION;
  demoSessionId: string;
  guidedStep: 1 | 2 | 3 | 4 | 5;
  selectedScenarioId: ScenarioId | null;
  perspective: LabPerspective;
  reviewActions: ReviewAction[];
}

function toGuidedStep(value: number): 1 | 2 | 3 | 4 | 5 {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new RangeError("Guided step must be an integer from 1 through 5.");
  }
  return value as 1 | 2 | 3 | 4 | 5;
}

const playbackFrames = [
  { macro: "recall", engineStage: "freeze" },
  { macro: "recall", engineStage: "replay" },
  { macro: "reconcile", engineStage: "extract" },
  { macro: "reconcile", engineStage: "consolidate" },
  { macro: "reconcile", engineStage: "resolve" },
  { macro: "imagine", engineStage: "incubate" },
  { macro: "imagine", engineStage: "simulate" },
  { macro: "imagine", engineStage: "critique" },
  { macro: "imagine", engineStage: "rank" },
  { macro: "wake", engineStage: "wake" },
  { macro: "wake", engineStage: "review_ready" },
] as const satisfies readonly PlaybackFrame[];

const immediatePlaybackScheduler: PlaybackScheduler = {
  async wait() {},
};

const failurePreviews: Record<FailurePreviewCode, string> = {
  adapter_timeout:
    "本地 Sidecar 超时；未写入任何派生结果，请切回 Local Deterministic 后重试。",
  stale_snapshot:
    "冻结快照后出现了新事件；本次结果不可提交，请基于最新事件重新 Dream。",
  expired_inventory:
    "必要库存已过期；方案不可提交，请刷新库存后重新推演。",
  no_feasible_branch:
    "没有满足全部硬约束的分支；系统不会推荐或提交不安全方案。",
  invalid_evidence:
    "证据锚点校验失败；相关 Claim 与 Proposal 已被拒绝，请检查来源链。",
  corrupted_storage:
    "本地演示状态损坏；已回退到只读 Fixture，请重置 Demo 恢复。",
};

class PlaybackCanceledError extends Error {
  constructor() {
    super("Dream playback canceled.");
    this.name = "PlaybackCanceledError";
  }
}

class StoreCommandError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "StoreCommandError";
  }
}

function waitForPlayback(
  scheduler: PlaybackScheduler,
  frame: PlaybackFrame,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.reject(new PlaybackCanceledError());
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => reject(new PlaybackCanceledError());
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve()
      .then(() => scheduler.wait(frame, signal))
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}

function cloneFixture(fixture: DreamFixture): DreamFixture {
  return structuredClone(fixture);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
): boolean {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return (
    actual.length === sortedExpected.length &&
    actual.every((key, index) => key === sortedExpected[index])
  );
}

function parsePersistedState(
  raw: string,
  demoSessionId: string,
): PersistedLabStateV1 {
  if (raw.length > MAX_PERSISTED_BYTES) {
    throw new TypeError("Persisted demo state exceeds the local size limit.");
  }
  const parsed: unknown = JSON.parse(raw);
  if (
    !isRecord(parsed) ||
    !hasExactKeys(parsed, [
      "version",
      "demoSessionId",
      "guidedStep",
      "selectedScenarioId",
      "perspective",
      "reviewActions",
    ]) ||
    parsed.version !== LAB_STORE_STORAGE_VERSION ||
    parsed.demoSessionId !== demoSessionId ||
    typeof parsed.guidedStep !== "number" ||
    (parsed.perspective !== "product" && parsed.perspective !== "engineer") ||
    !Array.isArray(parsed.reviewActions) ||
    parsed.reviewActions.length > MAX_REVIEW_ACTIONS ||
    !(
      parsed.selectedScenarioId === null ||
      (typeof parsed.selectedScenarioId === "string" &&
        parsed.selectedScenarioId.length > 0)
    )
  ) {
    throw new TypeError("Persisted demo state does not match schema version 1.");
  }
  const step = toGuidedStep(parsed.guidedStep);
  const seenReviewIds = new Set<string>();
  for (const action of parsed.reviewActions) {
    if (
      !isRecord(action) ||
      typeof action.id !== "string" ||
      action.id.length === 0 ||
      (action.targetKind !== "plan" && action.targetKind !== "memory") ||
      typeof action.action !== "string" ||
      action.action.length === 0 ||
      seenReviewIds.has(action.id)
    ) {
      throw new TypeError("Persisted review ledger is malformed.");
    }
    seenReviewIds.add(action.id);
    canonicalize(action);
  }
  return {
    version: LAB_STORE_STORAGE_VERSION,
    demoSessionId,
    guidedStep: step,
    selectedScenarioId:
      parsed.selectedScenarioId === null
        ? null
        : (parsed.selectedScenarioId as ScenarioId),
    perspective: parsed.perspective,
    reviewActions: parsed.reviewActions as ReviewAction[],
  };
}

function persistedState(snapshot: LabStoreSnapshot): PersistedLabStateV1 {
  return {
    version: LAB_STORE_STORAGE_VERSION,
    demoSessionId: snapshot.demoSessionId,
    guidedStep: snapshot.guidedStep,
    selectedScenarioId: snapshot.selectedScenarioId,
    perspective: snapshot.perspective,
    reviewActions: snapshot.projection?.reviewActions ?? [],
  };
}

function projectionPhase(projection: ReviewProjection | null): LabPhase {
  if (projection === null) return "awake";
  const latest = projection.reviewActions.at(-1);
  if (latest === undefined) return "wake";
  return latest.action === "undo" ? "undone" : "accepted";
}

function defaultBrowserStorage(): StorageLike | undefined {
  if (
    typeof window === "undefined" ||
    window.navigator.userAgent.toLowerCase().includes("jsdom")
  ) {
    return undefined;
  }
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function problemMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown application error.";
}

async function replayPersistedReviews(
  fixture: DreamFixture,
  adapter: DreamingAdapter,
  actions: ReviewAction[],
): Promise<{ result: DreamRunResult; projection: ReviewProjection }> {
  const result = await runDream(fixture, adapter);
  if (
    result.run.status !== "completed" ||
    result.error !== undefined ||
    result.dreamOutputSignature === undefined
  ) {
    throw new TypeError("The persisted session cannot reproduce its dream baseline.");
  }
  let projection = await createLabProjection(fixture, result);
  for (const persistedAction of actions) {
    const beforeCount = projection.reviewActions.length;
    let next: ReviewProjection;
    if (
      persistedAction.targetKind === "plan" &&
      persistedAction.action === "accept_plan"
    ) {
      const proposal = projection.proposals.find(
        (candidate) => candidate.id === persistedAction.proposalId,
      );
      if (proposal === undefined) {
        throw new TypeError("Persisted plan proposal is missing from the baseline.");
      }
      next = await acceptProposal(projection, proposal);
    } else if (
      persistedAction.targetKind === "plan" &&
      persistedAction.action === "undo"
    ) {
      const undone = await undoPlanReview(projection, persistedAction.reversalOf);
      if (isPlanUndoResolution(undone)) {
        throw new TypeError("Persisted plan undo requires unresolved branch handling.");
      }
      next = undone;
    } else if (
      persistedAction.targetKind === "memory" &&
      persistedAction.action === "confirm_memory"
    ) {
      const proposal = projection.memoryProposals.find(
        (candidate) => candidate.id === persistedAction.memoryProposalId,
      );
      if (proposal === undefined) {
        throw new TypeError("Persisted memory proposal is missing from the baseline.");
      }
      next = await confirmMemory(projection, proposal);
    } else if (
      persistedAction.targetKind === "memory" &&
      persistedAction.action === "undo"
    ) {
      next = await undoMemoryReview(projection, persistedAction.reversalOf);
    } else {
      throw new TypeError("Persisted review action is outside the command allow-list.");
    }
    const generatedAction = next.reviewActions.at(-1);
    if (
      next.reviewActions.length !== beforeCount + 1 ||
      generatedAction === undefined ||
      canonicalize(generatedAction) !== canonicalize(persistedAction)
    ) {
      throw new TypeError("Persisted review action failed deterministic replay.");
    }
    projection = next;
  }
  if (canonicalize(projection.reviewActions) !== canonicalize(actions)) {
    throw new TypeError("Persisted review ledger failed final replay verification.");
  }
  return { result, projection };
}

export function createLabStore(options: LabStoreOptions = {}): LabStore {
  const listeners = new Set<() => void>();
  const fixtureTemplate = cloneFixture(options.fixture ?? tokyoFixture);
  const adapter = options.adapter ?? new DeterministicAdapter();
  const scheduler = options.playbackScheduler ?? immediatePlaybackScheduler;
  const storage = options.storage ?? defaultBrowserStorage();
  const demoSessionId = options.demoSessionId ?? DEFAULT_DEMO_SESSION_ID;
  const storageKey = labStoreStorageKey(demoSessionId);

  const initialSnapshot = (): LabStoreSnapshot => ({
    demoSessionId,
    fixture: cloneFixture(fixtureTemplate),
    projection: null,
    result: null,
    wakeReport: null,
    phase: "awake",
    playback: Object.freeze({
      status: "idle",
      macro: "idle",
      engineStage: null,
    }),
    selectedScenarioId: null,
    route: "guided",
    perspective: "product",
    guidedStep: 1,
    readOnly: false,
    warning: null,
    error: null,
    failurePreview: null,
    lastUndoResolution: null,
    externalOperations: 0,
  });

  let snapshot: LabStoreSnapshot = Object.freeze(initialSnapshot());
  const publish = (next: LabStoreSnapshot): void => {
    if (next === snapshot) return;
    snapshot = Object.freeze(next);
    for (const listener of [...listeners]) listener();
  };

  const writeSnapshot = (next: LabStoreSnapshot): void => {
    if (storage === undefined) return;
    storage.setItem(storageKey, JSON.stringify(persistedState(next)));
  };

  const publishPersistent = (next: LabStoreSnapshot): void => {
    if (!snapshot.readOnly) writeSnapshot(next);
    publish(next);
  };

  const fail = (code: string, message: string): void => {
    publish({
      ...snapshot,
      phase: "failed",
      error: { code, message, recoverable: true },
      failurePreview: null,
      lastUndoResolution: null,
    });
  };

  interface ActiveRun {
    token: symbol;
    controller: AbortController;
    baseline: LabStoreSnapshot;
    promise: Promise<void>;
  }

  let activeRun: ActiveRun | null = null;
  let initialized = false;
  let readyPromise!: Promise<void>;
  let reviewQueue = Promise.resolve();

  const play = async (
    token: symbol,
    signal: AbortSignal,
    skipPlayback: boolean,
  ): Promise<void> => {
    if (skipPlayback) return;
    for (const frame of playbackFrames) {
      await waitForPlayback(scheduler, frame, signal);
      if (activeRun?.token !== token || signal.aborted) {
        throw new PlaybackCanceledError();
      }
      publish({
        ...snapshot,
        playback: Object.freeze({
          status: "playing",
          macro: frame.macro,
          engineStage: frame.engineStage,
        }),
      });
    }
  };

  const startDreamNow = (
    startOptions: { skipPlayback?: boolean } = {},
  ): Promise<void> => {
    if (snapshot.readOnly) {
      fail(
        "read_only",
        "Stored demo state is corrupt; reset the demo before running Dreaming.",
      );
      return Promise.resolve();
    }
    if (activeRun !== null) return activeRun.promise;

    const baseline = snapshot;
    const controller = new AbortController();
    const token = Symbol("dream-run");
    publish({
      ...snapshot,
      phase: "dreaming",
      playback: Object.freeze({
        status: "playing",
        macro: "recall",
        engineStage: "freeze",
      }),
      error: null,
      warning: null,
      failurePreview: null,
      lastUndoResolution: null,
    });

    const execute = async (): Promise<void> => {
      try {
        const [result] = await Promise.all([
          runDream(snapshot.fixture, adapter, { signal: controller.signal }),
          play(token, controller.signal, startOptions.skipPlayback === true),
        ]);
        if (activeRun?.token !== token || controller.signal.aborted) return;
        if (
          result.run.status !== "completed" ||
          result.error !== undefined ||
          result.dreamOutputSignature === undefined
        ) {
          throw new Error(result.error?.message ?? "Dream run did not complete.");
        }
        const projection = await createLabProjection(snapshot.fixture, result);
        if (activeRun?.token !== token || controller.signal.aborted) return;
        const selectedScenarioId = result.scenarios[0]?.id ?? null;
        const next: LabStoreSnapshot = {
          ...snapshot,
          projection,
          result,
          wakeReport: result.wakeReport,
          phase: "wake",
          playback: Object.freeze({
            status: "completed",
            macro: "wake",
            engineStage: "review_ready",
          }),
          selectedScenarioId,
          error: null,
          warning: null,
          failurePreview: null,
          lastUndoResolution: null,
        };
        writeSnapshot(next);
        publish(next);
      } catch (error) {
        if (activeRun?.token !== token) return;
        if (controller.signal.aborted || error instanceof PlaybackCanceledError) {
          publish({
            ...baseline,
            playback: Object.freeze({
              status: "canceled",
              macro: "idle",
              engineStage: null,
            }),
          });
          return;
        }
        fail("dream_failed", problemMessage(error));
      } finally {
        if (activeRun?.token === token) activeRun = null;
      }
    };

    const promise = execute();
    activeRun = { token, controller, baseline, promise };
    return promise;
  };

  const enqueueReview = (operation: () => Promise<void>): Promise<void> => {
    reviewQueue = reviewQueue.then(async () => {
      if (!initialized) await readyPromise;
      if (snapshot.readOnly) {
        throw new StoreCommandError(
          "read_only",
          "Reset the corrupt local demo state before committing reviews.",
        );
      }
      await operation();
    }).catch((error: unknown) => {
      const code = error instanceof StoreCommandError ? error.code : "review_failed";
      fail(code, problemMessage(error));
    });
    return reviewQueue;
  };

  const commands: LabCommands = {
    initialize() {
      return readyPromise;
    },
    async resetDemo() {
      if (!initialized) await readyPromise;
      const current = activeRun;
      activeRun = null;
      current?.controller.abort();
      try {
        storage?.removeItem(storageKey);
      } catch (error) {
        fail("storage_reset_failed", problemMessage(error));
        return;
      }
      publish(initialSnapshot());
    },
    setGuidedStep(value) {
      const nextStep = toGuidedStep(value);
      if (nextStep === snapshot.guidedStep) return;
      const next = { ...snapshot, guidedStep: nextStep };
      try {
        publishPersistent(next);
      } catch (error) {
        fail("storage_write_failed", problemMessage(error));
      }
    },
    setRoute(route) {
      if (route === snapshot.route) return;
      publish({ ...snapshot, route });
    },
    switchPerspective(nextPerspective) {
      const perspective =
        nextPerspective ??
        (snapshot.perspective === "product" ? "engineer" : "product");
      if (perspective === snapshot.perspective) return;
      const next = { ...snapshot, perspective };
      try {
        publishPersistent(next);
      } catch (error) {
        fail("storage_write_failed", problemMessage(error));
      }
    },
    startDream(startOptions) {
      if (!initialized) {
        return readyPromise.then(() => startDreamNow(startOptions));
      }
      return startDreamNow(startOptions);
    },
    cancelDream() {
      const current = activeRun;
      if (current === null) return;
      activeRun = null;
      current.controller.abort();
      publish({
        ...current.baseline,
        playback: Object.freeze({
          status: "canceled",
          macro: "idle",
          engineStage: null,
        }),
      });
    },
    selectScenario(scenarioId) {
      const scenario = snapshot.result?.scenarios.find(
        (candidate) => candidate.id === scenarioId,
      );
      if (scenario === undefined) {
        fail(
          "scenario_not_found",
          "The selected scenario is not part of this dream snapshot.",
        );
        return;
      }
      const next = { ...snapshot, selectedScenarioId: scenario.id };
      try {
        publishPersistent(next);
      } catch (error) {
        fail("storage_write_failed", problemMessage(error));
      }
    },
    acceptPlan(proposalId) {
      return enqueueReview(async () => {
        const projection = snapshot.projection;
        const proposal = projection?.proposals.find(
          (candidate) => candidate.id === proposalId,
        );
        if (projection === null || proposal === undefined) {
          throw new StoreCommandError(
            "proposal_not_found",
            "The proposal is not part of this dream snapshot.",
          );
        }
        const nextProjection = await acceptProposal(projection, proposal);
        const next: LabStoreSnapshot = {
          ...snapshot,
          projection: nextProjection,
          phase: "accepted",
          error: null,
          warning: null,
          failurePreview: null,
          lastUndoResolution: null,
        };
        writeSnapshot(next);
        publish(next);
      });
    },
    confirmMemory(memoryProposalId) {
      return enqueueReview(async () => {
        const projection = snapshot.projection;
        const proposal = projection?.memoryProposals.find(
          (candidate) => candidate.id === memoryProposalId,
        );
        if (projection === null || proposal === undefined) {
          throw new StoreCommandError(
            "memory_proposal_not_found",
            "The memory proposal is not part of this dream snapshot.",
          );
        }
        const nextProjection = await confirmMemory(projection, proposal);
        const next: LabStoreSnapshot = {
          ...snapshot,
          projection: nextProjection,
          phase: "accepted",
          error: null,
          warning: null,
          failurePreview: null,
          lastUndoResolution: null,
        };
        writeSnapshot(next);
        publish(next);
      });
    },
    undoPlan(reviewId) {
      return enqueueReview(async () => {
        const projection = snapshot.projection;
        const review = projection?.reviewActions.find(
          (candidate) => candidate.id === reviewId,
        );
        if (
          projection === null ||
          review === undefined ||
          review.targetKind !== "plan"
        ) {
          throw new StoreCommandError(
            "review_not_found",
            "The plan review is not part of this audit ledger.",
          );
        }
        const undone = await undoPlanReview(projection, review.id);
        if (isPlanUndoResolution(undone)) {
          publish({
            ...snapshot,
            lastUndoResolution: undone,
            warning: {
              code: "undo_resolution_required",
              message: "This plan has a successor; choose cascade, branch, or cancel.",
              recoverable: true,
            },
            error: null,
            failurePreview: null,
          });
          return;
        }
        const next: LabStoreSnapshot = {
          ...snapshot,
          projection: undone,
          phase: "undone",
          error: null,
          warning: null,
          failurePreview: null,
          lastUndoResolution: null,
        };
        writeSnapshot(next);
        publish(next);
      });
    },
    undoMemory(reviewId) {
      return enqueueReview(async () => {
        const projection = snapshot.projection;
        const review = projection?.reviewActions.find(
          (candidate) => candidate.id === reviewId,
        );
        if (
          projection === null ||
          review === undefined ||
          review.targetKind !== "memory"
        ) {
          throw new StoreCommandError(
            "review_not_found",
            "The memory review is not part of this audit ledger.",
          );
        }
        const undone = await undoMemoryReview(projection, review.id);
        const next: LabStoreSnapshot = {
          ...snapshot,
          projection: undone,
          phase: "undone",
          error: null,
          warning: null,
          failurePreview: null,
          lastUndoResolution: null,
        };
        writeSnapshot(next);
        publish(next);
      });
    },
    previewFailure(code = "adapter_timeout") {
      publish({
        ...snapshot,
        phase: "failed",
        error: null,
        failurePreview: {
          code,
          message: failurePreviews[code],
          recoverable: true,
          blocksCommit: true,
        },
        lastUndoResolution: null,
      });
    },
    resetFailure() {
      publish({
        ...snapshot,
        phase: projectionPhase(snapshot.projection),
        warning: snapshot.readOnly ? snapshot.warning : null,
        error: null,
        failurePreview: null,
        lastUndoResolution: null,
      });
    },
  };

  const initializeStoredState = async (): Promise<void> => {
    if (storage === undefined) return;
    try {
      const raw = storage.getItem(storageKey);
      if (raw === null) return;
      const persisted = parsePersistedState(raw, demoSessionId);
      let result: DreamRunResult | null = null;
      let projection: ReviewProjection | null = null;
      if (
        persisted.selectedScenarioId !== null ||
        persisted.reviewActions.length > 0
      ) {
        const restored = await replayPersistedReviews(
          snapshot.fixture,
          adapter,
          persisted.reviewActions,
        );
        result = restored.result;
        projection = restored.projection;
        if (
          persisted.selectedScenarioId !== null &&
          !result.scenarios.some(
            (scenario) => scenario.id === persisted.selectedScenarioId,
          )
        ) {
          throw new TypeError("Persisted selected scenario is not reproducible.");
        }
      }
      publish({
        ...snapshot,
        result,
        projection,
        wakeReport: result?.wakeReport ?? null,
        phase: projectionPhase(projection),
        playback:
          result === null
            ? snapshot.playback
            : Object.freeze({
                status: "completed",
                macro: "wake",
                engineStage: "review_ready",
              }),
        selectedScenarioId: persisted.selectedScenarioId,
        perspective: persisted.perspective,
        guidedStep: persisted.guidedStep,
        readOnly: false,
        warning: null,
        error: null,
        failurePreview: null,
        lastUndoResolution: null,
      });
    } catch (error) {
      publish({
        ...initialSnapshot(),
        readOnly: true,
        warning: {
          code: "storage_corrupt",
          message: `${failurePreviews.corrupted_storage} ${problemMessage(error)}`,
          recoverable: true,
        },
      });
    }
  };

  readyPromise = initializeStoredState().finally(() => {
    initialized = true;
  });

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    commands,
    ready: readyPromise,
  };
}
