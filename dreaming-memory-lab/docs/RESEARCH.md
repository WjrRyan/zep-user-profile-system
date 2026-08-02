# Dreaming 记忆系统行业与学术调研

> **Status:** 研究快照；2026-08-02 已重新访问关键一级资料。厂商能力与页面可能快速变化，公开发布前仍应重新核链。<br>
> **Audience:** AI 产品经理、记忆/Agent 研发、评测、安全与战略团队。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** “Dreaming”及相邻的后台记忆整合、离线计算、时序记忆、OTA Agent 产品信号与评测方法。<br>
> **Decisions:** 将资料严格分为官方事实、产品推断、学术类比和未验证前沿；不把相同术语当作相同协议。<br>
> **Acceptance criteria:** 每项关键结论可定位到直接一级 URL；推断和类比均显式标注；没有把厂商营销声明写成独立实证。<br>
> **Non-goals:** 厂商采购排名、法律意见、神经科学意识论、对未公开系统的逆向猜测。<br>
> **Evidence/links:** 本文末尾的直接来源；产品化映射见 [DESIGN_RATIONALE.md](DESIGN_RATIONALE.md)，技术实现见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 1. 结论先行

**Dreaming 不是业界协议。** 截至本研究快照，没有一个被这些厂商共同采用的对象模型、阶段、API、合规语义或互操作标准。不同产品用它指代后台综合、跨会话反思、离线推理、记忆晋升或“睡眠时计算”等不同机制。因此本项目的 4 个产品宏阶段和 11 个引擎阶段是 Demo 自己的可审计设计，不应冠以“行业标准流程”。

较稳定的共同设计模式是：

1. 与实时对话解耦，在空闲或后台窗口读取历史。
2. 生成新的结构化总结、推断、关系或候选记忆，而非只检索旧文本。
3. 保存 provenance、时间与作用域，避免旧信息无条件覆盖新信息。
4. 对持久写入设置人工确认、策略门或独立输出区。
5. 将昂贵/非紧急推理从前台延迟预算中移出。

OTA 场景把这些问题放大：同行人、无障碍需求和预算会变化，价格与营业时间会过期，而一个“看起来合理”的计划可能仍无法入住或根本闭馆。真正有价值的 Dreaming 必须同时处理记忆、时间、约束和行动权限。

## 2. 证据等级

| 等级 | 本文含义 | 可以支持 | 不能支持 |
|---|---|---|---|
| A 官方事实 | 官方文档/产品公告明确描述的能力或政策 | “该厂商公开声称/提供某机制” | 独立效果、普遍可用性、生产可靠性 |
| B 产品推断 | 从多项官方事实推导出的设计判断 | 本 Demo 的功能取舍和风险假设 | 厂商内部实现细节、行业共识 |
| C 学术类比 | 同行评议论文或预印本中的相关架构/评测 | 设计灵感、测试维度、边界条件 | 直接证明 OTA 产品安全或类脑真实性 |
| D 未验证前沿 | 研究预览、实验功能或单方前沿叙事 | 值得验证的方向 | 稳定 SLA、标准、成熟实践 |

以下“官方事实”均指**官方来源中的产品自述**，不是本项目独立复现实验的结论。

## 3. 业界系统对比

| 系统 | 官方资料中的机制 | 本项目可借鉴 | 证据等级与限制 |
|---|---|---|---|
| OpenAI ChatGPT Memory Dreaming | 后台综合记忆，目标是提升新鲜度、连续性和相关性；用户可查看/管理记忆摘要 | 醒来报告、可审阅记忆变化、把后台整合与当前对话分离 | A/D：2026 新能力，快速演化；不是公开行业协议 |
| Anthropic managed-agent dreams | 读取输入 memory store 与历史 sessions，产出独立 output store；输入不被直接改写，可审阅/丢弃 | 输入快照只读、候选输出隔离、人工 promotion | A/D：research preview，API 和可用性可能变化 |
| Letta sleep-time compute | 将主 Agent 与后台 sleep-time Agent 分离，在离线/空闲时更新记忆或预计算 | 前台响应与后台综合分离、低优先级计算窗口 | A/C：概念和工程模式有参考价值，不证明 OTA 正确性 |
| Honcho Dreaming | 实验性 deduction/induction；支持阈值、冷却、空闲调度及并发限制 | Trigger Card、watermark、cooldown、单 run 锁 | A/D：实验功能，术语与其他厂商并不等价 |
| OpenClaw Dreaming | light / REM / deep 分层；持久写入集中在 deep；强调 provenance/taint gate 与 Dream Diary | 分层成本、写入门、可审计日记 | D：前沿实现叙事，不可当作行业成熟基线 |
| Zep Graphiti | Episode 构建时序知识图谱，保留来源，并用双时间/失效处理变化事实 | Episode/Claim/SourceRef、valid-time 与 transaction-time、历史不覆盖当前 | A/C：是时序记忆邻近技术，不等于 Dreaming |
| LangMem | 支持热路径和后台提取、合并、更新记忆 | 将实时提取与后台 consolidation 分工 | A：开发框架模式；质量依赖应用 schema 与策略 |
| Mem0 | 2026 公开主路径强调 single-pass ADD-only 与 temporal retrieval；`expiration_date` 到期后从列表式读取隐藏记录，但不删除 | 固定版本解读；将“过期不可用”“置信衰减”“用户删除”分开 | A/D：仓库算法与 2025 论文不同；官方 benchmark 不作独立排名 |

### 直接来源

- OpenAI，[Introducing memory dreaming in ChatGPT](https://openai.com/index/chatgpt-memory-dreaming/)；[Memory FAQ](https://help.openai.com/en/articles/8590148-memory-faq)。
- Anthropic，[Dreams for managed agents](https://platform.claude.com/docs/en/managed-agents/dreams)。
- Letta，[Sleep-time compute](https://www.letta.com/blog/sleep-time-compute/)。
- Honcho，[Advanced: Dreaming](https://honcho.dev/docs/v3/documentation/features/advanced/dreaming)。
- OpenClaw，[Dreaming](https://docs.openclaw.ai/concepts/dreaming)。
- Zep，[Graphiti overview](https://help.getzep.com/graphiti/getting-started/overview)。
- LangChain，[LangMem documentation](https://langchain-ai.github.io/langmem/)。
- Mem0，[当前公开仓库](https://github.com/mem0ai/mem0)；[Memory expiration](https://docs.mem0.ai/platform/features/memory-expiration)。

以上页面已于 2026-08-02 重新访问。引用是短摘要，没有复制厂商长段原文。

两个对本 Demo 很关键、但容易在二手材料中被省略的边界也已核实：Anthropic Dreams 的输入 store 不会被修改，但 `failed` / `canceled` job 的独立输出 store 可能保留部分内容，因此产品层仍应默认丢弃非 completed 输出；OpenAI 的 Dreaming 页面描述的是 ChatGPT 消费产品的后台记忆综合与可审阅摘要，不是公开的 OTA 交易协议。

## 4. OTA Agent 产品信号

### 官方事实

- Booking.com 隐私声明描述 AI Memories 可记住旅行风格、预算和具体需求，并提供查看、管理、删除及撤回同意入口。它同时提醒无障碍和同行者信息可能较敏感。[Booking.com Privacy Statement](https://www.booking.com/content/privacy.html)
- Expedia 2024 年官方发布把 Romie 描述为可加入群聊、理解偏好并协助规划、购物、预订和旅中变化的旅行助手。[Expedia Spring 2024 Product Release](https://www.expedia.com/newsroom/spring-product-release-2024/)
- Trip.com 2025 年官方发布的 Trip.Planner 强调基于旅行风格、实时可用性和可编辑行程的推荐，并提到 elderly-friendly 等风格。[Trip.com Trip.Planner announcement](https://www.trip.com/newsroom/trip-com-launches-trip-planner-smart-itineraries-tailored-to-your-travel-style-with-real-time-recommendations/)
- Google 2025 年官方文章描述 Travel Canvas 可结合计划历史、Search/Maps 信息和取舍进行规划，部分预订动作通过合作伙伴连接，能力范围仍按产品发布节奏变化。[Google Travel Canvas](https://blog.google/products-and-platforms/products/search/agentic-plans-booking-travel-canvas-ai-mode/)

### 产品推断

1. **跨会话个性化正在进入旅行产品，但“记得”不等于“可执行”。** 偏好记忆必须和实时库存、价格、容量与营业信息分开验证。
2. **同一用户的偏好具有上下文性。** 家庭出行、商务独行和照护长辈不能共享一个无作用域的“节奏偏好”。
3. **计划生成与交易执行必须分层。** 官方产品可能覆盖购物或预订，但本 Demo 为了可审计性，明确停在本地 Draft。
4. **同行者和无障碍数据需要更窄作用域。** “奶奶膝盖不适”服务于当前旅行硬约束，不应被泛化成长期健康画像。

这些推断是本项目设计判断，不代表上述公司采用了相同架构。

## 5. 学术邻近证据

| 研究 | 可靠借鉴 | 不应外推 |
|---|---|---|
| Generative Agents | 观察—反思—计划说明“跨事件抽象”可以改变后续行为 | 不证明模型在做类人的梦，也不保证交易正确性 |
| Sleep-time Compute | 非交互阶段预计算可把部分成本移出实时路径 | 论文基准不等于 OTA 库存、约束和权限验证 |
| LoCoMo | 长对话记忆需要跨会话、时间与因果推理 | 基准分数不代表能安全更新计划 |
| LongMemEval | 可将抽取、多会话推理、时间推理、知识更新与拒答拆开评测 | 不能替代本项目 golden oracle 和安全 E2E |
| 双时间数据库 | valid time 与 transaction time 分开，可同时回答“何时为真”和“何时被系统知道” | 数据库理论不能自动解决来源质量与推断权限 |

直接来源：

- Park 等，[Generative Agents: Interactive Simulacra of Human Behavior](https://arxiv.org/abs/2304.03442)。
- Snell 等，[Sleep-time Compute](https://arxiv.org/abs/2504.13171)。
- Maharana 等，[LoCoMo: Evaluating Very Long-term Conversational Memory of LLM Agents](https://aclanthology.org/2024.acl-long.747/)。
- Wu 等，[LongMemEval](https://arxiv.org/abs/2410.10813)。
- Snodgrass 与 Ahn，[A Taxonomy of Time in Databases](https://doi.org/10.1145/318898.318921)。

论文链接访问日期为 2026-08-02。预印本与同行评议状态应分别理解；本文只做架构/评测类比。

## 6. 对本 Demo 的明确映射

| 观察 | 设计决定 | 验证方式 |
|---|---|---|
| 后台综合与前台对话解耦 | Dream Run 冻结 manifest，UI 回放与确定性 `durationUnits` 分离 | 重放签名、并发新事件测试 |
| 输入记忆不应被推断直接污染 | Candidate Memory quarantine，计划和记忆分开审核 | 未确认候选不进入 claims/ranking |
| 事实会变化且来源不同 | EvidenceAnchor + SourceRef + current/stale/expired + 双时间 | premise closure 与 expiry 测试 |
| OTA 方案必须受硬约束 | 确定性 simulator/critic 掌握人数、预算、价格、容量、开放日 | 两个 Scenario 均为零硬冲突 |
| 生成模型可能带来解释价值和新风险 | sidecar 只提议受限软候选，schema/字节/证据/用途多重验证 | Adapter contract 和失败关闭 |
| 持久写入必须可审核 | ReviewReady 后才 CAS commit；Undo 追加事件 | plan content 恢复、audit 前进 |

## 7. 未验证前沿与研究问题

以下是值得试验、但本 Demo 不声称已解决的方向：

- 梦境调度是否应由事件阈值、价值预测、风险或成本共同决定。
- 长期运行中，candidate confirmation 是否显著减少错误个性化，而不会造成审阅疲劳。
- 跨旅行的作用域学习如何在隐私、可解释性和召回之间取舍。
- 多 Agent 是否需要共享 Dream ledger，还是只共享经过策略晋升的 claims。
- 背景推理带来的总体 token/能耗是否值得其前台收益。
- 对 OTA 动态事实，何时应仅提示“需刷新”，何时允许自动刷新；后者需要新的外部权限与数据合同。

这些问题应通过预注册实验、对照组、错误分析和用户研究回答，而不是从“Dreaming”一词本身推导。

## 8. 研究验收与发布刷新

- 一级 URL 可直接打开，标题、发布日期/版本和能力范围与本文一致。
- OpenAI、Anthropic、Honcho、OpenClaw 等快速变化页面在外部演示前重新访问。
- 明确标记研究预览、实验功能和预印本。
- OTA 官方公告只用于证明产品方向，不用于宣称方案正确率。
- GDPR 可作为产品隐私设计参考的原始法律文本，但本项目不提供法律意见：[Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj)。
- 若来源失效，保留访问日期与本地研究摘要，但不得用失效链接继续声称当前能力。
