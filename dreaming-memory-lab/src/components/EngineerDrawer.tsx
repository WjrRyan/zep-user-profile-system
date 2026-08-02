import { useEffect, useRef, type RefObject } from "react";

import type { ReviewProjection } from "../domain/review";
import type { DreamRunResult } from "../domain/runDream";
import type { DreamStage } from "../domain/types";

const stageLabels: Readonly<Record<DreamStage, string>> = {
  freeze: "Freeze",
  replay: "Replay",
  extract: "Extract",
  consolidate: "Consolidate",
  resolve: "Resolve",
  incubate: "Incubate",
  simulate: "Simulate",
  critique: "Critique",
  rank: "Rank",
  wake: "Wake",
  review_ready: "Review Ready",
};

export interface EngineerDrawerProps {
  open: boolean;
  onClose: () => void;
  run: DreamRunResult | null;
  projection: ReviewProjection | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

function SignatureRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="signature-row">
      <dt>{label}</dt>
      <dd>
        <code>{value ?? "not-issued"}</code>
      </dd>
    </div>
  );
}

export function EngineerDrawer({
  open,
  onClose,
  run,
  projection,
  returnFocusRef,
}: EngineerDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) returnFocusRef?.current?.focus();
      wasOpenRef.current = false;
      return;
    }

    wasOpenRef.current = true;
    closeRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose, open, returnFocusRef]);

  if (!open) return null;

  const warningCount =
    run?.stages.reduce((sum, stage) => sum + stage.warnings.length, 0) ?? 0;

  return (
    <div className="drawer-layer" data-drawer="engineer">
      <button
        type="button"
        className="drawer-layer__scrim"
        aria-label="关闭 Engineering Trace"
        onClick={onClose}
      />
      <aside
        className="drawer engineer-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="engineer-drawer-title"
      >
        <header className="drawer__header">
          <div>
            <span className="drawer__index">ENGINEERING TRACE</span>
            <h2 id="engineer-drawer-title">Engineering Trace</h2>
            <p>同一份 DreamRun 的只读工程透镜</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose}>
            关闭
          </button>
        </header>

        {run === null ? (
          <p role="status">DreamRun 尚未生成。</p>
        ) : (
          <div className="engineer-drawer__body">
            {run.newEventsPending ? (
              <div className="trace-warning" role="alert">
                <strong>新事件未进入本次冻结快照</strong>
                <span>
                  input <code>{run.inputWatermark}</code> · latest{" "}
                  <code>{run.latestWatermark}</code>；请按新 watermark 重跑。
                </span>
              </div>
            ) : (
              <div className="trace-watermark" role="status">
                <strong>Watermark 已对齐</strong>
                <span>{run.latestWatermark}</span>
              </div>
            )}

            <section aria-labelledby="manifest-title">
              <div className="trace-section-heading">
                <h3 id="manifest-title">DreamRun Manifest</h3>
                <span>{run.run.status}</span>
              </div>
              <dl className="trace-manifest">
                <div>
                  <dt>run</dt>
                  <dd><code>{run.run.id}</code></dd>
                </div>
                <div>
                  <dt>snapshot</dt>
                  <dd><code>{run.run.snapshotId}</code></dd>
                </div>
                <div>
                  <dt>fixed clock</dt>
                  <dd>{run.run.fixedClock}</dd>
                </div>
                <div>
                  <dt>timezone</dt>
                  <dd>{run.run.timezone}</dd>
                </div>
                <div>
                  <dt>seed</dt>
                  <dd>{run.run.seed}</dd>
                </div>
                <div>
                  <dt>engine / rules / schema</dt>
                  <dd>
                    {run.run.engineVersion} · {run.run.ruleVersion} · {run.run.schemaVersion}
                  </dd>
                </div>
                <div>
                  <dt>adapter</dt>
                  <dd>
                    {run.run.adapterMeta.id}@{run.run.adapterMeta.version} ·
                    {run.run.adapterMeta.network ? " network" : " offline"} ·
                    {run.run.adapterMeta.deterministic
                      ? " deterministic"
                      : " non-deterministic"}
                  </dd>
                </div>
              </dl>
            </section>

            <section aria-labelledby="stage-results-title">
              <div className="trace-section-heading">
                <h3 id="stage-results-title">Immutable StageResults</h3>
                <span>{run.stages.length} stages · {warningCount} warnings</span>
              </div>
              <ol className="trace-stages" aria-label="11 个不可变内核阶段">
                {run.stages.map((stage, index) => (
                  <li key={stage.id} data-stage={stage.stage} data-status={stage.status}>
                    <span className="trace-stages__number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <strong>{stageLabels[stage.stage]}</strong>
                      <span>{stage.stage} · {stage.status}</span>
                    </div>
                    <dl>
                      <div>
                        <dt>objects</dt>
                        <dd>{stage.inputIds.length} in / {stage.outputIds.length} out</dd>
                      </div>
                      <div>
                        <dt>kernel duration</dt>
                        <dd>{stage.durationUnits} duration unit</dd>
                      </div>
                      <div>
                        <dt>warnings</dt>
                        <dd>{stage.warnings.length}</dd>
                      </div>
                    </dl>
                    {stage.warnings.length > 0 ? (
                      <div
                        className="trace-stages__warnings"
                        role="note"
                        aria-label={`${stageLabels[stage.stage]} warnings`}
                      >
                        {stage.warnings.map((warning) => (
                          <span key={warning}>{warning}</span>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
              <p className="duration-note">
                duration unit 是确定性内核工作量单位；回放动画时长不计入，也不冒充真实计算耗时。
              </p>
            </section>

            <section aria-labelledby="object-count-title">
              <div className="trace-section-heading">
                <h3 id="object-count-title">Object Counts</h3>
                <span>Episodes → Claims → Conflicts → Hypotheses → Scenarios → Proposals</span>
              </div>
              <strong className="trace-count-path">
                {run.counts.episodes} → {run.counts.claims} → {run.counts.conflicts} →{" "}
                {run.counts.hypotheses} → {run.counts.scenarios} → {run.counts.proposals}
              </strong>
            </section>

            <section aria-labelledby="signature-title">
              <div className="trace-section-heading">
                <h3 id="signature-title">Signatures</h3>
                <span>canonical SHA-256</span>
              </div>
              <dl className="trace-signatures">
                <SignatureRow
                  label="Input Snapshot Signature"
                  value={run.inputSnapshotSignature}
                />
                <SignatureRow
                  label="Dream Output Signature"
                  value={run.dreamOutputSignature}
                />
                <SignatureRow
                  label="Plan Content Signature"
                  value={run.planContentSignature}
                />
                <SignatureRow
                  label="Audit Signature"
                  value={projection?.auditSignature}
                />
              </dl>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
