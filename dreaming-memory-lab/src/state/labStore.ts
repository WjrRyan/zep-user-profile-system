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
  MemoryProposalId,
  ProposalId,
  ReviewAction,
  ReviewActionId,
  ScenarioId,
  WakeReportModel,
} from "../domain/types";

export const DEFAULT_DEMO_SESSION_ID = "demo_session_tokyo_family_v1";
export const LAB_STORE_STORAGE_VERSION = 2 as const;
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

interface PersistedLabStateV2 {
  version: typeof LAB_STORE_STORAGE_VERSION;
  demoSessionId: string;
  guidedStep: 1 | 2 | 3 | 4 | 5;
  selectedScenarioId: ScenarioId | null;
  perspective: LabPerspective;
  reviewActions: PersistedReviewDescriptor[];
}

type PersistedReviewDescriptor =
  | { action: "accept_plan"; proposalId: ProposalId }
  | { action: "confirm_memory"; memoryProposalId: MemoryProposalId }
  | { action: "undo_plan"; reversalOf: ReviewActionId }
  | { action: "undo_memory"; reversalOf: ReviewActionId };

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (value === null || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && "value" in descriptor) {
      deepFreeze(descriptor.value, seen);
    }
  }
  return Object.freeze(value);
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

const BROWSER_PLAYBACK_FRAME_MS = 110;

function isInteractiveBrowser(): boolean {
  return (
    typeof window !== "undefined" &&
    !window.navigator.userAgent.toLowerCase().includes("jsdom")
  );
}

const browserPlaybackScheduler: PlaybackScheduler = {
  wait(_frame, signal) {
    return new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const finish = () => {
        window.clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = window.setTimeout(finish, BROWSER_PLAYBACK_FRAME_MS);
      signal.addEventListener("abort", finish, { once: true });
    });
  },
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

function parseReviewDescriptor(value: unknown): PersistedReviewDescriptor {
  if (!isRecord(value) || typeof value.action !== "string") {
    throw new TypeError("Persisted review descriptor is malformed.");
  }
  if (
    value.action === "accept_plan" &&
    hasExactKeys(value, ["action", "proposalId"]) &&
    typeof value.proposalId === "string" &&
    value.proposalId.startsWith("proposal_")
  ) {
    return {
      action: "accept_plan",
      proposalId: value.proposalId as ProposalId,
    };
  }
  if (
    value.action === "confirm_memory" &&
    hasExactKeys(value, ["action", "memoryProposalId"]) &&
    typeof value.memoryProposalId === "string" &&
    value.memoryProposalId.startsWith("memory_proposal_")
  ) {
    return {
      action: "confirm_memory",
      memoryProposalId: value.memoryProposalId as MemoryProposalId,
    };
  }
  if (
    (value.action === "undo_plan" || value.action === "undo_memory") &&
    hasExactKeys(value, ["action", "reversalOf"]) &&
    typeof value.reversalOf === "string" &&
    value.reversalOf.startsWith("review_")
  ) {
    return {
      action: value.action,
      reversalOf: value.reversalOf as ReviewActionId,
    };
  }
  throw new TypeError("Persisted review descriptor is outside the allow-list.");
}

function persistReviewAction(action: ReviewAction): PersistedReviewDescriptor {
  if (action.targetKind === "plan" && action.action === "accept_plan") {
    return { action: "accept_plan", proposalId: action.proposalId };
  }
  if (action.targetKind === "memory" && action.action === "confirm_memory") {
    return {
      action: "confirm_memory",
      memoryProposalId: action.memoryProposalId,
    };
  }
  if (action.targetKind === "plan" && action.action === "undo") {
    return { action: "undo_plan", reversalOf: action.reversalOf };
  }
  if (action.targetKind === "memory" && action.action === "undo") {
    return { action: "undo_memory", reversalOf: action.reversalOf };
  }
  throw new TypeError("Review action is outside the persistence allow-list.");
}

function parsePersistedState(
  raw: string,
  demoSessionId: string,
): PersistedLabStateV2 {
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
    throw new TypeError("Persisted demo state does not match schema version 2.");
  }
  const step = toGuidedStep(parsed.guidedStep);
  const reviewActions = parsed.reviewActions.map(parseReviewDescriptor);
  if (step >= 4 && parsed.selectedScenarioId === null) {
    throw new TypeError(
      "Persisted review steps require a selected scenario and signed wake replay.",
    );
  }
  const seenDescriptors = new Set<string>();
  for (const action of reviewActions) {
    const descriptor = canonicalize(action);
    if (seenDescriptors.has(descriptor)) {
      throw new TypeError("Persisted review descriptor is duplicated.");
    }
    seenDescriptors.add(descriptor);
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
    reviewActions,
  };
}

function persistedState(snapshot: LabStoreSnapshot): PersistedLabStateV2 {
  return {
    version: LAB_STORE_STORAGE_VERSION,
    demoSessionId: snapshot.demoSessionId,
    guidedStep: snapshot.guidedStep,
    selectedScenarioId: snapshot.selectedScenarioId,
    perspective: snapshot.perspective,
    reviewActions: (snapshot.projection?.reviewActions ?? []).map(
      persistReviewAction,
    ),
  };
}

function projectionPhase(projection: ReviewProjection | null): LabPhase {
  if (projection === null) return "awake";
  const latest = projection.reviewActions.at(-1);
  if (latest === undefined) return "wake";
  return latest.action === "undo" ? "undone" : "accepted";
}

function defaultBrowserStorage(): StorageLike | undefined {
  if (!isInteractiveBrowser()) return undefined;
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
  actions: PersistedReviewDescriptor[],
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
    if (persistedAction.action === "accept_plan") {
      const proposal = projection.proposals.find(
        (candidate) => candidate.id === persistedAction.proposalId,
      );
      if (proposal === undefined) {
        throw new TypeError("Persisted plan proposal is missing from the baseline.");
      }
      next = await acceptProposal(projection, proposal);
    } else if (persistedAction.action === "undo_plan") {
      const undone = await undoPlanReview(projection, persistedAction.reversalOf);
      if (isPlanUndoResolution(undone)) {
        throw new TypeError("Persisted plan undo requires unresolved branch handling.");
      }
      next = undone;
    } else if (persistedAction.action === "confirm_memory") {
      const proposal = projection.memoryProposals.find(
        (candidate) => candidate.id === persistedAction.memoryProposalId,
      );
      if (proposal === undefined) {
        throw new TypeError("Persisted memory proposal is missing from the baseline.");
      }
      next = await confirmMemory(projection, proposal);
    } else if (persistedAction.action === "undo_memory") {
      next = await undoMemoryReview(projection, persistedAction.reversalOf);
    } else {
      throw new TypeError("Persisted review action is outside the command allow-list.");
    }
    const generatedAction = next.reviewActions.at(-1);
    if (
      next.reviewActions.length !== beforeCount + 1 ||
      generatedAction === undefined ||
      canonicalize(persistReviewAction(generatedAction)) !==
        canonicalize(persistedAction)
    ) {
      throw new TypeError("Persisted review action failed deterministic replay.");
    }
    projection = next;
  }
  if (
    canonicalize(projection.reviewActions.map(persistReviewAction)) !==
    canonicalize(actions)
  ) {
    throw new TypeError("Persisted review ledger failed final replay verification.");
  }
  return { result, projection };
}

export function createLabStore(options: LabStoreOptions = {}): LabStore {
  const listeners = new Set<() => void>();
  const fixtureTemplate = cloneFixture(options.fixture ?? tokyoFixture);
  const adapter = options.adapter ?? new DeterministicAdapter();
  const scheduler =
    options.playbackScheduler ??
    (isInteractiveBrowser()
      ? browserPlaybackScheduler
      : immediatePlaybackScheduler);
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

  let snapshot: LabStoreSnapshot = deepFreeze(initialSnapshot());
  const publish = (next: LabStoreSnapshot): void => {
    if (next === snapshot) return;
    snapshot = deepFreeze(next);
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
    epoch: number;
    kernelController: AbortController;
    playbackController: AbortController;
    baseline: LabStoreSnapshot;
    promise: Promise<void>;
  }

  let activeRun: ActiveRun | null = null;
  let initialized = false;
  let readyPromise!: Promise<void>;
  let reviewQueue: Promise<void> = Promise.resolve();
  let pendingReviewCount = 0;
  let mutationEpoch = 0;
  let pendingUi: {
    guidedStep?: 1 | 2 | 3 | 4 | 5;
    perspective?: LabPerspective;
  } = {};

  const hasCompletedSignedWake = (value: LabStoreSnapshot): boolean =>
    value.result?.run.status === "completed" &&
    value.result.error === undefined &&
    value.result.dreamOutputSignature !== undefined &&
    value.projection !== null;

  const reviewIsBlocked = (): boolean =>
    activeRun !== null ||
    snapshot.readOnly ||
    snapshot.error !== null ||
    snapshot.failurePreview !== null ||
    snapshot.phase === "failed" ||
    !hasCompletedSignedWake(snapshot) ||
    snapshot.result?.newEventsPending === true;

  const scenarioIsReviewable = (scenarioId: string): boolean => {
    if (reviewIsBlocked()) return false;
    const scenario = snapshot.projection?.scenarios.find(
      (candidate) => candidate.id === scenarioId,
    );
    const proposal = snapshot.projection?.proposals.find(
      (candidate) => candidate.scenarioId === scenarioId,
    );
    return (
      scenario !== undefined &&
      proposal !== undefined &&
      scenario.status === "feasible" &&
      scenario.feasible &&
      scenario.zeroHardConflict &&
      scenario.hardViolations.length === 0 &&
      proposal.reviewStatus === "ready" &&
      proposal.timeStatus === "current" &&
      proposal.basePlanVersionId === snapshot.projection?.activePlan.id
    );
  };

  const play = async (
    token: symbol,
    signal: AbortSignal,
    skipPlayback: boolean,
  ): Promise<void> => {
    if (skipPlayback) return;
    try {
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
    } catch (error) {
      if (
        error instanceof PlaybackCanceledError &&
        activeRun?.token === token &&
        !activeRun.kernelController.signal.aborted
      ) {
        return;
      }
      throw error;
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
    if (activeRun !== null) {
      if (startOptions.skipPlayback === true) {
        activeRun.playbackController.abort();
      }
      return activeRun.promise;
    }
    if (
      snapshot.error !== null ||
      snapshot.failurePreview !== null ||
      snapshot.phase === "failed" ||
      (snapshot.projection?.reviewActions.length ?? 0) > 0
    ) {
      return Promise.resolve();
    }

    const baseline = snapshot;
    const runEpoch = mutationEpoch;
    const kernelController = new AbortController();
    const playbackController = new AbortController();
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
          runDream(snapshot.fixture, adapter, { signal: kernelController.signal }),
          play(
            token,
            playbackController.signal,
            startOptions.skipPlayback === true,
          ),
        ]);
        if (
          activeRun?.token !== token ||
          activeRun.epoch !== runEpoch ||
          mutationEpoch !== runEpoch ||
          kernelController.signal.aborted
        ) return;
        if (
          result.run.status !== "completed" ||
          result.error !== undefined ||
          result.dreamOutputSignature === undefined
        ) {
          throw new Error(result.error?.message ?? "Dream run did not complete.");
        }
        const projection = await createLabProjection(snapshot.fixture, result);
        if (
          activeRun?.token !== token ||
          activeRun.epoch !== runEpoch ||
          mutationEpoch !== runEpoch ||
          kernelController.signal.aborted
        ) return;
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
        if (
          activeRun?.token !== token ||
          activeRun.epoch !== runEpoch ||
          mutationEpoch !== runEpoch
        ) return;
        if (kernelController.signal.aborted || error instanceof PlaybackCanceledError) {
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
        kernelController.abort();
        playbackController.abort();
        publish({
          ...snapshot,
          phase: "failed",
          playback: Object.freeze({
            status: "canceled",
            macro: "idle",
            engineStage: null,
          }),
          error: {
            code: "dream_failed",
            message: problemMessage(error),
            recoverable: true,
          },
          failurePreview: null,
          lastUndoResolution: null,
        });
      } finally {
        if (activeRun?.token === token) activeRun = null;
      }
    };

    const promise = execute();
    activeRun = {
      token,
      epoch: runEpoch,
      kernelController,
      playbackController,
      baseline,
      promise,
    };
    return promise;
  };

  const enqueueReview = (
    operation: (operationEpoch: number) => Promise<void>,
  ): Promise<void> => {
    const operationEpoch = mutationEpoch;
    pendingReviewCount += 1;
    const task = reviewQueue
      .then(async () => {
        if (!initialized) await readyPromise;
        if (operationEpoch !== mutationEpoch) return;
        if (reviewIsBlocked()) return;
        await operation(operationEpoch);
      })
      .catch((error: unknown) => {
        if (operationEpoch !== mutationEpoch) return;
        const code =
          error instanceof StoreCommandError ? error.code : "review_failed";
        fail(code, problemMessage(error));
      })
      .finally(() => {
        pendingReviewCount -= 1;
      });
    reviewQueue = task;
    return task;
  };

  const commitReview = (
    next: LabStoreSnapshot,
    operationEpoch: number,
  ): void => {
    if (operationEpoch !== mutationEpoch || reviewIsBlocked()) return;
    writeSnapshot(next);
    publish(next);
  };

  const commands: LabCommands = {
    initialize() {
      return readyPromise;
    },
    async resetDemo() {
      const resetEpoch = ++mutationEpoch;
      const current = activeRun;
      activeRun = null;
      current?.kernelController.abort();
      current?.playbackController.abort();
      if (!initialized) await readyPromise;
      if (resetEpoch !== mutationEpoch) return;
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
      if (!initialized) {
        pendingUi.guidedStep = nextStep;
        return;
      }
      if (nextStep === snapshot.guidedStep) return;
      if (nextStep >= 4 && !hasCompletedSignedWake(snapshot)) {
        return;
      }
      if (
        nextStep === 5 &&
        (snapshot.selectedScenarioId === null ||
          !scenarioIsReviewable(snapshot.selectedScenarioId))
      ) {
        return;
      }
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
      const currentPerspective = pendingUi.perspective ?? snapshot.perspective;
      const perspective =
        nextPerspective ??
        (currentPerspective === "product" ? "engineer" : "product");
      if (!initialized) {
        pendingUi.perspective = perspective;
        return;
      }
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
      if (pendingReviewCount > 0) {
        return reviewQueue.then(() => startDreamNow(startOptions));
      }
      return startDreamNow(startOptions);
    },
    cancelDream() {
      const current = activeRun;
      if (current === null) return;
      mutationEpoch += 1;
      activeRun = null;
      current.kernelController.abort();
      current.playbackController.abort();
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
      if (!scenarioIsReviewable(scenarioId)) return;
      const scenario = snapshot.projection!.scenarios.find(
        (candidate) => candidate.id === scenarioId,
      )!;
      if (scenario.id === snapshot.selectedScenarioId) return;
      const next = { ...snapshot, selectedScenarioId: scenario.id };
      try {
        publishPersistent(next);
      } catch (error) {
        fail("storage_write_failed", problemMessage(error));
      }
    },
    acceptPlan(proposalId) {
      return enqueueReview(async (operationEpoch) => {
        const projection = snapshot.projection;
        if (
          projection?.reviewActions.some(
            (action) =>
              action.targetKind === "plan" &&
              action.action === "accept_plan" &&
              action.proposalId === proposalId,
          ) === true
        ) {
          return;
        }
        const proposal = projection?.proposals.find(
          (candidate) => candidate.id === proposalId,
        );
        if (projection === null || proposal === undefined) {
          throw new StoreCommandError(
            "proposal_not_found",
            "The proposal is not part of this dream snapshot.",
          );
        }
        if (proposal.basePlanVersionId !== projection.activePlan.id) return;
        const scenario = projection.scenarios.find(
          (candidate) => candidate.id === proposal.scenarioId,
        );
        if (
          proposal.reviewStatus !== "ready" ||
          proposal.timeStatus !== "current" ||
          scenario === undefined ||
          scenario.status !== "feasible" ||
          !scenario.feasible ||
          !scenario.zeroHardConflict ||
          scenario.hardViolations.length !== 0
        ) {
          throw new StoreCommandError(
            "proposal_not_ready",
            "The proposal is not current, review-ready, and feasible.",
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
        commitReview(next, operationEpoch);
      });
    },
    confirmMemory(memoryProposalId) {
      return enqueueReview(async (operationEpoch) => {
        const projection = snapshot.projection;
        if (
          projection?.reviewActions.some(
            (action) =>
              action.targetKind === "memory" &&
              action.action === "confirm_memory" &&
              action.memoryProposalId === memoryProposalId,
          ) === true
        ) {
          return;
        }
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
        commitReview(next, operationEpoch);
      });
    },
    undoPlan(reviewId) {
      return enqueueReview(async (operationEpoch) => {
        const projection = snapshot.projection;
        if (
          projection?.reviewActions.some(
            (action) =>
              action.targetKind === "plan" &&
              action.action === "undo" &&
              action.reversalOf === reviewId,
          ) === true
        ) {
          return;
        }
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
          if (operationEpoch !== mutationEpoch || activeRun !== null) return;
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
        commitReview(next, operationEpoch);
      });
    },
    undoMemory(reviewId) {
      return enqueueReview(async (operationEpoch) => {
        const projection = snapshot.projection;
        if (
          projection?.reviewActions.some(
            (action) =>
              action.targetKind === "memory" &&
              action.action === "undo" &&
              action.reversalOf === reviewId,
          ) === true
        ) {
          return;
        }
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
        commitReview(next, operationEpoch);
      });
    },
    previewFailure(code = "adapter_timeout") {
      mutationEpoch += 1;
      const current = activeRun;
      activeRun = null;
      current?.kernelController.abort();
      current?.playbackController.abort();
      const previewBase =
        current === null
          ? snapshot
          : {
              ...current.baseline,
              playback: Object.freeze({
                status: "canceled" as const,
                macro: "idle" as const,
                engineStage: null,
              }),
            };
      publish({
        ...previewBase,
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

  const finishInitialization = (): void => {
    initialized = true;
    const buffered = pendingUi;
    pendingUi = {};
    const guidedStep =
      buffered.guidedStep !== undefined &&
      (buffered.guidedStep < 4 || hasCompletedSignedWake(snapshot))
        ? buffered.guidedStep
        : snapshot.guidedStep;
    const perspective = buffered.perspective ?? snapshot.perspective;
    if (
      guidedStep === snapshot.guidedStep &&
      perspective === snapshot.perspective
    ) {
      return;
    }
    const next = { ...snapshot, guidedStep, perspective };
    try {
      if (!snapshot.readOnly) writeSnapshot(next);
      publish(next);
    } catch (error) {
      fail("storage_write_failed", problemMessage(error));
    }
  };

  if (storage === undefined) {
    // There is no persistence race to arbitrate in SSR/jsdom. Make the local
    // store interactive immediately so synchronous UI commands are observable.
    initialized = true;
    readyPromise = Promise.resolve();
  } else {
    readyPromise = initializeStoredState().then(finishInitialization);
  }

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
