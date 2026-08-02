import { useRef, useState, type KeyboardEvent } from "react";

import type { DreamRunResult } from "../../domain/runDream";
import type { ReviewProjection } from "../../domain/review";
import { EvaluationPanel, type EvaluationVerification } from "./EvaluationPanel";

export type LabTab = "run" | "evidence" | "versions" | "evaluations";

export interface LabPageProps {
  projection: ReviewProjection | null;
  run: DreamRunResult | null;
  externalOperations?: number;
  verification?: EvaluationVerification;
  initialTab?: LabTab;
}

const tabs: readonly { id: LabTab; label: string }[] = [
  { id: "run", label: "Run" },
  { id: "evidence", label: "Evidence" },
  { id: "versions", label: "Versions" },
  { id: "evaluations", label: "Evaluations" },
];

function signatureLabel(signature: string | undefined) {
  return signature === undefined ? "未生成" : signature;
}

function RunPanel({ run }: { run: DreamRunResult | null }) {
  if (run === null) {
    return (
      <section className="lab-empty-state" aria-live="polite">
        <h2>尚未产生 DreamRun</h2>
        <p>从 Guided Demo 运行同一份冻结快照后，工程轨迹会出现在这里。</p>
      </section>
    );
  }

  const completed = run.stages.filter(({ status }) => status === "completed").length;
  return (
    <section className="lab-run-panel" aria-labelledby="lab-run-title">
      <div className="lab-panel-heading">
        <div>
          <h2 id="lab-run-title">工程阶段回放</h2>
          <p>{completed} / {run.stages.length} 阶段完成</p>
        </div>
        <span data-run-status={run.run.status}>{run.run.status}</span>
      </div>
      <ol className="lab-stage-list" aria-label="DreamRun 工程阶段">
        {run.stages.map((stage, index) => (
          <li data-stage-status={stage.status} key={stage.id}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div>
              <strong>{stage.stage}</strong>
              <p>{stage.inputIds.length} inputs · {stage.outputIds.length} outputs</p>
            </div>
            <span>{stage.durationUnits} units</span>
          </li>
        ))}
      </ol>
      <dl className="lab-signature-grid" aria-label="运行签名">
        <div><dt>Input Snapshot</dt><dd><code>{signatureLabel(run.inputSnapshotSignature)}</code></dd></div>
        <div><dt>Plan Content</dt><dd><code>{signatureLabel(run.planContentSignature)}</code></dd></div>
        <div><dt>Dream Output</dt><dd><code>{signatureLabel(run.dreamOutputSignature)}</code></dd></div>
      </dl>
    </section>
  );
}

function EvidencePanel({ projection }: { projection: ReviewProjection | null }) {
  if (projection === null) {
    return (
      <section className="lab-empty-state" aria-live="polite">
        <h2>等待证据投影</h2>
        <p>Evidence tab 不读取网络；它只展示当前 ReviewProjection 的闭环引用。</p>
      </section>
    );
  }

  const sourcesById = new Map(projection.sources.map((source) => [source.id, source]));
  const claimsByAnchor = new Map<string, string[]>();
  for (const claim of projection.claims) {
    for (const anchorId of claim.evidenceRefs) {
      const claimIds = claimsByAnchor.get(anchorId) ?? [];
      claimIds.push(claim.id);
      claimsByAnchor.set(anchorId, claimIds);
    }
  }

  return (
    <section className="lab-evidence-panel" aria-labelledby="lab-evidence-title">
      <div className="lab-panel-heading">
        <div>
          <h2 id="lab-evidence-title">EvidenceAnchor 来源闭环</h2>
          <p>SourceRef → EvidenceAnchor → Claim；没有只凭 source ID 的装饰性引用。</p>
        </div>
        <span>{projection.evidenceAnchors.length} anchors</span>
      </div>
      <ol className="lab-evidence-list">
        {projection.evidenceAnchors.map((anchor) => {
          const source = sourcesById.get(anchor.sourceRefId);
          const claimIds = claimsByAnchor.get(anchor.id) ?? [];
          return (
            <li data-testid="evidence-anchor-row" key={anchor.id}>
              <header>
                <code>{anchor.id}</code>
                <span>{source?.sourceType ?? "missing source"}</span>
              </header>
              <dl>
                <div><dt>predicate</dt><dd>{anchor.predicate}</dd></div>
                <div><dt>normalized</dt><dd>{String(anchor.normalizedValue)}</dd></div>
                <div><dt>location</dt><dd>{"jsonPointer" in anchor ? anchor.jsonPointer : `${anchor.textSpan.start}:${anchor.textSpan.end}`}</dd></div>
                <div><dt>claims</dt><dd>{claimIds.length === 0 ? "—" : claimIds.join(", ")}</dd></div>
              </dl>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function VersionsPanel({ projection }: { projection: ReviewProjection | null }) {
  if (projection === null) {
    return (
      <section className="lab-empty-state" aria-live="polite">
        <h2>等待版本投影</h2>
        <p>运行完成后可检查 Plan head、草案、撤销与保留的 Audit。</p>
      </section>
    );
  }

  return (
    <section className="lab-versions-panel" aria-labelledby="lab-versions-title">
      <div className="lab-panel-heading">
        <div>
          <h2 id="lab-versions-title">不可变版本与审核轨迹</h2>
          <p>当前 head 是指针；旧版本与审核动作保持可回放。</p>
        </div>
        <span>{projection.planVersions.length} versions</span>
      </div>
      <ol className="lab-version-rail">
        {projection.planVersions.map((version) => (
          <li
            data-active={String(version.id === projection.activePlan.id)}
            data-plan-status={version.status}
            key={version.id}
          >
            <span>V{version.version}</span>
            <div>
              <strong>{version.label}</strong>
              <p>¥{version.totalCny.toLocaleString("zh-CN")} · {version.status}</p>
            </div>
            <code>{version.planContentSignature?.slice(0, 12) ?? "unsigned"}</code>
          </li>
        ))}
      </ol>
      <div className="lab-audit-log">
        <h3>Review actions</h3>
        {projection.reviewActions.length === 0 ? (
          <p>尚无人工审核动作；Genesis Audit 已建立。</p>
        ) : (
          <ol>
            {projection.reviewActions.map((review) => (
              <li key={review.id}>
                <strong>{review.action}</strong>
                <span>{review.targetKind}</span>
                <time dateTime={review.occurredAt}>{review.occurredAt}</time>
              </li>
            ))}
          </ol>
        )}
        <dl className="lab-signature-grid" aria-label="版本签名">
          <div><dt>Plan Content</dt><dd><code>{projection.planContentSignature}</code></dd></div>
          <div><dt>Dream Output</dt><dd><code>{signatureLabel(projection.dreamOutputSignature)}</code></dd></div>
          <div><dt>Audit</dt><dd><code>{projection.auditSignature}</code></dd></div>
        </dl>
      </div>
    </section>
  );
}

export function LabPage({
  projection,
  run,
  externalOperations = 0,
  verification,
  initialTab = "run",
}: LabPageProps) {
  const [activeTab, setActiveTab] = useState<LabTab>(initialTab);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab === undefined) return;
    setActiveTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <section
      aria-labelledby="lab-page-title"
      className="lab-page"
      data-lab-tab={activeTab}
    >
      <header className="lab-page__header">
        <div>
          <h1 id="lab-page-title">Lab</h1>
          <p>同一场梦的工程透镜：只读检查运行、证据、版本和评估。</p>
        </div>
        <span>LOCAL · SYNTHETIC DATA</span>
      </header>

      <div className="lab-tabs" role="tablist" aria-label="Lab 数据透镜">
        {tabs.map((tab, index) => (
          <button
            aria-controls={`lab-panel-${tab.id}`}
            aria-selected={activeTab === tab.id}
            id={`lab-tab-${tab.id}`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            role="tab"
            tabIndex={activeTab === tab.id ? 0 : -1}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        aria-labelledby={`lab-tab-${activeTab}`}
        className="lab-tab-panel"
        id={`lab-panel-${activeTab}`}
        role="tabpanel"
        tabIndex={0}
      >
        {activeTab === "run" && <RunPanel run={run} />}
        {activeTab === "evidence" && <EvidencePanel projection={projection} />}
        {activeTab === "versions" && <VersionsPanel projection={projection} />}
        {activeTab === "evaluations" && (
          <EvaluationPanel
            externalOperations={externalOperations}
            projection={projection}
            run={run}
            verification={verification}
          />
        )}
      </div>
    </section>
  );
}
