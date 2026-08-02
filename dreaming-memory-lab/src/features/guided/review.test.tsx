import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSyncExternalStore } from "react";

import { DeterministicAdapter } from "../../adapters/DeterministicAdapter";
import { FailurePanel } from "../../components/FailurePanel";
import { tokyoFixture } from "../../data/tokyoFixture";
import type { ReviewProjection } from "../../domain/review";
import { createLabProjection } from "../../domain/review";
import { runDream, type DreamRunResult } from "../../domain/runDream";
import {
  createLabStore,
  type LabCommands,
  type LabStore,
  type LabStoreSnapshot,
  type StorageLike,
} from "../../state/labStore";
import { ReviewVersions } from "./ReviewVersions";

let run: DreamRunResult;
let initialProjection: ReviewProjection;

beforeAll(async () => {
  run = await runDream(tokyoFixture, new DeterministicAdapter());
  initialProjection = await createLabProjection(tokyoFixture, run);
});

function snapshotOf(
  projection: ReviewProjection,
  phase: LabStoreSnapshot["phase"],
): LabStoreSnapshot {
  const comfort = run.scenarios.find((scenario) =>
    scenario.id.endsWith("comfort_first"),
  );
  if (comfort === undefined) throw new TypeError("missing comfort scenario");

  return {
    demoSessionId: "review-ui-test",
    fixture: structuredClone(tokyoFixture),
    projection,
    result: run,
    wakeReport: run.wakeReport,
    phase,
    playback: {
      status: "completed",
      macro: "wake",
      engineStage: "review_ready",
    },
    selectedScenarioId: comfort.id,
    route: "guided",
    perspective: "product",
    guidedStep: 5,
    readOnly: false,
    warning: null,
    error: null,
    failurePreview: null,
    lastUndoResolution: null,
    externalOperations: 0,
  };
}

function stubCommands(
  overrides: Partial<LabCommands> = {},
): LabCommands {
  return {
    async initialize() {},
    async resetDemo() {},
    setGuidedStep() {},
    setRoute() {},
    switchPerspective() {},
    async startDream() {},
    cancelDream() {},
    selectScenario() {},
    async acceptPlan() {},
    async confirmMemory() {},
    async undoPlan() {},
    async undoMemory() {},
    previewFailure() {},
    resetFailure() {},
    ...overrides,
  };
}

class TestMemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

async function createReviewStore(): Promise<LabStore> {
  const store = createLabStore({ storage: new TestMemoryStorage() });
  await store.ready;
  await store.commands.startDream({ skipPlayback: true });
  store.commands.selectScenario("scenario_comfort_first");
  return store;
}

function StoreReviewHarness({
  store,
  onReplay,
}: {
  store: LabStore;
  onReplay?: () => void;
}) {
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  return (
    <ReviewVersions
      snapshot={snapshot}
      commands={store.commands}
      onReplay={onReplay}
    />
  );
}

describe("Review & Versions", () => {
  it("creates only V4 Draft, reviews memory separately, and independently undoes both ledgers", async () => {
    const store = await createReviewStore();
    const onReplay = vi.fn();
    const baselineProjection = store.getSnapshot().projection;
    if (baselineProjection === null) throw new TypeError("missing projection");
    const baselinePlanSignature = baselineProjection.planContentSignature;
    const baselineAuditSignature = baselineProjection.auditSignature;

    render(<StoreReviewHarness store={store} onReplay={onReplay} />);

    expect(screen.getByRole("heading", { name: "审核与版本" })).toBeVisible();
    expect(screen.getByText("CAS 提交门禁")).toBeVisible();
    expect(screen.getByText("0 次外部操作")).toBeVisible();
    expect(screen.getAllByText("未预订").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "接受为 V4 草案" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "V4 Draft" })).toBeVisible();
    });
    expect(screen.getByText("COMMITTED · 防重复")).toBeVisible();
    expect(screen.getByText("已验证草案 · 未预订")).toBeVisible();
    expect(screen.getByTestId("plan-signature")).not.toHaveTextContent(
      baselinePlanSignature,
    );
    expect(screen.getByText("needs_confirmation")).toBeVisible();
    expect(screen.getByRole("button", { name: "撤销 Plan V4 Draft" })).toBeEnabled();

    fireEvent.click(
      screen.getByRole("button", { name: "单独确认 Candidate Memory" }),
    );

    await waitFor(() => {
      expect(screen.getByText("confirmed")).toBeVisible();
    });
    expect(screen.getByRole("heading", { name: "V4 Draft" })).toBeVisible();
    expect(
      screen.getByText("仅 personalization / narration", { exact: false }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "撤销 Plan V4 Draft" }));

    await waitFor(() => {
      expect(screen.getByText("Reversal · 已恢复 V3")).toBeVisible();
    });
    expect(screen.getByTestId("plan-signature")).toHaveTextContent(
      baselinePlanSignature,
    );
    expect(screen.getByText("confirmed")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "撤销已确认记忆" }));

    await waitFor(() => {
      expect(screen.getByText("记忆已独立撤销")).toBeVisible();
    });
    expect(screen.getAllByText("undone").length).toBeGreaterThan(0);
    expect(screen.getByTestId("audit-signature")).not.toHaveTextContent(
      baselineAuditSignature,
    );
    expect(
      screen.getByText(
        "V4 草案已被安全验证；未发生预订或外部写入。Undo 恢复了 V3 的 Plan Content，Audit 仍完整保留。",
      ),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "重放并验证签名" }));
    expect(onReplay).toHaveBeenCalledTimes(1);
  });

  it("keeps unsupported signed plan decisions visibly disabled", () => {
    const previewFailure = vi.fn();
    const commands = stubCommands({ previewFailure });

    render(
      <ReviewVersions
        snapshot={snapshotOf(initialProjection, "wake")}
        commands={commands}
      />,
    );

    for (const name of ["编辑计划", "拒绝方案", "稍后处理"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(
      screen.getByText("协议扩展 · 本安全 Demo 未启用", { exact: false }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "重放并验证签名" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Adapter 超时" }));
    expect(previewFailure).toHaveBeenCalledWith("adapter_timeout");
  });

  it("blocks both plan and memory commits through the real Store while a failure preview is active", async () => {
    const store = await createReviewStore();
    const trustedProjection = store.getSnapshot().projection;
    store.commands.previewFailure("adapter_timeout");

    render(<StoreReviewHarness store={store} />);

    const acceptButton = screen.getByRole("button", { name: "接受为 V4 草案" });
    const confirmButton = screen.getByRole("button", {
      name: "单独确认 Candidate Memory",
    });
    expect(acceptButton).toBeDisabled();
    expect(confirmButton).toBeDisabled();
    fireEvent.click(acceptButton);
    fireEvent.click(confirmButton);
    expect(screen.getByRole("alert")).toHaveTextContent("本地 Sidecar 超时");
    expect(store.getSnapshot().projection).toBe(trustedProjection);
    expect(store.getSnapshot().projection?.reviewActions).toHaveLength(0);
  });

  it("clears a corrupted-storage preview without claiming a real reset", () => {
    const resetDemo = vi.fn(async () => {});
    const resetFailure = vi.fn();
    const snapshot: LabStoreSnapshot = {
      ...snapshotOf(initialProjection, "failed"),
      failurePreview: {
        code: "corrupted_storage",
        message: "preview only",
        recoverable: true,
        blocksCommit: true,
      },
    };

    render(
      <ReviewVersions
        snapshot={snapshot}
        commands={stubCommands({ resetDemo, resetFailure })}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "清除预览并保留可信投影",
      }),
    );
    expect(resetFailure).toHaveBeenCalledTimes(1);
    expect(resetDemo).not.toHaveBeenCalled();
  });

  it("shows an earlier reversal as history after an alternate V4 becomes the active head", async () => {
    const store = await createReviewStore();
    await store.commands.acceptPlan("proposal_comfort_first");
    await store.commands.confirmMemory(
      "memory_proposal_family_trip_relaxed_pacing",
    );
    const accepted = store.getSnapshot().projection?.reviewActions ?? [];
    const planReview = accepted.find(
      (review) =>
        review.targetKind === "plan" && review.action === "accept_plan",
    );
    const memoryReview = accepted.find(
      (review) =>
        review.targetKind === "memory" && review.action === "confirm_memory",
    );
    if (planReview === undefined || memoryReview === undefined) {
      throw new TypeError("missing review actions");
    }
    await store.commands.undoPlan(planReview.id);
    await store.commands.undoMemory(memoryReview.id);
    store.commands.selectScenario("scenario_minimal_change");
    await store.commands.acceptPlan("proposal_minimal_change");

    const { container } = render(<StoreReviewHarness store={store} />);

    expect(container.querySelector('[data-active="true"] h3')).toHaveTextContent(
      "V4 Draft",
    );
    expect(screen.getByText("Reversal · 当时恢复 V3")).toBeVisible();
    expect(screen.queryByText("Reversal · 已恢复 V3")).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        "V4 草案已被安全验证；未发生预订或外部写入。Undo 恢复了 V3 的 Plan Content，Audit 仍完整保留。",
      ),
    ).not.toBeInTheDocument();
  });
});

describe("safe failure recovery", () => {
  it.each([
    ["adapter_timeout", "本地 Sidecar 超时", "清除预览并保留最近可信投影"],
    ["stale_snapshot", "冻结快照后出现了新事件", "基于最新事件重新 Dream"],
    ["expired_inventory", "必要库存已过期", "刷新库存后重新推演"],
    ["no_feasible_branch", "没有满足全部硬约束的分支", "不会推荐或提交不安全方案"],
    ["invalid_evidence", "证据锚点校验失败", "检查来源链"],
    ["corrupted_storage", "本地演示状态损坏", "真实损坏状态需要重置 Demo"],
  ] as const)("explains %s with its cause and safe recovery", (code, cause, recovery) => {
    render(<FailurePanel problem={{ code, message: cause, recoverable: true }} />);

    expect(screen.getByRole("alert")).toHaveTextContent(cause);
    expect(screen.getByRole("alert")).toHaveTextContent(recovery);
    expect(screen.getByText("提交已阻断")).toBeVisible();
  });
});
