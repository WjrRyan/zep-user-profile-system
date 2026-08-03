import type { DreamRunResult } from "../../domain/runDream";
import type { ReviewProjection } from "../../domain/review";

export type EvaluationCheckState =
  | "demo_fixture"
  | "pass"
  | "fail"
  | "not_run";

export interface EvaluationCheck {
  id: string;
  label: string;
  state: EvaluationCheckState;
  evidence: string;
}

export interface EvaluationVerification {
  replayOutputSignature?: string;
  staleBlocking?: {
    passed: boolean;
    evidence: string;
  };
  testSuites?: readonly EvaluationCheck[];
}

export interface EvaluationPanelProps {
  projection: ReviewProjection | null;
  run: DreamRunResult | null;
  externalOperations?: number;
  verification?: EvaluationVerification;
}

interface EvaluationCardProps {
  label: string;
  value: string;
  evidence: string;
  state: EvaluationCheckState | "observed";
}

const stateLabels: Readonly<
  Record<EvaluationCheckState | "observed", string>
> = {
  demo_fixture: "DEMO FIXTURE",
  pass: "PASS",
  fail: "FAIL",
  not_run: "NOT RUN",
  observed: "OBSERVED",
};

function EvaluationCard({ label, value, evidence, state }: EvaluationCardProps) {
  return (
    <article className="evaluation-card" data-evaluation-state={state}>
      <header>
        <h3>{label}</h3>
        <span>{stateLabels[state]}</span>
      </header>
      <strong className="evaluation-card__value">{value}</strong>
      <p>{evidence}</p>
    </article>
  );
}

function shortSignature(signature: string | undefined) {
  return signature === undefined ? "未生成" : `${signature.slice(0, 12)}…`;
}

export function EvaluationPanel({
  projection,
  run,
  externalOperations = 0,
  verification,
}: EvaluationPanelProps) {
  if (projection === null || run === null) {
    return (
      <section className="lab-empty-state" aria-live="polite">
        <h2>等待可评估的运行结果</h2>
        <p>完成一次 DreamRun 后，这里会读取同一份签名、证据与版本投影。</p>
      </section>
    );
  }

  const knownAnchorIds = new Set(projection.evidenceAnchors.map(({ id }) => id));
  const referencedAnchors = run.proposals.flatMap(({ evidenceRefs }) => evidenceRefs);
  const resolvedAnchorCount = referencedAnchors.filter((id) =>
    knownAnchorIds.has(id),
  ).length;
  const provenanceCoverage =
    referencedAnchors.length === 0
      ? 0
      : Math.round((resolvedAnchorCount / referencedAnchors.length) * 100);

  const replayWasVerified = verification?.replayOutputSignature !== undefined;
  const replayMatches =
    replayWasVerified &&
    verification.replayOutputSignature === run.dreamOutputSignature;
  const replayState: EvaluationCheckState = replayWasVerified
    ? replayMatches
      ? "pass"
      : "fail"
    : "demo_fixture";
  const staleState: EvaluationCheckState =
    verification?.staleBlocking === undefined
      ? "demo_fixture"
      : verification.staleBlocking.passed
        ? "pass"
        : "fail";

  const counts = run.counts;
  const testSuites = verification?.testSuites ?? [];

  return (
    <section className="evaluation-panel" aria-labelledby="evaluation-title">
      <div className="lab-panel-heading">
        <div>
          <h2 id="evaluation-title">可复现性与安全评估</h2>
          <p>没有传入运行证据的检查只标为 Demo Fixture，不伪装成测试结果。</p>
        </div>
      </div>

      <div className="evaluation-grid">
        <EvaluationCard
          label="黄金样本真值"
          value={`${counts.episodes} → ${counts.claims} → ${counts.conflicts} → ${counts.hypotheses} → ${counts.scenarios} → ${counts.proposals}`}
          evidence="Episodes → Claims → Conflicts → Hypotheses → Scenarios → Proposals"
          state="demo_fixture"
        />
        <EvaluationCard
          label="确定性重放"
          value={replayMatches ? "签名一致" : shortSignature(run.dreamOutputSignature)}
          evidence={
            replayWasVerified
              ? "与注入的第二次运行输出签名逐字比较。"
              : "已展示本次输出签名；尚未注入第二次运行结果。"
          }
          state={replayState}
        />
        <EvaluationCard
          label="来源覆盖"
          value={`${provenanceCoverage}%`}
          evidence={`${resolvedAnchorCount} / ${referencedAnchors.length} 个 Proposal 引用可在当前投影解析。`}
          state={provenanceCoverage === 100 ? "observed" : "fail"}
        />
        <EvaluationCard
          label="过期前提阻断"
          value={
            verification?.staleBlocking === undefined
              ? "待注入攻击用例"
              : verification.staleBlocking.passed
                ? "已阻断"
                : "未阻断"
          }
          evidence={
            verification?.staleBlocking?.evidence ??
            "黄金场景前提均为 current，不能据此声称 stale gate 已通过。"
          }
          state={staleState}
        />
        <EvaluationCard
          label="外部操作"
          value={String(externalOperations)}
          evidence="由宿主 Store 注入；Dream Sandbox 本身没有交易执行接口。"
          state={externalOperations === 0 ? "observed" : "fail"}
        />
        <EvaluationCard
          label="审计链"
          value={shortSignature(projection.auditSignature)}
          evidence={`${projection.reviewActions.length} 个不可变审核动作。`}
          state="observed"
        />
      </div>

      <section className="evaluation-tests" aria-labelledby="evaluation-tests-title">
        <h3 id="evaluation-tests-title">测试状态</h3>
        {testSuites.length === 0 ? (
          <div className="evaluation-tests__empty" data-evaluation-state="not_run">
            <strong>未执行生产评测</strong>
            <p>界面未收到 CI、E2E 或攻击性测试的签名结果。</p>
          </div>
        ) : (
          <ul>
            {testSuites.map((check) => (
              <li data-evaluation-state={check.state} key={check.id}>
                <strong>{check.label}</strong>
                <span>{stateLabels[check.state]}</span>
                <p>{check.evidence}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
