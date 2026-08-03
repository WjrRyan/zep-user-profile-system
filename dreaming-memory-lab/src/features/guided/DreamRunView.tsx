import { useEffect, useRef, useState } from "react";

import { EngineerDrawer } from "../../components/EngineerDrawer";
import type { ReviewProjection } from "../../domain/review";
import type { DreamRunResult } from "../../domain/runDream";
import type { DreamStage } from "../../domain/types";
import type { LabCommands, LabStoreSnapshot, PlaybackMacro } from "../../state/labStore";

export interface DreamRunViewProps {
  run: DreamRunResult | null;
  projection: ReviewProjection | null;
  snapshot: LabStoreSnapshot;
  commands: LabCommands;
}

const macroStages: ReadonlyArray<{
  id: Exclude<PlaybackMacro, "idle">;
  label: string;
  engineStages: readonly DreamStage[];
}> = [
  { id: "recall", label: "回忆 Recall", engineStages: ["freeze", "replay"] },
  {
    id: "reconcile",
    label: "校对 Reconcile",
    engineStages: ["extract", "consolidate", "resolve"],
  },
  {
    id: "imagine",
    label: "推演 Imagine",
    engineStages: ["incubate", "simulate", "critique", "rank"],
  },
  { id: "wake", label: "醒来 Wake", engineStages: ["wake", "review_ready"] },
];

function macroStatus(
  macro: (typeof macroStages)[number],
  run: DreamRunResult | null,
  snapshot: LabStoreSnapshot,
): "waiting" | "active" | "completed" | "failed" {
  if (run?.error !== undefined && macro.engineStages.includes(run.error.stage)) {
    return "failed";
  }
  if (snapshot.playback.status === "playing" && snapshot.playback.macro === macro.id) {
    return "active";
  }
  if (
    run !== null &&
    macro.engineStages.every(
      (stage) => run.stages.find((item) => item.stage === stage)?.status === "completed",
    )
  ) {
    return "completed";
  }
  return "waiting";
}

const statusCopy = {
  waiting: "等待",
  active: "回放中",
  completed: "已完成",
  failed: "失败",
} as const;

const engineStageCopy: Readonly<Record<DreamStage, string>> = {
  freeze: "冻结快照",
  replay: "重放事件",
  extract: "提取候选事实",
  consolidate: "合并与去重 Claim",
  resolve: "校对约束冲突",
  incubate: "生成候选假设",
  simulate: "模拟可行分支",
  critique: "批判性校验分支",
  rank: "确定性排序分支",
  wake: "生成醒来报告",
  review_ready: "准备人工审核",
};

export function DreamRunView({
  run,
  projection,
  snapshot,
  commands,
}: DreamRunViewProps) {
  const [engineerOpen, setEngineerOpen] = useState(false);
  const engineerTriggerRef = useRef<HTMLButtonElement>(null);
  const activeEngineStage = snapshot.playback.engineStage ?? "freeze";

  useEffect(() => {
    if (snapshot.perspective === "engineer") setEngineerOpen(true);
  }, [snapshot.perspective]);

  const continueToWake = async () => {
    if (run === null) await commands.startDream({ skipPlayback: true });
    commands.setGuidedStep(4);
  };

  return (
    <section className="dream-run-view" aria-labelledby="dream-run-view-title">
      <header className="dream-run-view__header">
        <div>
          <span>DREAM RUN · PRODUCT VIEW</span>
          <h1 id="dream-run-view-title">同一场梦，先看四个阶段</h1>
          <p>
            内核即时计算并签名；这里播放可跳过的阶段轨迹，不把动画时长冒充计算耗时。
          </p>
        </div>
        <button
          ref={engineerTriggerRef}
          type="button"
          onClick={() => setEngineerOpen(true)}
        >
          打开工程轨迹
        </button>
      </header>

      <ol className="macro-stage-track" aria-label="Dream Run 四个产品阶段">
        {macroStages.map((macro, index) => {
          const status = macroStatus(macro, run, snapshot);
          return (
            <li key={macro.id} data-status={status}>
              <span className="macro-stage-track__number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <strong>{macro.label}</strong>
                <span>{statusCopy[status]}</span>
              </div>
              <span>{macro.engineStages.length} 个内核阶段</span>
            </li>
          );
        })}
      </ol>

      <div className="dream-run-view__result" aria-live="polite">
        {run === null ? (
          <div>
            <strong>正在{engineStageCopy[activeEngineStage]}</strong>
            <span>{activeEngineStage}</span>
          </div>
        ) : (
          <>
            <div>
              <span>对象路径</span>
              <strong>
                {run.counts.episodes} → {run.counts.claims} → {run.counts.conflicts} →{" "}
                {run.counts.hypotheses} → {run.counts.scenarios} → {run.counts.proposals}
              </strong>
              <small>Episode → Claim → Conflict → Hypothesis → Scenario → Proposal</small>
            </div>
            <div>
              <span>外部操作</span>
              <strong>{snapshot.externalOperations}</strong>
              <small>没有预订、库存占用或外部写入</small>
            </div>
            <div>
              <span>输出签名</span>
              <strong>{run.dreamOutputSignature?.slice(0, 12) ?? "not-issued"}</strong>
              <small>完整值见 Engineering Trace</small>
            </div>
          </>
        )}
      </div>

      <footer className="dream-run-view__footer">
        <span>
          {snapshot.playback.status === "playing"
            ? `回放：${snapshot.playback.engineStage ?? snapshot.playback.macro}`
            : "内核结果已就绪"}
        </span>
        <button type="button" onClick={() => void continueToWake()}>
          跳过回放并查看醒来报告
        </button>
      </footer>

      <EngineerDrawer
        open={engineerOpen}
        onClose={() => setEngineerOpen(false)}
        run={run}
        projection={projection}
        returnFocusRef={engineerTriggerRef}
      />
    </section>
  );
}
