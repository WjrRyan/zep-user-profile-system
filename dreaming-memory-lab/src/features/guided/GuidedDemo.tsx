import type { ReactNode } from "react";

import type {
  LabCommands,
  LabPerspective,
  LabStoreSnapshot,
} from "../../state/labStore";
import { AwakeContext } from "./AwakeContext";
import { GuidedStart } from "./GuidedStart";

interface GuidedDemoProps {
  snapshot: LabStoreSnapshot;
  commands: LabCommands;
  perspective: LabPerspective;
  dreamRun?: ReactNode;
  wakeReport?: ReactNode;
  review?: ReactNode;
}

const stepMeta = [
  { title: "结果钩子", next: "清醒上下文", minutes: "0:00–0:30" },
  { title: "Awake Context", next: "Dream Run", minutes: "0:30–1:05" },
  { title: "Dream Run", next: "醒来报告", minutes: "1:05–1:45" },
  { title: "Wake & Compare", next: "审核与版本", minutes: "1:45–3:30" },
  { title: "Review & Versions", next: "完成", minutes: "3:30–5:15" },
] as const;

function FutureStep({
  step,
  onNext,
}: {
  step: 3 | 4 | 5;
  onNext: () => void;
}) {
  if (step === 3) {
    return (
      <section className="guided-future" aria-labelledby="dream-run-title">
        <span>PRODUCT VIEW · 4 MACRO STAGES</span>
        <h1 id="dream-run-title">Dream Run</h1>
        <p>Recall → Reconcile → Imagine → Wake</p>
        <p>内核已即时计算；此处播放阶段轨迹，不把动画时长冒充计算耗时。</p>
        <button type="button" onClick={onNext}>
          跳过回放并查看醒来报告
        </button>
      </section>
    );
  }
  if (step === 4) {
    return (
      <section className="guided-future" aria-labelledby="wake-title">
        <span>WAKE REPORT</span>
        <h1 id="wake-title">3 个风险，2 个可行方案</h1>
        <p>详细比较与证据抽屉将在同一故事上下文中展开。</p>
        <button type="button" onClick={onNext}>
          进入审核与版本
        </button>
      </section>
    );
  }
  return (
    <section className="guided-future" aria-labelledby="review-title">
      <span>REVIEW & VERSIONS</span>
      <h1 id="review-title">草案、记忆与撤销彼此独立</h1>
      <p>接受只生成 V4 Draft，绝不触发预订或外部写入。</p>
    </section>
  );
}
export function GuidedDemo({
  snapshot,
  commands,
  perspective,
  dreamRun,
  wakeReport,
  review,
}: GuidedDemoProps) {
  const step = snapshot.guidedStep;
  const meta = stepMeta[step - 1];
  const advance = () => commands.setGuidedStep(Math.min(5, step + 1));
  const startDream = () => {
    commands.setGuidedStep(3);
    void commands.startDream();
  };

  let content: ReactNode;
  if (step === 1) {
    content = <GuidedStart onStart={() => commands.setGuidedStep(2)} />;
  } else if (step === 2) {
    content = (
      <AwakeContext
        fixture={snapshot.fixture}
        perspective={perspective}
        onStartDream={startDream}
      />
    );
  } else if (step === 3 && dreamRun !== undefined) {
    content = dreamRun;
  } else if (step === 4 && wakeReport !== undefined) {
    content = wakeReport;
  } else if (step === 5 && review !== undefined) {
    content = review;
  } else {
    content = <FutureStep step={step as 3 | 4 | 5} onNext={advance} />;
  }

  return (
    <div className="guided-demo" data-step={step}>
      <header className="guided-progress" aria-label="五步演示进度">
        <div>
          <span>GUIDED DEMO</span>
          <strong>{step} / 5</strong>
          <span>{meta.title}</span>
        </div>
        <div
          className="guided-progress__track"
          role="progressbar"
          aria-label="演示进度"
          aria-valuemin={1}
          aria-valuemax={5}
          aria-valuenow={step}
        >
          <span style={{ width: `${step * 20}%` }} />
        </div>
        <div>
          <span>{meta.minutes}</span>
          <span>约 5 分钟</span>
          <span>下一步 · {meta.next}</span>
        </div>
      </header>
      {content}
    </div>
  );
}
