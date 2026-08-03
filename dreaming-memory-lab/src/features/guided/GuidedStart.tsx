import { StatusBadge } from "../../components/StatusBadge";

interface GuidedStartProps {
  onStart: () => void;
}

const resultMetrics = [
  { value: "3", label: "昨夜发现的风险" },
  { value: "2", label: "可安全审核的分支" },
  { value: "0", label: "外部操作" },
] as const;

export function GuidedStart({ onStart }: GuidedStartProps) {
  return (
    <section className="guided-start" aria-labelledby="guided-start-title">
      <div className="guided-start__story">
        <StatusBadge tone="neutral">上海 → 东京 · 6 日家庭旅行</StatusBadge>
        <p className="guided-start__edition">DREAM RUN / 2026.09.01</p>
        <h1 id="guided-start-title">
          摘要记住发生了什么。
          <br />
          Dreaming 发现接下来会出什么问题。
        </h1>
        <p className="guided-start__lead">
          奶奶临时加入、膝盖不适。Plan V3 仍在沿用三人房、11.8 km
          步行日与周二闭馆景点。让 Agent 在离线沙盒里先做完证据校对和分支推演。
        </p>

        <dl className="guided-start__metrics" aria-label="昨夜 Dream 结果">
          {resultMetrics.map((metric) => (
            <div key={metric.label}>
              <dt>{metric.label}</dt>
              <dd>
                <strong>{metric.value}</strong>
              </dd>
            </div>
          ))}
        </dl>

        <div className="comparison-strip" aria-label="摘要与 Dreaming 对照">
          <article>
            <span>SUMMARY</span>
            <h2>复述消息</h2>
            <p>“奶奶加入，膝盖不适。”</p>
          </article>
          <span className="comparison-strip__divider" aria-hidden="true">
            VS
          </span>
          <article>
            <span>DREAMING</span>
            <h2>改变下一步</h2>
            <p>更新约束 → 检查旧计划 → 模拟 2 个安全分支 → 提交审核</p>
          </article>
        </div>

        <div className="guided-start__actions">
          <button className="primary-action" type="button" onClick={onStart}>
            开始 5 分钟演示
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 10h11m-4-4 4 4-4 4" />
            </svg>
          </button>
          <span>下一步 · 查看 Agent 入梦前的清醒上下文</span>
        </div>
      </div>

      <figure className="guided-start__visual">
        <img
          src="/assets/tokyo-memory-atlas.png"
          alt="东京旅行记忆与行程证据图谱"
          width={1672}
          height={941}
          decoding="async"
          fetchPriority="high"
        />
        <figcaption>
          <span>Tokyo Memory Atlas</span>
          <span>9 Episodes → 2 Safe Proposals</span>
        </figcaption>
      </figure>
    </section>
  );
}
