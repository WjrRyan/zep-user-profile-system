import {
  researchDataset,
  type ResearchClaimKind,
  type ResearchDataset,
  type ResearchSourceId,
  type ResearchStatement,
} from "../../data/research";

const claimKindLabels: Readonly<Record<ResearchClaimKind, string>> = {
  official_fact: "官方事实",
  product_inference: "产品推断",
  academic_analogy: "学术类比",
  unverified_marketing: "未验证营销",
};

const assessmentLabels = {
  strong: "强",
  partial: "部分",
  absent: "缺失",
  not_disclosed: "未披露",
  not_applicable: "不适用",
} as const;

const categoryLabels = {
  dreaming_product: "Dreaming 产品",
  memory_infrastructure: "记忆基础设施",
  ota_agent: "OTA Agent",
  academic_reference: "学术参照",
} as const;

export interface ResearchPageProps {
  dataset?: ResearchDataset;
}

interface StatementListProps {
  statements: readonly ResearchStatement[];
  label: string;
}

function StatementList({ statements, label }: StatementListProps) {
  return (
    <ul className="research-statements" aria-label={label}>
      {statements.map((statement) => (
        <li
          className="research-statement"
          data-claim-kind={statement.kind}
          key={statement.id}
        >
          <span className="research-statement__kind">
            {claimKindLabels[statement.kind]}
          </span>
          <p>{statement.text}</p>
          <span className="research-statement__confidence">
            置信：{statement.confidence}
          </span>
        </li>
      ))}
    </ul>
  );
}

function sourceMarkers(sourceIds: readonly ResearchSourceId[]) {
  return sourceIds.map((sourceId, index) => (
    <a
      className="research-source-marker"
      href={`#${sourceId}`}
      key={sourceId}
      aria-label={`查看来源 ${sourceId}`}
    >
      [{index + 1}]
    </a>
  ));
}

export function ResearchPage({ dataset = researchDataset }: ResearchPageProps) {
  const entriesById = new Map(dataset.entries.map((entry) => [entry.id, entry]));

  return (
    <section
      aria-labelledby="research-page-title"
      className="research-page"
      data-testid="research-page"
      data-research-offline={String(dataset.meta.runtimeFetch === false)}
    >
      <header className="research-page__masthead">
        <div className="research-page__title-block">
          <h1 id="research-page-title">Research</h1>
          <h2>Dreaming 不是一个协议</h2>
          <p>{dataset.meta.scope}</p>
        </div>
        <blockquote>{dataset.meta.coreConclusion}</blockquote>
        <dl className="research-page__metadata">
          <div>
            <dt>研究快照</dt>
            <dd>{dataset.meta.researchedAt}</dd>
          </div>
          <div>
            <dt>运行时网络</dt>
            <dd>关闭 · 本地数据</dd>
          </div>
        </dl>
      </header>

      <section className="research-legend" aria-labelledby="research-legend-title">
        <h2 id="research-legend-title">先区分证据，再比较能力</h2>
        <ul aria-label="研究陈述类型">
          {(Object.keys(claimKindLabels) as ResearchClaimKind[]).map((kind) => (
            <li data-claim-kind={kind} key={kind}>
              <strong>{claimKindLabels[kind]}</strong>
              <span>{dataset.meta.statementKindGuide[kind]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="research-matrix" aria-labelledby="research-matrix-title">
        <div className="research-section-heading">
          <div>
            <h2 id="research-matrix-title">行业能力矩阵</h2>
            <p>比较机制，不用厂商自报指标做排行榜。</p>
          </div>
          <p>{dataset.comparisonRows.length} 个体系 · {dataset.comparisonDimensions.length} 个维度</p>
        </div>
        <div className="research-table-scroll" tabIndex={0}>
          <table aria-label="Dreaming 行业能力矩阵">
            <thead>
              <tr>
                <th scope="col">体系</th>
                {dataset.comparisonDimensions.map((dimension) => (
                  <th scope="col" key={dimension.id} title={dimension.question}>
                    {dimension.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dataset.comparisonRows.map((row) => {
                const entry = entriesById.get(row.entryId);
                if (entry === undefined) return null;
                const cellsByDimension = new Map(
                  row.cells.map((cell) => [cell.dimensionId, cell]),
                );
                return (
                  <tr key={row.entryId}>
                    <th scope="row">
                      <strong>{entry.organization}</strong>
                      <span>{entry.product}</span>
                    </th>
                    {dataset.comparisonDimensions.map((dimension) => {
                      const cell = cellsByDimension.get(dimension.id);
                      if (cell === undefined) return <td key={dimension.id}>—</td>;
                      return (
                        <td data-assessment={cell.assessment} key={dimension.id}>
                          <strong>{assessmentLabels[cell.assessment]}</strong>
                          <span>{cell.summary}</span>
                          <span className="research-source-markers">
                            {sourceMarkers(cell.sourceIds)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="research-atlas" aria-labelledby="research-atlas-title">
        <div className="research-section-heading">
          <div>
            <h2 id="research-atlas-title">机制图谱</h2>
            <p>同一个隐喻，背后是不同触发、输入、产物与提交边界。</p>
          </div>
        </div>
        <div className="research-entry-list">
          {dataset.entries.map((entry) => (
            <article
              className="research-entry"
              data-entry-id={entry.id}
              key={entry.id}
            >
              <header>
                <span>{categoryLabels[entry.category]}</span>
                <h3>{entry.organization}</h3>
                <p className="research-entry__product">{entry.product}</p>
                <p>{entry.summary}</p>
              </header>
              <dl className="research-mechanics">
                <div><dt>触发</dt><dd>{entry.mechanics.trigger}</dd></div>
                <div><dt>输入</dt><dd>{entry.mechanics.inputs}</dd></div>
                <div><dt>处理</dt><dd>{entry.mechanics.processing}</dd></div>
                <div><dt>产物</dt><dd>{entry.mechanics.output}</dd></div>
                <div><dt>审阅 / 提交</dt><dd>{entry.mechanics.reviewAndCommit}</dd></div>
                <div><dt>时间 / 来源</dt><dd>{entry.mechanics.temporalAndProvenance}</dd></div>
              </dl>
              <StatementList
                statements={entry.statements}
                label={`${entry.product} 研究陈述`}
              />
            </article>
          ))}
        </div>
      </section>

      <section className="research-implications" aria-labelledby="ota-implications-title">
        <div className="research-section-heading">
          <div>
            <h2 id="ota-implications-title">OTA 信任启示</h2>
            <p>研究只负责提供设计依据，交易安全仍由产品协议承担。</p>
          </div>
        </div>
        <StatementList
          statements={dataset.otaDesignImplications}
          label="OTA 设计启示"
        />
      </section>

      <section className="research-boundaries" aria-labelledby="biology-boundary-title">
        <div className="research-section-heading">
          <div>
            <h2 id="biology-boundary-title">生物类比边界</h2>
            <p>睡眠是命名隐喻，不是正确性证明，也不是意识声明。</p>
          </div>
        </div>
        <StatementList statements={dataset.boundaryNotes} label="研究边界" />
      </section>

      <section className="research-sources" aria-labelledby="research-sources-title">
        <div className="research-section-heading">
          <div>
            <h2 id="research-sources-title">来源与访问日期</h2>
            <p>链接仅供人工打开；页面渲染不会请求任何外部资源。</p>
          </div>
        </div>
        <ol aria-label="调研来源">
          {dataset.sources.map((source) => (
            <li data-source-id={source.id} id={source.id} key={source.id}>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.title}
              </a>
              <span>{source.publisher}</span>
              <time dateTime={source.accessedAt}>访问于 {source.accessedAt}</time>
              <p>{source.note}</p>
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}
