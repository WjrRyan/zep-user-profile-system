import type { ReviewProjection } from "../../domain/review";
import type { DreamRunResult } from "../../domain/runDream";
import type { JsonValue, Proposal, Scenario } from "../../domain/types";
import type { LabCommands, LabStoreSnapshot } from "../../state/labStore";

export interface ScenarioCompareProps {
  run: DreamRunResult;
  projection: ReviewProjection | null;
  snapshot: LabStoreSnapshot;
  commands: LabCommands;
  snapshotBlocked: boolean;
  onViewEvidence: (proposalId: string, trigger: HTMLButtonElement) => void;
}

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "CNY",
  currencyDisplay: "narrowSymbol",
  maximumFractionDigits: 0,
});

function branchTitle(scenario: Scenario): string {
  if (scenario.id.endsWith("minimal_change")) return "极简变更";
  if (scenario.id.endsWith("comfort_first")) return "舒适优先";
  return scenario.id;
}

function simulationValue(
  scenario: Scenario,
  name: string,
): JsonValue | undefined {
  return scenario.simulationValues.find((item) => item.name === name)?.value;
}

function numericSimulation(scenario: Scenario, name: string): number {
  const value = simulationValue(scenario, name);
  return typeof value === "number" ? value : Number.NaN;
}

function branchAsOf(
  proposal: Proposal,
  snapshot: LabStoreSnapshot,
): string {
  const premiseIds = new Set(proposal.requiredPremiseIds);
  const values = new Set<string>();
  for (const item of snapshot.fixture.inventory) {
    if (premiseIds.has(item.id)) values.add(item.asOf);
  }
  for (const item of snapshot.fixture.sources) {
    if (premiseIds.has(item.id)) values.add(item.asOf ?? item.capturedAt);
  }
  return [...values].join(" · ") || "not-recorded";
}

export function proposalReviewBlockReason(
  proposal: Proposal,
  scenario: Scenario,
  activePlanId: string,
): string | null {
  if (
    scenario.status !== "feasible" ||
    !scenario.feasible ||
    !scenario.zeroHardConflict ||
    scenario.hardViolations.length !== 0
  ) {
    return "Scenario 不可行或仍有硬冲突；该分支不可选择或进入审核。";
  }
  if (proposal.basePlanVersionId !== activePlanId) {
    return "Proposal 基于旧的 Plan head；当前版本已前进，请重新 Dream。";
  }
  if (proposal.reviewStatus !== "ready" || proposal.timeStatus !== "current") {
    return "Proposal 不是 ready / current；请刷新并重新 Dream 后再审核。";
  }
  return null;
}

function BranchCard({
  scenario,
  proposal,
  selected,
  snapshot,
  commands,
  snapshotBlocked,
  activePlanId,
  onViewEvidence,
}: {
  scenario: Scenario;
  proposal: Proposal;
  selected: boolean;
  snapshot: LabStoreSnapshot;
  commands: LabCommands;
  snapshotBlocked: boolean;
  activePlanId: string;
  onViewEvidence: ScenarioCompareProps["onViewEvidence"];
}) {
  const title = branchTitle(scenario);
  const totalCny = numericSimulation(scenario, "total_cny");
  const costDelta = numericSimulation(scenario, "cost_delta_cny");
  const walking = numericSimulation(scenario, "day_2_walking_km");
  const capacity = numericSimulation(scenario, "room_capacity");
  const stairs = simulationValue(scenario, "unavoidable_stairs");
  const closedAttractions = numericSimulation(scenario, "closed_attractions");
  const disturbance = scenario.metrics.disturbanceScore;
  const localBlockReason = proposalReviewBlockReason(
    proposal,
    scenario,
    activePlanId,
  );
  const blocked = snapshotBlocked || localBlockReason !== null;

  return (
    <article
      className="scenario-card scenario-card--hypothetical"
      aria-label={title}
      data-selected={selected ? "true" : "false"}
      data-reviewable={blocked ? "false" : "true"}
    >
      <header>
        <div>
          <span>HYPOTHETICAL BRANCH</span>
          <h3>{title}</h3>
        </div>
        <span>{selected ? "已选中" : "可比较"}</span>
      </header>

      <div className="scenario-card__price">
        <strong>{currency.format(totalCny)}</strong>
        <span>较 V3 +{currency.format(costDelta)}</span>
      </div>

      <dl className="scenario-metrics">
        <div>
          <dt>Day 2 步行</dt>
          <dd>{walking} km</dd>
        </div>
        <div>
          <dt>房型容量</dt>
          <dd>{capacity} 人</dd>
        </div>
        <div>
          <dt>楼梯</dt>
          <dd>{stairs === false ? "无不可避免楼梯" : "存在楼梯风险"}</dd>
        </div>
        <div>
          <dt>营业状态</dt>
          <dd>营业冲突 {closedAttractions}</dd>
        </div>
        <div>
          <dt>硬约束</dt>
          <dd>硬冲突 {scenario.hardViolations.length}</dd>
        </div>
        <div>
          <dt>行程扰动</dt>
          <dd>扰动分 {disturbance}</dd>
        </div>
      </dl>

      <div className="scenario-card__time">
        <span>timeStatus <strong>{proposal.timeStatus}</strong></span>
        <span>asOf {branchAsOf(proposal, snapshot)}</span>
        <span>expiresAt {proposal.expiresAt}</span>
      </div>

      <div className="scenario-card__labels" aria-label={`${title} 数据状态`}>
        <span>Synthetic Data</span>
        <span>Hypothetical</span>
        <span>未预订</span>
      </div>

      {localBlockReason === null ? null : (
        <p className="trace-warning" role="alert">
          {localBlockReason}
        </p>
      )}

      <div className="scenario-card__actions">
        <button
          type="button"
          aria-pressed={selected}
          disabled={blocked}
          onClick={() => commands.selectScenario(scenario.id)}
        >
          {selected ? `已选择${title}` : `选择${title}`}
        </button>
        <button
          type="button"
          aria-label={`查看为何需要换房的基线风险证据 · ${title}`}
          onClick={(event) => onViewEvidence(proposal.id, event.currentTarget)}
        >
          查看为何需要换房的基线风险证据
        </button>
      </div>
    </article>
  );
}

export function ScenarioCompare({
  run,
  projection,
  snapshot,
  commands,
  snapshotBlocked,
  onViewEvidence,
}: ScenarioCompareProps) {
  const plan = snapshot.fixture.plan;
  const day2 = plan.days.find((day) => day.dayNumber === 2);
  const stairs =
    day2?.unavoidableStairs === true ||
    day2?.activities.some((activity) => activity.unavoidableStairs) === true;
  const openingConflicts = run.conflicts.filter(
    (conflict) => conflict.category === "opening_hours",
  ).length;
  const proposals = projection?.proposals ?? run.proposals;
  const scenarios = projection?.scenarios ?? run.scenarios;
  const activePlanId =
    projection?.activePlan.id ??
    snapshot.projection?.activePlan.id ??
    snapshot.fixture.plan.id;
  const currentAsOf = [...new Set(snapshot.fixture.inventory.map((item) => item.asOf))].join(
    " · ",
  );
  const currentExpiry = [
    ...new Set(snapshot.fixture.inventory.map((item) => item.expiresAt)),
  ].join(" · ");

  return (
    <div className="scenario-compare">
      <article className="scenario-card scenario-card--baseline" aria-label="Plan V3">
        <header>
          <div>
            <span>CURRENT BASELINE</span>
            <h3>Plan V3</h3>
          </div>
          <span>当前计划</span>
        </header>
        <div className="scenario-card__price">
          <strong>{currency.format(plan.totalCny)}</strong>
          <span>已检出 {run.conflicts.length} 个硬冲突</span>
        </div>
        <dl className="scenario-metrics">
          <div>
            <dt>Day 2 步行</dt>
            <dd>{day2?.walkingKm ?? "—"} km</dd>
          </div>
          <div>
            <dt>房型容量</dt>
            <dd>{plan.accommodation.roomCapacity} 人</dd>
          </div>
          <div>
            <dt>楼梯</dt>
            <dd>{stairs ? "存在不可避免楼梯" : "无不可避免楼梯"}</dd>
          </div>
          <div>
            <dt>营业状态</dt>
            <dd>{openingConflicts} 个闭馆冲突</dd>
          </div>
          <div>
            <dt>硬约束</dt>
            <dd>{run.conflicts.length} 个硬冲突</dd>
          </div>
          <div>
            <dt>行程扰动</dt>
            <dd>扰动分 0 · 基线</dd>
          </div>
        </dl>
        <div className="scenario-card__time">
          <span>asOf {currentAsOf}</span>
          <span>expiresAt {currentExpiry}</span>
        </div>
        <div className="scenario-card__labels" aria-label="Plan V3 数据状态">
          <span>Synthetic Data</span>
          <span>当前基线</span>
          <span>未预订</span>
        </div>
      </article>

      {scenarios.map((scenario) => {
        const proposal = proposals.find((item) => item.scenarioId === scenario.id);
        if (proposal === undefined) return null;
        return (
          <BranchCard
            key={scenario.id}
            scenario={scenario}
            proposal={proposal}
            selected={snapshot.selectedScenarioId === scenario.id}
            snapshot={snapshot}
            commands={commands}
            snapshotBlocked={snapshotBlocked}
            activePlanId={activePlanId}
            onViewEvidence={onViewEvidence}
          />
        );
      })}
    </div>
  );
}
