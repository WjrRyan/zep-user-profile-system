import { useEffect, useRef } from "react";

import type { FailurePreviewCode, LabProblem } from "../state/labStore";

export const failurePreviewCodes = [
  "adapter_timeout",
  "stale_snapshot",
  "expired_inventory",
  "no_feasible_branch",
  "invalid_evidence",
  "corrupted_storage",
] as const satisfies readonly FailurePreviewCode[];

export type SafeFailureCode = FailurePreviewCode;

interface FailureGuidance {
  title: string;
  cause: string;
  recovery: string;
}

const failureGuidance: Record<SafeFailureCode, FailureGuidance> = {
  adapter_timeout: {
    title: "Adapter 没有在时限内返回",
    cause: "本地 Sidecar 超时；没有写入任何派生结果。",
    recovery:
      "清除预览并保留最近可信投影；生产接入 Sidecar 时可再切回 Local Deterministic。",
  },
  stale_snapshot: {
    title: "冻结快照已经落后",
    cause: "冻结快照后出现了新事件；本次结果不可提交。",
    recovery: "基于最新事件重新 Dream。",
  },
  expired_inventory: {
    title: "动态前提已经过期",
    cause: "必要库存已过期；方案不可提交。",
    recovery: "刷新库存后重新推演。",
  },
  no_feasible_branch: {
    title: "没有安全的可提交分支",
    cause: "没有满足全部硬约束的分支。",
    recovery: "系统不会推荐或提交不安全方案；请明确选择要放宽的约束后再推演。",
  },
  invalid_evidence: {
    title: "证据闭包没有通过校验",
    cause: "证据锚点校验失败；相关 Claim 与 Proposal 已被拒绝。",
    recovery: "检查来源链后，从可信快照重新生成。",
  },
  corrupted_storage: {
    title: "本地状态无法可信重放",
    cause: "本地演示状态损坏；系统已回退到只读 Fixture。",
    recovery: "真实损坏状态需要重置 Demo；预览状态只需清除预览。",
  },
};

function normalizeFailureCode(code: string): SafeFailureCode | null {
  if (code === "storage_corrupt") return "corrupted_storage";
  return failurePreviewCodes.find((candidate) => candidate === code) ?? null;
}

export interface FailurePanelProps {
  problem: LabProblem & { blocksCommit?: boolean };
  onRecover?: () => void;
  recoveryLabel?: string;
  focusOnMount?: boolean;
}

export function FailurePanel({
  problem,
  onRecover,
  recoveryLabel = "执行安全恢复",
  focusOnMount = false,
}: FailurePanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const normalizedCode = normalizeFailureCode(problem.code);
  const guidance =
    normalizedCode === null
      ? {
          title: "操作已安全停止",
          cause: problem.message,
          recovery: problem.recoverable
            ? "请清除错误后，从最近一次可信状态重试。"
            : "请保留当前状态并联系维护者检查审计记录。",
        }
      : failureGuidance[normalizedCode];

  useEffect(() => {
    if (focusOnMount) panelRef.current?.focus();
  }, [focusOnMount, problem.code]);

  return (
    <section
      ref={panelRef}
      className="failure-panel"
      role="alert"
      aria-labelledby="failure-panel-title"
      aria-describedby="failure-panel-cause failure-panel-recovery"
      tabIndex={-1}
      data-failure-code={normalizedCode ?? problem.code}
    >
      <header className="failure-panel__header">
        <div>
          <span>SAFE FAILURE · FAIL CLOSED</span>
          <h2 id="failure-panel-title">{guidance.title}</h2>
        </div>
        <strong>提交已阻断</strong>
      </header>

      <dl className="failure-panel__explanation">
        <div>
          <dt>原因</dt>
          <dd id="failure-panel-cause">{guidance.cause}</dd>
        </div>
        <div>
          <dt>安全恢复</dt>
          <dd id="failure-panel-recovery">{guidance.recovery}</dd>
        </div>
      </dl>

      {problem.message !== guidance.cause ? (
        <details className="failure-panel__detail">
          <summary>查看内核消息</summary>
          <code>{problem.message}</code>
        </details>
      ) : null}

      <footer className="failure-panel__footer">
        <span>{problem.recoverable ? "可安全恢复" : "需要人工检查"}</span>
        {onRecover === undefined ? null : (
          <button type="button" onClick={onRecover}>
            {recoveryLabel}
          </button>
        )}
      </footer>
    </section>
  );
}
