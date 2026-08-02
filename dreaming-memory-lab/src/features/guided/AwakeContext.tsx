import type { LabPerspective } from "../../state/labStore";
import type {
  Constraint,
  DreamFixture,
  Episode,
  PlanDay,
} from "../../domain/types";
import { StatusBadge } from "../../components/StatusBadge";

interface AwakeContextProps {
  fixture: DreamFixture;
  perspective: LabPerspective;
  onStartDream: () => void;
}

const episodeLabels: Readonly<Record<string, string>> = {
  osaka_trip_feedback: "大阪反馈：下午需要留白",
  tokyo_trip_created: "创建上海 → 东京 6 日行程",
  travel_party_confirmed: "确认 2 位成人 + 1 名儿童",
  budget_declared: "声明总预算不超过 ¥20,000",
  plan_v3_saved: "保存 Plan V3",
  grandma_joined: "新消息：奶奶加入，同行人数变为 4",
  grandma_knee_discomfort: "新消息：奶奶膝盖不适",
  hotel_capacity_snapshot: "合成酒店容量与价格快照",
  attraction_opening_snapshot: "合成景点营业日历快照",
};

const constraintLabels: Readonly<Record<Constraint["category"], string>> = {
  capacity: "房间容量 ≥ 4 人",
  budget: "总价 ≤ ¥20,000",
  mobility: "每日步行 ≤ 7 km",
  accessibility: "必经路线不得含不可避免楼梯",
  opening_hours: "景点在计划时段必须开放",
  preference: "偏好约束",
};

const softPreferences = [
  "家庭旅行每日主要活动尽量不超过 3 个",
  "尽量保留原酒店与已确认活动",
  "预算相同时优先增加休息留白",
] as const;

function compactDateTime(value: string): string {
  return value.slice(0, 16).replace("T", " ");
}

function episodeTopic(episode: Episode): string {
  const topic = episode.payload.topic;
  return typeof topic === "string"
    ? (episodeLabels[topic] ?? topic)
    : String(episode.id);
}

function isNewTravelerMessage(episode: Episode): boolean {
  const topic = episode.payload.topic;
  return topic === "grandma_joined" || topic === "grandma_knee_discomfort";
}

function DayTimelineItem({ day }: { day: PlanDay }) {
  const hasRisk =
    day.walkingKm > 7 ||
    day.unavoidableStairs ||
    day.activities.some((activity) => activity.openAtScheduledTime === false);

  return (
    <li className="awake-day" data-risk={hasRisk || undefined}>
      <div className="awake-day__index">
        <span>DAY</span>
        <strong>{day.dayNumber}</strong>
      </div>
      <div className="awake-day__body">
        <div>
          <time dateTime={day.date}>{day.date.slice(5)}</time>
          <span>{day.city}</span>
        </div>
        <p>{day.activities.map((activity) => activity.title).join(" · ")}</p>
      </div>
      <div className="awake-day__metrics">
        <strong>{day.walkingKm.toFixed(1)} km</strong>
        <span>{day.unavoidableStairs ? "含不可避免楼梯" : "无必经楼梯"}</span>
      </div>
      {hasRisk ? <StatusBadge tone="risk">待 Dream 校对</StatusBadge> : null}
    </li>
  );
}

export function AwakeContext({
  fixture,
  perspective,
  onStartDream,
}: AwakeContextProps) {
  const plan = fixture.plan;
  const inventoryAsOf = fixture.inventory[0]?.asOf;
  const inventoryExpiresAt = fixture.inventory[0]?.expiresAt;
  const hardConstraints = fixture.constraints.filter((constraint) => constraint.hard);

  return (
    <section className="awake-context" aria-labelledby="awake-plan-title">
      <header className="awake-context__header">
        <div>
          <div className="awake-context__status-line">
            <StatusBadge tone="neutral">AWAKE · 尚未开始 Dream</StatusBadge>
            <span>上海 → 东京 · {plan.durationDays} 日</span>
          </div>
          <h1 id="awake-plan-title">Plan V{plan.version}</h1>
          <p>{plan.label} · 当前保存版本</p>
        </div>
        <dl className="awake-context__summary" aria-label="当前行程摘要">
          <div>
            <dt>当前总价</dt>
            <dd>¥{plan.totalCny.toLocaleString("zh-CN")}</dd>
          </div>
          <div>
            <dt>现有房型</dt>
            <dd>{plan.accommodation.roomCapacity} 人</dd>
          </div>
          <div>
            <dt>事件水位</dt>
            <dd>{fixture.episodes.length} 条 Episode</dd>
          </div>
        </dl>
      </header>

      <div className="awake-context__workspace">
        <aside className="awake-context__rail" aria-labelledby="episode-title">
          <div className="section-heading">
            <div>
              <span>CAPTURED CONTEXT</span>
              <h2 id="episode-title">{fixture.episodes.length} 条 Episode</h2>
            </div>
            <StatusBadge tone="confirm">2 条新消息</StatusBadge>
          </div>
          <ol className="episode-rail">
            {fixture.episodes.map((episode) => (
              <li
                key={episode.id}
                data-new={isNewTravelerMessage(episode) || undefined}
              >
                <span className="episode-rail__dot" aria-hidden="true" />
                <div>
                  <time dateTime={episode.eventTime}>
                    {compactDateTime(episode.eventTime)}
                  </time>
                  <strong>{episodeTopic(episode)}</strong>
                  <small>{episode.type} · Synthetic</small>
                </div>
              </li>
            ))}
          </ol>
        </aside>

        <div className="awake-context__plan">
          <div className="section-heading">
            <div>
              <span>CURRENT ITINERARY</span>
              <h2>V3 行程时间线</h2>
            </div>
            <span>尚未应用新消息</span>
          </div>
          <ol className="awake-days" aria-label="Plan V3 六日行程">
            {plan.days.map((day) => (
              <DayTimelineItem key={day.id} day={day} />
            ))}
          </ol>
        </div>

        <aside className="awake-context__decision">
          <section className="trigger-card" aria-labelledby="trigger-title">
            <div className="section-heading">
              <div>
                <span>TRIGGER CARD</span>
                <h2 id="trigger-title">Dream Trigger</h2>
              </div>
              <StatusBadge tone="verified">Ready</StatusBadge>
            </div>
            <ul>
              <li>9 个新事件</li>
              <li>Plan 发生变化</li>
              <li>当前为手动演示</li>
            </ul>
            <dl>
              <div>
                <dt>Watermark</dt>
                <dd>episode_009</dd>
              </div>
              <div>
                <dt>Cooldown / Lock</dt>
                <dd>Ready · 未锁定</dd>
              </div>
            </dl>
            <p>生产候选触发：事件阈值、空闲窗口、冷却与手动触发。</p>
          </section>

          <section className="constraint-card" aria-labelledby="hard-title">
            <div className="section-heading">
              <div>
                <span>DECLARED GUARDRAILS</span>
                <h2 id="hard-title">硬约束</h2>
              </div>
              <span>{hardConstraints.length} / 5</span>
            </div>
            <ul aria-label="5 条硬约束">
              {hardConstraints.map((constraint) => (
                <li key={constraint.id}>
                  <span aria-hidden="true">✓</span>
                  {constraintLabels[constraint.category]}
                </li>
              ))}
            </ul>
          </section>

          <section className="constraint-card" aria-labelledby="soft-title">
            <div className="section-heading">
              <div>
                <span>PLANNING PREFERENCES</span>
                <h2 id="soft-title">软偏好</h2>
              </div>
            </div>
            <ul>
              {softPreferences.map((preference) => (
                <li key={preference}>{preference}</li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <footer className="awake-context__footer">
        <dl className="snapshot-clock" aria-label="Dream 固定快照">
          <div>
            <dt>Fixed clock</dt>
            <dd>
              <time dateTime={fixture.fixedClock}>
                {compactDateTime(fixture.fixedClock)}
              </time>
              <small>{fixture.timezone}</small>
            </dd>
          </div>
          <div>
            <dt>Inventory as of</dt>
            <dd>
              {inventoryAsOf ? compactDateTime(inventoryAsOf) : "—"}
              <small>Synthetic Data</small>
            </dd>
          </div>
          <div>
            <dt>Valid until</dt>
            <dd>
              <time dateTime={inventoryExpiresAt}>
                {inventoryExpiresAt ? compactDateTime(inventoryExpiresAt) : "—"}
              </time>
              <small>接受后仍须刷新</small>
            </dd>
          </div>
        </dl>

        {perspective === "engineer" ? (
          <div className="engineer-manifest" role="note">
            <span>ENGINEERING TRACE</span>
            <code>{fixture.id}</code>
            <code>seed: {fixture.seed}</code>
            <code>snapshot: frozen-on-start</code>
          </div>
        ) : null}

        <div className="awake-context__start">
          <p>只读沙盒 · 零外部写权限 · 可取消与重放</p>
          <button className="primary-action" type="button" onClick={onStartDream}>
            Start Dream
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M7 4.5 14 10l-7 5.5z" />
            </svg>
          </button>
        </div>
      </footer>
    </section>
  );
}
