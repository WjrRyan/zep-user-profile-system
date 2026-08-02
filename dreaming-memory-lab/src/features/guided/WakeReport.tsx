import { useRef, useState } from "react";

import { EvidenceDrawer } from "../../components/EvidenceDrawer";
import type { ReviewProjection } from "../../domain/review";
import type { DreamRunResult } from "../../domain/runDream";
import type { MemoryProposal } from "../../domain/types";
import type { LabCommands, LabStoreSnapshot } from "../../state/labStore";
import { ScenarioCompare } from "./ScenarioCompare";

export interface WakeReportProps {
  run: DreamRunResult | null;
  projection: ReviewProjection | null;
  snapshot: LabStoreSnapshot;
  commands: LabCommands;
}

function CandidateMemory({ proposal }: { proposal: MemoryProposal }) {
  return (
    <article className="candidate-memory" aria-label="Candidate Memory">
      <header>
        <div>
          <span>CANDIDATE MEMORY · 模型推断</span>
          <h3>家庭与长辈旅行偏好低步行强度与下午留白</h3>
        </div>
        <div className="candidate-memory__state">
          <strong>{proposal.status}</strong>
          <span>尚未应用</span>
        </div>
      </header>

      <p>{String(proposal.candidateClaim.value)}</p>
      <dl className="candidate-memory__policy">
        <div>
          <dt>scope</dt>
          <dd>{proposal.scope}</dd>
        </div>
        <div>
          <dt>allowed uses · 仅限</dt>
          <dd>
            {proposal.allowedUses.map((use) => (
              <span key={use}>{use}</span>
            ))}
          </dd>
        </div>
        <div>
          <dt>候选有效期</dt>
          <dd>{proposal.proposedAt} → {proposal.expiresAt}</dd>
        </div>
      </dl>

      <div className="candidate-memory__evidence">
        <section aria-labelledby="support-evidence-title">
          <h4 id="support-evidence-title">
            {proposal.supportEvidenceAnchors.length} 条支持证据
          </h4>
          <ul>
            {proposal.supportEvidenceAnchors.map((anchor) => (
              <li key={anchor.id}>
                <code>{anchor.id}</code>
                <span>{anchor.predicate} = {String(anchor.normalizedValue)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="counter-evidence-title">
          <h4 id="counter-evidence-title">
            {proposal.counterEvidenceAnchors.length === 0
              ? "counterEvidenceAnchors []"
              : `${proposal.counterEvidenceAnchors.length} 条反向证据`}
          </h4>
          {proposal.counterEvidenceAnchors.length === 0 ? (
            <p>当前夹具没有反向证据；系统不会补造不存在的样本。</p>
          ) : (
            <ul>
              {proposal.counterEvidenceAnchors.map((anchor) => (
                <li key={anchor.id}><code>{anchor.id}</code></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer>
        <strong>确认前隔离</strong>
        <span>不参与约束、规划或排序；即使确认，本 Demo 仍只允许 personalization / narration。</span>
      </footer>
    </article>
  );
}

export function WakeReport({
  run,
  projection,
  snapshot,
  commands,
}: WakeReportProps) {
  const [evidenceProposalId, setEvidenceProposalId] = useState<string | null>(null);
  const evidenceTriggerRef = useRef<HTMLElement>(null);

  if (run === null || run.wakeReport === null) {
    return (
      <section className="wake-report wake-report--empty" aria-labelledby="wake-report-title">
        <h1 id="wake-report-title">醒来报告尚未生成</h1>
        <p>DreamRun 完成后，这里会显示相互隔离的记忆变化与行程变化。</p>
      </section>
    );
  }

  // The wake report is immutable run output. Current review state belongs in
  // Review & Versions and must not rewrite this historical candidate as applied.
  const memoryProposals = run.memoryProposals;
  const report = run.wakeReport;

  return (
    <section className="wake-report" aria-labelledby="wake-report-title">
      <header className="wake-report__header">
        <div>
          <span>WAKE REPORT · REVIEW READY</span>
          <h1 id="wake-report-title">{report.title}</h1>
          <p>{report.summaryLines[0]}</p>
        </div>
        <dl className="wake-report__counts" aria-label="醒来报告计数">
          <div>
            <dt>风险</dt>
            <dd>{run.counts.conflicts}</dd>
          </div>
          <div>
            <dt>可行方案</dt>
            <dd>{run.counts.proposals}</dd>
          </div>
          <div>
            <dt>外部操作</dt>
            <dd>{snapshot.externalOperations}</dd>
          </div>
        </dl>
      </header>

      <section className="wake-section wake-section--memory" aria-label="记忆变化">
        <div className="wake-section__heading">
          <div>
            <span>01</span>
            <h2>记忆变化</h2>
          </div>
          <p>候选记忆与行程方案使用独立审核记录。</p>
        </div>
        {memoryProposals.length === 0 ? (
          <p>本次没有形成可审核的 Candidate Memory。</p>
        ) : (
          memoryProposals.map((proposal) => (
            <CandidateMemory key={proposal.id} proposal={proposal} />
          ))
        )}
      </section>

      <section className="wake-section wake-section--itinerary" aria-label="行程变化">
        <div className="wake-section__heading">
          <div>
            <span>02</span>
            <h2>行程变化</h2>
          </div>
          <p>V3 与两个只读模拟分支逐项比较；选择不等于接受，更不等于预订。</p>
        </div>
        <ScenarioCompare
          run={run}
          projection={projection}
          snapshot={snapshot}
          commands={commands}
          onViewEvidence={(proposalId, trigger) => {
            evidenceTriggerRef.current = trigger;
            setEvidenceProposalId(proposalId);
          }}
        />
      </section>

      <footer className="wake-report__footer">
        <div>
          <strong>所有动态前提仍有时间边界</strong>
          <span>草案尚未写入；未发生预订、库存占用或任何外部操作。</span>
        </div>
        <button type="button" onClick={() => commands.setGuidedStep(5)}>
          进入审核与版本
        </button>
      </footer>

      <EvidenceDrawer
        open={evidenceProposalId !== null}
        onClose={() => setEvidenceProposalId(null)}
        proposalId={evidenceProposalId}
        run={run}
        projection={projection}
        snapshot={snapshot}
        returnFocusRef={evidenceTriggerRef}
      />
    </section>
  );
}
