import { useState } from "react";

import {
  FailurePanel,
  failurePreviewCodes,
  type SafeFailureCode,
} from "../../components/FailurePanel";
import { VersionRail } from "../../components/VersionRail";
import type { Proposal, ReviewAction } from "../../domain/types";
import type {
  LabCommands,
  LabStoreSnapshot,
} from "../../state/labStore";

export interface ReviewVersionsProps {
  snapshot: LabStoreSnapshot;
  commands: LabCommands;
  onReplay?: () => void | Promise<void>;
}

const failureLabels: Record<SafeFailureCode, string> = {
  adapter_timeout: "Adapter 超时",
  stale_snapshot: "快照过期",
  expired_inventory: "库存过期",
  no_feasible_branch: "无可行分支",
  invalid_evidence: "无效证据",
  corrupted_storage: "本地状态损坏",
};

function latestUnreversedReview(
  reviews: readonly ReviewAction[],
  targetKind: "plan" | "memory",
  action: "accept_plan" | "confirm_memory",
): ReviewAction | undefined {
  const reversals = new Set(
    reviews
      .filter(
        (review) =>
          review.targetKind === targetKind && review.action === "undo",
      )
      .map((review) => review.reversalOf),
  );
  return [...reviews]
    .reverse()
    .find(
      (review) =>
        review.targetKind === targetKind &&
        review.action === action &&
        !reversals.has(review.id),
    );
}

function proposalGate(
  snapshot: LabStoreSnapshot,
  proposal: Proposal | undefined,
) {
  const projection = snapshot.projection;
  const run = projection?.dreamRuns.at(-1);
  const checks = {
    proposalReady: proposal?.reviewStatus === "ready",
    premiseCurrent: proposal?.timeStatus === "current",
    planHeadMatches:
      proposal !== undefined &&
      projection?.activePlan.id === proposal.basePlanVersionId,
    snapshotMatches:
      proposal !== undefined &&
      projection?.snapshotSignature === proposal.inputSnapshotSignature,
    noNewEvents: run?.newEventsPending === false,
    validationBound: (proposal?.validationSignature.length ?? 0) > 0,
  };
  return {
    checks,
    canAccept:
      Object.values(checks).every(Boolean) &&
      !snapshot.readOnly &&
      snapshot.failurePreview === null &&
      snapshot.error === null,
  };
}

function GateStatus({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail: string;
}) {
  return (
    <li data-gate-status={ok ? "pass" : "blocked"}>
      <span aria-hidden="true">{ok ? "✓" : "!"}</span>
      <div>
        <strong>{label}</strong>
        <span>{detail}</span>
      </div>
    </li>
  );
}

function SignatureGrid({ snapshot }: { snapshot: LabStoreSnapshot }) {
  const projection = snapshot.projection;
  if (projection === null) return null;
  const dreamSignature =
    projection.dreamOutputSignature ?? snapshot.result?.dreamOutputSignature ?? "missing";

  return (
    <section className="review-signatures" aria-labelledby="signature-grid-title">
      <header>
        <div>
          <span>THREE INDEPENDENT SIGNATURES</span>
          <h2 id="signature-grid-title">可复现，不等于抹去历史</h2>
        </div>
        <span>SHA-256 · canonical</span>
      </header>
      <dl>
        <div>
          <dt>Plan Content Signature</dt>
          <dd>
            <code data-testid="plan-signature">{projection.planContentSignature}</code>
          </dd>
        </div>
        <div>
          <dt>Dream Output Signature</dt>
          <dd>
            <code data-testid="dream-signature">{dreamSignature}</code>
          </dd>
        </div>
        <div>
          <dt>Audit Signature</dt>
          <dd>
            <code data-testid="audit-signature">{projection.auditSignature}</code>
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function ReviewVersions({
  snapshot,
  commands,
  onReplay,
}: ReviewVersionsProps) {
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const projection = snapshot.projection;
  const selectedProposal = projection?.proposals.find(
    (proposal) => proposal.scenarioId === snapshot.selectedScenarioId,
  );
  const memoryProposal = projection?.memoryProposals[0];
  const planReview =
    projection === null
      ? undefined
      : latestUnreversedReview(
          projection.reviewActions,
          "plan",
          "accept_plan",
        );
  const memoryReview =
    projection === null
      ? undefined
      : latestUnreversedReview(
          projection.reviewActions,
          "memory",
          "confirm_memory",
        );
  const latestPlanHeadReview = [...(projection?.reviewActions ?? [])]
    .reverse()
    .find(
      (review) =>
        review.targetKind === "plan" &&
        (review.action === "accept_plan" ||
          review.action === "edit_plan" ||
          review.action === "undo"),
    );
  const latestMemoryDecision = [...(projection?.reviewActions ?? [])]
    .reverse()
    .find((review) => review.targetKind === "memory");
  const planIsCurrentlyRestored =
    latestPlanHeadReview?.action === "undo" &&
    latestPlanHeadReview.afterPlanSignature === projection?.planContentSignature &&
    projection?.activePlan.version === 3;
  const memoryIsCurrentlyUndone =
    latestMemoryDecision?.action === "undo" &&
    memoryProposal?.status === "undone";
  const { checks, canAccept } = proposalGate(snapshot, selectedProposal);
  const casGateLabel =
    selectedProposal?.reviewStatus === "accepted"
      ? "COMMITTED · 防重复"
      : selectedProposal?.reviewStatus === "undone"
        ? "UNDONE"
        : canAccept
          ? "READY"
          : "BLOCKED";
  const activeProblem =
    snapshot.failurePreview ?? snapshot.error ?? snapshot.warning;
  const commitBlocked =
    snapshot.readOnly ||
    snapshot.failurePreview !== null ||
    snapshot.error !== null;
  const recoverProblem = () => {
    if (snapshot.readOnly) void commands.resetDemo();
    else commands.resetFailure();
  };

  const perform = async (
    label: string,
    operation: () => void | Promise<void>,
  ) => {
    if (pendingAction !== null) return;
    setPendingAction(label);
    setCommandError(null);
    try {
      await operation();
    } catch {
      setCommandError("命令未完成；投影没有被 UI 私自改写，请查看安全错误面板。");
    } finally {
      setPendingAction(null);
    }
  };

  if (projection === null || snapshot.result === null) {
    return (
      <section className="review-versions review-versions--empty" aria-labelledby="review-title">
        <h1 id="review-title">审核与版本</h1>
        <p>请先完成 Dream Run；没有签名投影时，界面不会创建任何草案或记忆。</p>
        {activeProblem === null ? null : (
          <FailurePanel
            problem={activeProblem}
            onRecover={recoverProblem}
            recoveryLabel={snapshot.readOnly ? "重置 Demo" : "返回可信状态"}
            focusOnMount
          />
        )}
      </section>
    );
  }

  return (
    <section className="review-versions" aria-labelledby="review-title">
      <header className="review-versions__header">
        <div>
          <span>REVIEW & VERSIONS · HUMAN CONTROL</span>
          <h1 id="review-title">审核与版本</h1>
          <p>建议、行程草案和候选记忆各自审核；只有内核命令能改变投影。</p>
        </div>
        <dl aria-label="审核安全状态">
          <div>
            <dt>当前计划</dt>
            <dd>V{projection.activePlan.version}{projection.activePlan.status === "draft" ? " Draft" : ""}</dd>
          </div>
          <div>
            <dt>预订状态</dt>
            <dd>未预订</dd>
          </div>
          <div>
            <dt>外部写入</dt>
            <dd>0</dd>
          </div>
        </dl>
      </header>

      <div className="review-versions__workspace">
        <div className="review-versions__main">
          <VersionRail
            versions={projection.planVersions}
            reviews={projection.reviewActions}
            activePlanId={projection.activePlan.id}
            externalOperations={snapshot.externalOperations}
          />
          <SignatureGrid snapshot={snapshot} />
        </div>

        <aside className="review-versions__actions" aria-label="审核动作">
          <section className="cas-gate" aria-labelledby="cas-gate-title">
            <header>
              <div>
                <span>COMPARE-AND-SWAP</span>
                <h2 id="cas-gate-title">CAS 提交门禁</h2>
              </div>
              <strong>{casGateLabel}</strong>
            </header>
            <ul>
              <GateStatus
                ok={checks.proposalReady}
                label="Proposal ready"
                detail={selectedProposal?.reviewStatus ?? "没有选中 Proposal"}
              />
              <GateStatus
                ok={checks.planHeadMatches}
                label="Base head"
                detail="必须仍指向冻结时的 Plan V3"
              />
              <GateStatus
                ok={checks.snapshotMatches && checks.noNewEvents}
                label="Snapshot + watermark"
                detail={checks.noNewEvents ? "没有新事件待处理" : "new events pending"}
              />
              <GateStatus
                ok={checks.premiseCurrent}
                label="Dynamic premises"
                detail={selectedProposal?.timeStatus ?? "unknown"}
              />
              <GateStatus
                ok={checks.validationBound}
                label="Validation signature"
                detail="方案差异与规则版本已绑定"
              />
            </ul>
          </section>

          <section className="review-action review-action--plan" aria-labelledby="plan-review-title">
            <header>
              <div>
                <span>PLAN REVIEW</span>
                <h2 id="plan-review-title">行程草案</h2>
              </div>
              <strong>{selectedProposal?.reviewStatus ?? "unavailable"}</strong>
            </header>
            <p>接受只追加 Plan V4 Draft；不预订、不占库存、不调用供应商。</p>
            {planReview === undefined ? (
              <button
                type="button"
                disabled={!canAccept || pendingAction !== null}
                onClick={() => {
                  if (selectedProposal !== undefined) {
                    void perform("accept-plan", () =>
                      commands.acceptPlan(selectedProposal.id),
                    );
                  }
                }}
              >
                {pendingAction === "accept-plan" ? "正在验证…" : "接受为 V4 草案"}
              </button>
            ) : (
              <button
                type="button"
                disabled={pendingAction !== null || commitBlocked}
                onClick={() =>
                  void perform("undo-plan", () => commands.undoPlan(planReview.id))
                }
              >
                {pendingAction === "undo-plan" ? "正在撤销…" : "撤销 Plan V4 Draft"}
              </button>
            )}

            <div className="review-action__extensions">
              <div role="group" aria-label="计划审核扩展动作">
                <button
                  type="button"
                  disabled
                  aria-describedby="plan-extension-note"
                >
                  编辑计划
                </button>
                <button
                  type="button"
                  disabled
                  aria-describedby="plan-extension-note"
                >
                  拒绝方案
                </button>
                <button
                  type="button"
                  disabled
                  aria-describedby="plan-extension-note"
                >
                  稍后处理
                </button>
              </div>
              <p id="plan-extension-note">
                协议扩展 · 本安全 Demo 未启用；不会制造假成功。
              </p>
            </div>
          </section>

          <section className="review-action review-action--memory" aria-labelledby="memory-review-title">
            <header>
              <div>
                <span>INDEPENDENT MEMORY REVIEW</span>
                <h2 id="memory-review-title">Candidate Memory</h2>
              </div>
              <strong>{memoryProposal?.status ?? "unavailable"}</strong>
            </header>
            <p>family-trip scope · 仅 personalization / narration</p>
            {memoryProposal?.status === "needs_confirmation" ? (
              <button
                type="button"
                disabled={pendingAction !== null || commitBlocked}
                onClick={() =>
                  void perform("confirm-memory", () =>
                    commands.confirmMemory(memoryProposal.id),
                  )
                }
              >
                {pendingAction === "confirm-memory"
                  ? "正在确认…"
                  : "单独确认 Candidate Memory"}
              </button>
            ) : memoryProposal?.status === "confirmed" && memoryReview !== undefined ? (
              <button
                type="button"
                disabled={pendingAction !== null || commitBlocked}
                onClick={() =>
                  void perform("undo-memory", () => commands.undoMemory(memoryReview.id))
                }
              >
                {pendingAction === "undo-memory" ? "正在撤销…" : "撤销已确认记忆"}
              </button>
            ) : (
              <button type="button" disabled>
                {memoryProposal?.status === "undone" ? "记忆已独立撤销" : "当前状态不可确认"}
              </button>
            )}
            <small>确认与 Plan 接受使用不同 ReviewAction；任一撤销都不会捆绑另一项。</small>
          </section>
        </aside>
      </div>

      {snapshot.lastUndoResolution === null ? null : (
        <section className="undo-resolution" aria-labelledby="undo-resolution-title">
          <header>
            <span>SUCCESSOR VERSION DETECTED</span>
            <h2 id="undo-resolution-title">不能静默回退含后继版本的草案</h2>
          </header>
          <p>内核保留当前 head，请明确选择级联失效、从父版本新建分支，或取消。</p>
          <div role="group" aria-label="后继版本撤销处理">
            <button
              type="button"
              disabled
            >
              级联失效后继版本
            </button>
            <button
              type="button"
              disabled
            >
              从 V3 新建分支
            </button>
            <button type="button" onClick={commands.resetFailure}>取消并保留当前版本</button>
          </div>
          <small>级联与分支属于协议扩展，本安全 Demo 未启用；取消始终安全可用。</small>
        </section>
      )}

      <section className="failure-preview" aria-labelledby="failure-preview-title">
        <header>
          <div>
            <span>FAIL-CLOSED PREVIEW</span>
            <h2 id="failure-preview-title">安全失败门禁</h2>
          </div>
          <span>只预览，不改投影或账本</span>
        </header>
        <div role="group" aria-label="失败状态预览">
          {failurePreviewCodes.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={snapshot.failurePreview?.code === code}
              onClick={() => commands.previewFailure(code)}
            >
              {failureLabels[code]}
            </button>
          ))}
        </div>
        {activeProblem === null ? null : (
          <FailurePanel
            problem={activeProblem}
            onRecover={recoverProblem}
            recoveryLabel={snapshot.readOnly ? "重置 Demo" : "清除预览并保留可信投影"}
            focusOnMount
          />
        )}
      </section>

      {commandError === null ? null : (
        <p className="review-versions__command-error" role="alert">
          {commandError}
        </p>
      )}

      <footer className="review-versions__completion">
        <div aria-live="polite">
          {planIsCurrentlyRestored && memoryIsCurrentlyUndone ? (
            <output>
              V4 草案已被安全验证；未发生预订或外部写入。Undo 恢复了 V3 的 Plan Content，Audit 仍完整保留。
            </output>
          ) : (
            <p>完成接受、独立记忆确认与两类撤销后，将得到可验证的闭环结果。</p>
          )}
        </div>
        <button
          type="button"
          disabled={onReplay === undefined || pendingAction !== null}
          onClick={() => {
            if (onReplay !== undefined) void perform("replay", onReplay);
          }}
        >
          {pendingAction === "replay" ? "正在重放…" : "重放并验证签名"}
        </button>
      </footer>
    </section>
  );
}
