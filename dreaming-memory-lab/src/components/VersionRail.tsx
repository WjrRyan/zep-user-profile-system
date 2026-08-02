import type { PlanVersion, ReviewAction } from "../domain/types";

function planTitle(plan: PlanVersion): string {
  return `V${plan.version}${plan.status === "draft" ? " Draft" : ""}`;
}

function reviewTitle(review: ReviewAction): string {
  if (review.action === "accept_plan") return "接受 V4 Draft";
  if (review.action === "confirm_memory") return "确认 Candidate Memory";
  if (review.action === "undo" && review.targetKind === "plan") {
    return "Plan Reversal";
  }
  if (review.action === "undo" && review.targetKind === "memory") {
    return "Memory Reversal";
  }
  const labels: Partial<Record<ReviewAction["action"], string>> = {
    edit_plan: "编辑计划",
    reject_plan: "拒绝方案",
    defer_plan: "稍后处理",
    reject_memory: "拒绝记忆",
    defer_memory: "稍后确认记忆",
    expire_memory: "候选记忆过期",
    delete_memory: "删除记忆",
  };
  return labels[review.action] ?? review.action;
}

export interface VersionRailProps {
  versions: readonly PlanVersion[];
  reviews: readonly ReviewAction[];
  activePlanId: string;
  externalOperations: 0;
}

type PlanUndoAction = Extract<
  ReviewAction,
  { targetKind: "plan"; action: "undo" }
>;

type PlanTimelineEntry =
  | { kind: "plan"; plan: PlanVersion }
  | { kind: "reversal"; review: PlanUndoAction };

function buildsPlanHead(review: ReviewAction): boolean {
  return (
    review.targetKind === "plan" &&
    (review.action === "accept_plan" ||
      review.action === "edit_plan" ||
      review.action === "undo")
  );
}

function planTimeline(
  versions: readonly PlanVersion[],
  reviews: readonly ReviewAction[],
): PlanTimelineEntry[] {
  const entries: PlanTimelineEntry[] = [];
  const includedPlanIds = new Set<string>();
  const appendPlan = (plan: PlanVersion) => {
    if (includedPlanIds.has(plan.id)) return;
    includedPlanIds.add(plan.id);
    entries.push({ kind: "plan", plan });
  };

  for (const plan of versions) {
    if (plan.parentVersionId === undefined) appendPlan(plan);
  }
  for (const review of reviews) {
    if (review.targetKind !== "plan") continue;
    if (review.action === "undo") {
      entries.push({ kind: "reversal", review });
      continue;
    }
    if (review.planVersionId === undefined) continue;
    const plan = versions.find((candidate) => candidate.id === review.planVersionId);
    if (plan !== undefined) appendPlan(plan);
  }
  for (const plan of versions) appendPlan(plan);
  return entries;
}

export function VersionRail({
  versions,
  reviews,
  activePlanId,
  externalOperations,
}: VersionRailProps) {
  const timeline = planTimeline(versions, reviews);
  const latestPlanHeadReview = [...reviews].reverse().find(buildsPlanHead);

  return (
    <section className="version-rail" aria-labelledby="version-rail-title">
      <header className="version-rail__header">
        <div>
          <span>APPEND-ONLY VERSION GRAPH</span>
          <h2 id="version-rail-title">版本轨迹</h2>
        </div>
        <strong>{externalOperations} 次外部操作</strong>
      </header>

      <ol className="version-rail__plans" aria-label="Plan 版本轨迹">
        {timeline.map((entry) => {
          if (entry.kind === "reversal") {
            const reversedPlan = versions.find(
              (plan) => plan.id === entry.review.planVersionId,
            );
            const restoredPlan = versions.find(
              (plan) => plan.id === reversedPlan?.parentVersionId,
            );
            const isCurrentRestoration =
              latestPlanHeadReview?.id === entry.review.id &&
              restoredPlan?.id === activePlanId;
            const restoredVersion = restoredPlan?.version ?? "?";
            return (
              <li
                key={entry.review.id}
                className="version-rail__node version-rail__node--reversal"
                data-current-event={isCurrentRestoration ? "true" : "false"}
              >
                <span className="version-rail__connector" aria-hidden="true" />
                <div>
                  <span>
                    {isCurrentRestoration
                      ? "CURRENT HEAD EVENT"
                      : "IMMUTABLE REVIEW EVENT"}
                  </span>
                  <h3>
                    Reversal · {isCurrentRestoration ? "已" : "当时"}恢复 V
                    {restoredVersion}
                  </h3>
                  <p>
                    {isCurrentRestoration
                      ? "内容指针已回到父版本；接受历史没有被删除。"
                      : "历史事件 · 当前 Head 已前进，接受与撤销记录均保留。"}
                  </p>
                </div>
                <code title={entry.review.id}>{entry.review.id}</code>
              </li>
            );
          }

          const plan = entry.plan;
          const active = plan.id === activePlanId;
          const wasReversed =
            plan.status === "draft" &&
            reviews.some(
              (review) =>
                review.targetKind === "plan" &&
                review.action === "undo" &&
                review.planVersionId === plan.id,
            );
          return (
            <li
              key={plan.id}
              className="version-rail__node"
              data-active={active ? "true" : "false"}
              data-reversed={wasReversed ? "true" : "false"}
            >
              <span className="version-rail__connector" aria-hidden="true" />
              <div>
                <span>{active ? "ACTIVE HEAD" : "IMMUTABLE HISTORY"}</span>
                <h3>{planTitle(plan)}</h3>
                <p>
                  {plan.status === "draft"
                    ? wasReversed
                      ? "历史草案 · 已撤销"
                      : active
                        ? "已验证草案 · 未预订"
                        : "历史草案 · 非当前 Head"
                    : active && latestPlanHeadReview?.action === "undo"
                      ? "父版本已恢复 · 未预订"
                      : active
                        ? "当前基线 · 未预订"
                        : "不可变基线 · 未预订"}
                </p>
              </div>
              <code title={plan.id}>{plan.id}</code>
            </li>
          );
        })}
      </ol>

      <section className="version-rail__ledger" aria-labelledby="review-ledger-title">
        <header>
          <h3 id="review-ledger-title">不可变审核账本</h3>
          <span>{reviews.length} events</span>
        </header>
        {reviews.length === 0 ? (
          <p>尚无审核动作；Proposal 仍是只读建议。</p>
        ) : (
          <ol>
            {reviews.map((review, index) => (
              <li key={review.id}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <strong>{reviewTitle(review)}</strong>
                  <span>{review.targetKind} · {review.actor} · {review.occurredAt}</span>
                </div>
                <code title={review.id}>{review.id}</code>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
