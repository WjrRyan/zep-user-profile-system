# Dreaming Memory Lab：OTA 旅行 Agent 完整设计规格

> 状态：Approved for implementation
>
> 日期：2026-08-01
>
> 面向：AI 产品经理、AI 应用研发、算法与平台研发、体验与安全团队
>
> 实现边界：默认完全离线运行；预留显式启用的真实 LLM Adapter
>
> 演示范围：合成 OTA 数据，不连接真实库存，不执行预订、支付、改签或消息发送

## 1. 执行摘要

Dreaming Memory Lab 是一套面向 OTA 旅行 Agent 的“离线记忆整理与受控行程模拟”演示系统。

用户清醒交互期间，Agent 只快速记录带来源的旅行事件。进入 Dreaming 后，系统冻结快照、回放事件、提取候选事实与约束、处理时间和情境冲突，再在零外部写权限的沙盒中模拟多个行程分支。醒来后，系统以证据、差异、风险与版本的形式提交建议，由用户确认后才生成新的行程草案。

它不是：

- 聊天摘要换皮；
- 模仿人脑意识或宣称 Agent 具有主观梦境；
- 把模型想象写成真实经历；
- 自动代替用户完成交易；
- 用一条笼统的“置信度”掩盖来源质量和事实时效。

产品的核心表达是：

> LLM 可以帮助 Agent 做梦，但证据、时间、约束和人的决定负责让它安全地醒来。

## 2. 已批准的关键决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 产品路线 | 证据图谱 + 确定性分支模拟器 | 比摘要更有区分度，同时可解释、可复现、可撤销 |
| 用户表达层 | 保留“醒来报告” | 让非技术角色也能理解 Dreaming 的价值 |
| 多 Agent 世界模型 | 不进入 P0 | 演示张力强，但难验证、难校准，离线桩容易显得像预演 |
| 默认运行模式 | 本地确定性模拟器 | 安装后运行时零网络依赖，相同输入产生相同输出 |
| 真实模型 | 可选 Adapter + 本地 sidecar | 密钥不进入浏览器，模型不掌握业务真相或执行权 |
| 写入模型 | Proposal / Review / Commit | Dreaming 不静默修改记忆或行程 |
| 事实模型 | 事件溯源、追加与 supersede | 保留历史、来源、有效时间和回滚能力 |
| 演示数据 | 明确标注的合成 OTA 快照 | 避免把价格、库存和营业时间误解为实时信息 |

## 3. 研究结论与行业定位

“Dreaming”不是统一协议，而是行业对后台记忆综合、反思、冲突处理和记忆晋升等不同机制的共同隐喻。

| 体系 | 可借鉴机制 | 本项目的采用方式 |
|---|---|---|
| OpenAI ChatGPT Memory Dreaming | 后台综合聊天历史、保持记忆新鲜度与连续性、用户可审阅记忆摘要 | 醒来报告、时间推进、可查看和纠正 |
| Anthropic Managed Agents Dreams | 输入记忆不修改，生成独立输出 store，可审阅、采用或丢弃 | Draft store、人工审核、apply / discard / rollback |
| Letta Dreaming / sleep-time compute | primary agent 与后台 reflection 分离，离线整理持续经验 | Online capture 与 offline dreaming 双路径 |
| Honcho Dreaming | deduction 处理结论和矛盾，induction 从多证据形成模式 | 候选 Claim 与 Observation 分层，模式必须有多条来源 |
| OpenClaw Dreaming | light / REM / deep 分阶段，只有深层阶段晋升长期记忆 | staged pipeline、promotion gate、Dream Diary |
| Zep / Graphiti | 时序知识图、episode provenance、旧事实失效但不抹除历史 | 双时态、SourceRef、supersedes 和依赖失效 |
| LangMem / LangGraph | 后台 reflection、语义/情景/程序记忆、可更新与合并 | 记忆类型分层、可替换 Adapter |
| Mem0 | temporal enrichment、检索软衰减、实体增强 | TTL 与软降权分离，P0 不先建完整知识图 |

对于 OTA，长期记忆真正的价值不是“多收集用户信息”，而是：

1. 让跨数周或数月的旅行计划不必每次从零开始；
2. 区分稳定偏好、单次意图、同行者约束和易变外部事实；
3. 在新信息与旧计划冲突时主动求证；
4. 把建议的原因、来源和取舍呈现给用户；
5. 保留最终交易的人类确认边界。

## 4. 目标用户与 JTBD

### 4.1 旅行者

- 当同行人、预算和计划不断变化时，希望 Agent 自动发现遗漏与冲突，不再重复说明全部背景。
- 在采纳方案前，希望看到改了什么、为什么改、依据是否仍有效，并能随时撤销。
- 希望长期偏好与“这次旅行的例外”可以同时成立。

### 4.2 AI 产品经理与团队

- 在三分钟内理解 Dreaming 相比摘要、RAG 和普通规划器新增的用户价值。
- 看见触发、记忆晋升、信任控制、指标与产品边界。
- 能用一个完整故事向业务、技术和安全团队演示。

### 4.3 技术研发团队

- 从源事件一路追到 Claim、Conflict、Scenario 和 Proposal。
- 用固定快照、时钟、种子和规则版本稳定复现。
- 清楚知道 LLM 可以做什么、确定性业务内核必须做什么。

### 4.4 人工审核者

- P0 Guided UI 可接受行程草案、单独确认 Candidate Memory，并分别 Undo；编辑、拒绝、稍后处理和删除保留为协议扩展，不显示假成功。
- 当高风险冲突未解决时，阻止系统擅自猜测。

## 5. 产品目标、非目标与指标

### 5.1 P0 目标

- 用一个 4–6 分钟故事证明 Dreaming 不是摘要。
- 默认断网也能完成端到端演示。
- 100% Proposal 可追到来源、时间状态和行程差异。
- 接受建议只创建新草案；Undo 能恢复原版本的 Plan Content Signature，同时保留新的 Audit Signature。
- PM 与研发可在同一界面切换用户视角和工程视角。
- 提供研究、PRD、架构、评测和 Demo Script 等完整项目文档。

### 5.2 非目标

- 实时航司、酒店、地图、天气、签证或景点 API。
- 自动下单、付款、改签、取消或外部通知。
- 多用户协同、云账号和生产级权限系统。
- 通用开放域聊天。
- 用行为推断静默覆盖用户明确表达。
- 把合成场景或模拟结果保存为用户真实经历。

### 5.3 北极星与护栏

生产化北极星建议为：

> 30 天内，回访 Dreaming 用户借助记忆形成“已确认且满足硬约束的可预订 shortlist”的比例。

Demo 评价指标：

- Dream Run 在断网条件下 20/20 次成功；
- 相同快照、时钟和种子的 Dream Output Signature 完全一致；
- 黄金场景中的 3 个预期问题全部发现；
- 至少生成 2 个零硬约束违反的分支；
- 100% 建议包含来源、时间状态、置信类别和计划 diff；
- 两次交互内到达原始证据；
- 接受和 Undo 均不超过三次交互；
- 200 条以内事件的本地 Dream Run P95 小于 1.5 秒；
- 真实 Adapter 失败时不产生部分提交或状态丢失。

## 6. 核心演示故事

### 6.1 固定场景

- 行程：上海 → 东京，6 日；
- 当前版本：Plan V3；
- 原同行人：两位成人 + 一名 6 岁儿童；
- 新信息：奶奶加入、膝盖不适；
- 总预算：不超过人民币 20,000 元；
- 数据：合成酒店、景点、价格和营业日历；
- 固定系统时间：2026-09-01 21:30 Asia/Shanghai，出发前两周；
- Dream 模式：Local Deterministic。

黄金 fixture 真值：

| 项目 | V3 | 极简变更 | 舒适优先 |
|---|---:|---:|---:|
| 总价 | ¥18,250 | ¥18,870 | ¥19,330 |
| Day 2 步行 | 11.8 km | 6.4 km | 4.1 km |
| 房间容量 | 3 人 | 4 人 | 4 人 |
| 不可避免楼梯 | 有 | 无 | 无 |
| 计划时段闭馆 | 1 处 | 0 | 0 |
| 硬约束违反 | 3 | 0 | 0 |

硬约束：

- 入住容量大于等于 4 人；
- 总价小于等于 20,000 元；
- 每日计划步行小于等于 7 公里；
- 奶奶参与的必经路线不得含不可避免楼梯；
- 景点必须在计划时段开放。

软偏好：

- 家庭旅行尽量把每日主要活动控制在 3 个以内；
- 尽量保留原酒店和已确认活动；
- 降低换乘和临时变更；
- 预算相同时优先增加休息留白。

合成 InventorySnapshot：

- asOf：2026-09-01 20:00 Asia/Shanghai；
- expiresAt：2026-09-02 20:00 Asia/Shanghai；
- 在 Dream Run 固定时钟下有效；
- 即使用户接受 Proposal，也只生成草案，进入真实预订流程前仍必须刷新。

九条 Episode 基线：

1. 2025 大阪旅行后的“安排太满，下午需要留白”反馈；
2. 2026 东京旅行意图创建；
3. 原始同行人确认为两位成人和一名儿童；
4. 总预算明确为 20,000 元；
5. Plan V3 保存事件；
6. 用户补充奶奶加入；
7. 用户补充奶奶膝盖不适；
8. 合成酒店容量与价格快照；
9. 合成景点营业日历快照。

### 6.2 已埋入的三个冲突

1. V3 酒店房型最多入住 3 人；
2. Day 2 步行 11.8 公里且含多段楼梯；
3. 合成景点“湾岸数字艺术馆”在计划到访的周二闭馆。

### 6.3 Dream 输出

运行过程：

9 Episodes → 12 Claims → 3 Conflicts → 3 Hypotheses → 2 Feasible Scenarios → 2 Proposals

除行程冲突外，系统还会形成一条不自动晋升的 Candidate Memory：

- 候选模式：“家庭或长辈同行时，用户更偏好低步行强度与行程留白”；
- 支持证据：过去大阪旅行的“安排太满”反馈 + 本次“奶奶膝盖不适”明确约束；
- 反证：数据模型保留 `counterEvidenceAnchors`，但当前黄金 fixture 为 `[]`；没有闭合到 EvidenceAnchor 的反例时必须明确空缺，不能虚构“商务独行”记录；
- 作用域：family-trip context；
- 状态：needs_confirmation；
- 处理：仅在用户确认后进入 Semantic Memory；未确认时不参与分支校验、评分或排序，只在独立“记忆变化”区域展示。

分支一：极简变更

- 更换家庭房；
- 交换景点日期；
- 增加两段出租车；
- 预算增加约 620 元；
- 步行降至约 6.4 公里；
- 硬约束违反为 0。

分支二：舒适优先

- 更换无障碍友好酒店；
- 重排行程与休息节点；
- 增加接驳；
- 预算增加约 1,080 元；
- 步行降至约 4.1 公里；
- 硬约束违反为 0。

用户接受“舒适优先”后只生成 Plan V4 Draft。Undo 追加反向事件并恢复 V3 的 Plan Content Signature；审核账本继续保留这次接受与撤销记录，因此 Audit Signature 会继续前进。

### 6.4 5 分钟 Guided Demo

全程使用唯一入口“开始 5 分钟演示”，顶部显示 1/5 进度、预计时间和“下一步”，不要求演示者在导航间寻找页面。

1. 0:00–0:30，结果钩子
   - 昨夜发现 3 个风险；
   - 形成 2 个安全分支；
   - 0 次外部操作；
   - 15 秒对照：摘要只会复述“奶奶加入、膝盖不适”，Dreaming 会更新约束、检查旧计划、模拟分支并提交可审核草案。

2. 0:30–1:05，Awake Context
   - 展示 Plan V3、九条 Episode、新消息和 Trigger Card；
   - Trigger Card 显示“9 个新事件 / Plan 发生变化 / 当前为手动演示”；
   - 说明生产候选触发包括事件阈值、空闲窗口、冷却和手动触发。

3. 1:05–1:45，Dream Run
   - Product View 只显示四个宏阶段：回忆 Recall → 校对 Reconcile → 推演 Imagine → 醒来 Wake；
   - Engineer Drawer 展开 Freeze 至 Wake 的十一阶段；
   - 内核记录确定性的 `durationUnits`，UI 用每阶段 110 ms 的可跳过回放呈现阶段轨迹；两者都不是 wall-clock 性能指标。

4. 1:45–3:30，Wake Report & Compare
   - 展示三个冲突、两个方案和独立 Candidate Memory；
   - 比较预算、步行、换乘、扰动程度和硬约束；
   - 打开一条 `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef` 证据链；它只证明 V3 基线风险，不把假设分支库存冒充事实；
   - Evidence 以抽屉呈现，不离开当前故事步骤。

5. 3:30–5:00，Review & Versions
   - 接受舒适分支，形成 V4 Draft，不产生预订；
   - 将 Candidate Memory 确认为仅适用于 family-trip 的 Semantic Memory；该动作与行程接受使用两个独立审核记录；
   - Undo 恢复 V3 的 Plan Content Signature；
   - 单独 Undo 记忆确认，证明 Memory 与 Plan 可分别撤销；
   - Audit Signature 继续前进并保留接受/撤销记录；
   - 工程重放得到相同 Dream Output Signature；
   - 最终状态卡显示“3 个风险已发现 / 2 个可行方案 / 0 次外部操作”。

最终固定文案：

> V4 草案已被安全验证；未发生预订或外部写入。Undo 恢复了 V3 的 Plan Content，Audit 仍完整保留。

## 7. 信息架构与界面设计

### 7.1 顶层导航

P0 顶层只保留三项：

1. Guided Demo：五步主故事；
2. Lab：Run / Evidence / Versions / Evaluations 的深度工作台；
3. Research：厂商、学术和 OTA 产品调研。

Guided Demo 内不跳转到独立 Evidence 页面。Evidence 和 Engineering Trace 均以抽屉展开，保留当前步骤、选中冲突和方案上下文。

### 7.2 角色模型

- Demo Operator：AI PM、售前或团队讲解者，控制五步演示；
- Decision View：模拟旅行者审阅记忆和行程草案；
- Engineering Trace：同一个 DreamRun 的诊断透镜。

界面文案固定为“同一场梦，两种视角”。切换视角不得重置 Guided Step、选中分支、打开的证据或 Run 状态。

### 7.3 双视角

Product View：

- 醒来报告；
- 方案对比；
- “为什么适合这次旅行”；
- 需要用户确认的记忆；
- P0 公开接受、独立记忆确认与两类 Undo；编辑、拒绝、稍后处理以禁用态标记为协议扩展。

Engineer View：

- DreamRun manifest；
- 每阶段输入输出；
- snapshot / rules / schema / adapter 版本；
- evidence dependency；
- canonical state hash；
- schema errors、expired facts 和 Adapter warnings。

两种视角访问同一份状态，不复制业务逻辑。

### 7.4 主界面布局

桌面端采用三栏工作台：

- 左栏：旅行身份、Plan 版本、事件时间线；
- 中栏：Dream pipeline、证据图谱、行程 diff；
- 右栏：冲突影响、方案指标、审核动作。

移动端降级为：

- 顶部旅行摘要；
- 阶段进度；
- 纵向卡片；
- 底部固定审核操作。

### 7.5 视觉语言

系统以“清醒 / 梦境”作为明暗状态变化，而非装饰性霓虹界面：

- 清醒层：暖纸色 #F6F1E8、墨色 #11161D；
- Dream Run：夜色 #18212B；
- 已验证：青绿；
- 冲突与风险：珊瑚；
- 需确认：金色；
- 模拟和假设：紫色。

编辑部式标题、细线、直接标注、证据卡、时间线和工程 cockpit 共同组成视觉系统。所有状态除颜色外必须同时有文字或图标标签。

状态语法：

| 状态 | 视觉 | 必备文案 |
|---|---|---|
| Awake / idle | 暖纸色 | 当前 V3、尚未开始 Dream |
| Dreaming / running | 夜色与阶段轨迹 | 确定性 durationUnits、回放动画可跳过 |
| Wake / needs review | 明亮报告、金色确认 | 草案尚未写入 |
| Accepted / V4 Draft | 青绿 | 已验证草案、未预订 |
| Undone | 回到 V3、审计轨迹继续 | Plan 已恢复，Audit 已保留 |
| Failed / stale | 珊瑚警告 | 原因、安全恢复动作 |

对象语法：

- 已证实事实：实线边框；
- 用户声明：实线 + 声明标签；
- 模型推断：虚线边框；
- Candidate Memory：金色虚线 + 待确认；
- Scenario / Simulation：紫色边框 + Hypothetical；
- 过期外部事实：灰化 + 需刷新；
- 证据链：中性灰连线，不用状态色连线。

视觉验收至少输出 1440×900 的 Awake、Running、Wake、Accepted、Undone、Failed 六张桌面截图，以及 390×844 的 Guided Demo 移动截图。

## 8. 功能需求与验收

### FR-01 固定演示数据与协议 Reset

- 应用首次进入时自动加载固定东京黄金场景；
- P0 Guided UI 不公开 Reset 按钮；领域 `resetDemo` 命令只用于测试与损坏状态恢复，在同一个 synthetic `demoSessionId` 下终止活动 run、递增 mutation epoch，并清除本地 projection、运行缓存与持久化状态；
- 始终显示“合成数据，不代表实时价格或库存”。

验收：首次加载与领域 Reset 后的 Plan Content Signature 均与基线 fixture 一致；不得把 Reset 写成 P0 可点击主路径。

### FR-02 清醒工作台

- 展示 Plan V3、同行人、预算、日程和事件；
- 新消息以未处理 Episode 标识；
- 区分全局偏好、旅行级约束、同行者需求和外部快照。
- 展示 Trigger Card：manual / idle / episode_threshold / plan_changed / post_trip、episode watermark、cooldown 与并发锁状态；
- Dream 运行期间到达新 Episode 时，不污染冻结快照；当前 Run 标记 new_events_pending，完成后提示基于新 watermark 重跑。

验收：用户可以从任一约束定位到来源 Episode。

### FR-03 Dream Run

- 领域协议与单元测试覆盖启动、取消和确定性重放；P0 Guided UI 只公开启动与“跳过回放并查看醒来报告”，不公开 Cancel / Replay；
- Product View 展示 Recall / Reconcile / Imagine / Wake 四个宏阶段，Engineer View 展示 Freeze 至 Wake 的十一阶段；
- 展示固定时钟、种子、规则和 Adapter；
- 每阶段输出对象计数、警告与确定性的 `durationUnits`。
- `durationUnits` 与演示动画分离；P0 动画每阶段 110 ms，支持 reduced motion 与跳过，但不作为性能数据；

验收：同一 manifest 重放产生一致 Dream Output Signature。

### FR-04 冲突和时间审计

- 检测容量、时间、营业、预算、步行等冲突；
- 明确区分 duplicate、historical、contextual、unresolved；
- 过期外部事实显示“需刷新”，不能继续标记为当前可用。
- Proposal 必须记录 requiredPremiseIds 和 earliestPremiseExpiry；必要动态前提不是 current 时，Scenario 只能是 needs_refresh / planning_only，不能标记 feasible、零硬冲突或允许 accept。

验收：三个黄金冲突全部发现且来源完整。

### FR-05 受控分支模拟

- 在只读沙盒中应用 plan patches；
- 计算预算、步行、换乘、扰动程度和硬约束违反；
- 先淘汰硬约束失败分支，再进行稳定排序；
- 所有分支明确标注 Hypothetical。
- 每张方案卡重复显示 Synthetic Data、asOf、expiresAt 和“未预订”，避免脱离总览后被误认为实时结果。

验收：生成至少两个可行分支，且模拟对象无法进入事实命名空间。

### FR-06 醒来报告

- 展示新发现、已更新/过期信息和待确认推断；
- 展示一条带支持证据、反证槽位、作用域和确认动作的 Candidate Memory；当前无反证 anchor 时明确显示空状态，不制造反例；
- 用通俗语言解释变化；
- 每个结论可打开 Evidence Drawer。

验收：非技术评审者能在三分钟内说出 Dreaming 与摘要的差异。

### FR-07 审核与提交

- P0 Guided UI 支持 accept；edit、reject、later 只作为禁用的协议扩展展示；
- 候选偏好必须单独确认，且 P0 提供独立 Undo；
- 接受前展示 diff、证据和时效警告；
- 编辑后的 patch 重新进行确定性校验。
- Proposal 携带 dreamRunId、basePlanVersionId、inputSnapshotSignature、requiredPremiseIds 和 validationSignature；
- Commit 使用 compare-and-swap：只有当前 Plan head、快照签名和必要动态前提都匹配时，才原子追加 PlanVersion 与 ReviewAction；
- 任一条件不匹配时 Proposal 进入 stale，用户只能重算或显式 rebase，不能强行提交旧方案。

验收：未审核 Proposal 不会修改 Plan 或长期记忆。

### FR-08 版本与撤销

- 接受 Proposal 生成新的 PlanVersion Draft；
- Undo 追加反向 ReviewAction；
- 依赖被撤销版本的派生产物自动失效；
- 分别显示 Plan Content Signature、Dream Output Signature 和 Audit Signature。

验收：Undo 后 Plan Content Signature 与父版本一致；Audit Signature 必须变化，以证明撤销历史没有被抹除。

Undo 规则：

- 无后继版本：追加 reversal，active head 回到父版本；
- 已存在后继版本：领域协议禁止静默回退并要求显式 resolution；cascade invalidate 与从父版本新建分支属于协议扩展，当前 P0 只保留安全取消；
- duplicate undo 通过 idempotencyKey 返回同一结果；
- edited patch 保存 deterministic inverse patch；
- Plan 提交和 Memory 提交分别撤销，互不隐式捆绑；
- 所有依赖失效、head 切换和 AuditEvent 在一个原子 application transaction 中完成。

### FR-09 研究与评测中心

- 内置厂商对比、科学边界和 OTA 产品证据；
- 展示测试矩阵、黄金结果与失败模式；
- 外部链接只作为资料，不影响离线 Demo 运行。

验收：断网时研究页面仍可浏览本地摘要和引用元数据。

### FR-10 Adapter 切换

- 默认 Local Deterministic；
- 可选 Local Sidecar；
- 显式显示模式、能力、数据去向和失败状态；
- 禁止静默混合本地和远程结果。

验收：sidecar 超时或无效 JSON 时保留当前状态，并允许手动切回本地模式。

## 9. 系统架构

### 9.1 技术栈

- React + TypeScript + Vite；
- Node.js 20.19+ 或 22.12+，npm 10+，提交 package-lock.json 并使用 npm ci 验证；
- 纯 TypeScript deterministic kernel；
- React Router 或内部 tab state 管理页面；
- 本地版本化 JSON fixtures；
- localStorage 只保存 UI 审核状态和用户选择；
- Vitest 负责内核、schema 和 golden tests；
- Playwright 负责断网 E2E、交互和截图；
- 可选 Node sidecar 负责真实 LLM，浏览器不持有密钥。
- 支持 Chromium 最新稳定版；视觉验收视口为 1440×900 和 390×844。

### 9.2 分层

1. Presentation
   - Product View；
   - Engineer View；
   - Research / Evaluation；
   - 无业务规则。

2. Application
   - runDream；
   - reviewProposal；
   - undoReview；
   - resetDemo；
   - 管理状态机和 repository。

3. Deterministic Domain Kernel
   - time normalization；
   - claim consolidation；
   - conflict engine；
   - scenario simulator；
   - hard constraint validator；
   - ranker；
   - canonical serializer 与 signature；
   - 不依赖 React、网络或 LLM。

4. Adapter
   - DeterministicAdapter；
   - SidecarAdapter；
   - 只参与模糊抽取、候选假设和叙事文案。

5. Data
   - Episodes；
   - InventorySnapshots；
   - Rules；
   - Golden Outputs；
   - Research Sources。

### 9.3 安全边界

真实 LLM 可以：

- 从自然语言生成 ClaimCandidate；
- 生成 HypothesisCandidate；
- 生成醒来报告草稿。

真实 LLM 不可以：

- 解析业务时钟并决定有效期；
- 决定来源优先级；
- 直接解决硬冲突；
- 计算预算、容量、营业和路径约束；
- 排名后绕过确定性校验；
- 写入长期记忆或 PlanVersion；
- 执行任何外部操作。

## 10. Dreaming 管线

1. Freeze
   - 冻结 Plan、Episodes、Inventory、Clock 和规则版本；
   - 生成 input signature。

2. Replay
   - 按 eventTime 回放；
   - 标准化时区、实体和重复事件。

3. Extract
   - 形成 declared、observed、inferred 候选；
   - 每项必须有 evidenceRefs。

4. Consolidate
   - 合并重复证据；
   - 更新 valid time；
   - 保留 supersedes。

5. Resolve
   - 检查时间重叠、来源冲突、容量、预算、营业和行程约束。

6. Incubate
   - 根据未满足目标、变化事件和冲突形成候选假设。

7. Simulate
   - 在零外部写权限的沙盒中应用多个 plan patch。

8. Critique
   - 检查硬约束、证据闭包、时效和 simulated / factual 混淆。

9. Rank
   - 先淘汰硬失败；
   - 再按明确偏好、风险、成本和扰动排序；
   - 同分按稳定 ID。

10. Wake
    - 生成 Proposal、替代方案、待确认问题和报告。

11. Review / Commit
    - 用户审核后才生成新的 PlanVersion；
    - Undo 追加反向事件。

## 11. 核心数据模型

### Episode

- id；
- type：chat / search / save / booking_snapshot / correction / feedback；
- eventTime；
- ingestedAt；
- subjectScope；
- payload；
- sourceRef；
- contentHash；
- consentScope。

### SourceRef

- id；
- sourceType；
- locator；
- capturedAt；
- asOf；
- expiresAt；
- synthetic；
- sensitivity；
- redactionPolicy。

### Claim

- id；
- subject / predicate / value；
- kind：declared / observed / inferred；
- scope：global / traveler / trip / session；
- evidenceRefs；
- cognitiveConfidence；
- validFrom / validTo；
- recordedAt / invalidatedAt；
- status；
- supersedes；
- sensitivity；
- allowedUses。

Claim 命名空间禁止 simulated。模拟数据只能进入 ScenarioAssumption 或 SimulationValue，并使用不同 ID 前缀；它们不能 supersede Claim、不能参与记忆晋升，也不能进入事实检索。

### EvidenceAnchor

- id；
- sourceRefId；
- jsonPointer 或 textSpan；
- quoteHash；
- normalizedValue；
- predicate；
- parserVersion。

人数、预算、价格、容量、营业时间和有效期等硬事实只允许 deterministic extractor 生成。LLM 只能提出 candidate，并必须附 EvidenceAnchor；内核验证 anchor 对应的原文片段、归一化值和谓词一致，不能仅验证 source ID 存在。

### Constraint

- id；
- hard / soft；
- category；
- target；
- scope / appliesTo；
- operator；
- threshold；
- sourceClaimIds；
- priority；
- validFrom / validTo；
- confirmationStatus。

### InventorySnapshot

- id；
- entityId；
- fields；
- currency / taxIncluded；
- capacityPolicy / unit；
- timezone；
- asOf；
- expiresAt；
- synthetic。

### DreamRun

- id；
- snapshotId；
- fixedClock；
- timezone；
- seed；
- engineVersion；
- ruleVersion；
- schemaVersion；
- adapterMeta；
- stageResults；
- inputSignature；
- outputSignature；
- status。

### Conflict

- id；
- category；
- claimIds / constraintIds；
- severity；
- resolutionPolicy；
- status；
- affectedPlanItems。

### Hypothesis

- id；
- premiseIds；
- question；
- expectedImpact；
- evidenceRefs；
- status。

### Scenario

- id；
- hypothesisIds；
- patch；
- metrics；
- hardViolations；
- warnings；
- rankKey；
- hypothetical：true。

### Proposal

- id；
- scenarioId；
- dreamRunId；
- basePlanVersionId；
- inputSnapshotSignature；
- requiredPremiseIds；
- earliestPremiseExpiry；
- validationSignature；
- planDiff；
- rationale；
- evidenceRefs；
- cognitiveConfidenceBand；
- sourceQualityBand；
- timeStatus：current / stale / expired / unknown；
- risk；
- reviewStatus；
- expiresAt。

### MemoryProposal

- id；
- candidateClaim；
- supportEvidenceAnchors；
- counterEvidenceAnchors；
- scope；
- allowedUses；
- status：needs_confirmation / confirmed / rejected / deferred / expired / deleted / undone；
- proposedAt / decidedAt / expiresAt；
- decisionReason；
- committedClaimId；
- idempotencyKey；
- reversalOf。

MemoryProposal 与行程 Proposal 使用独立状态机和审核动作。未确认 Candidate Memory 不参与约束、评分和排序，只能作为确认问题展示。

### ScenarioAssumption 与 SimulationValue

- id 使用 sim_ 前缀；
- scenarioId；
- sourcePremiseIds；
- name / value / unit；
- hypothetical：true；
- expiresWithRun：true。

### PlanVersion 与 ReviewAction

- id；
- status / createdAt；
- parentVersionId；
- sourceProposalId；
- planItems；
- metrics；
- validationResult；
- planContentSignature；
- dreamOutputSignature；
- auditSignature；
- review actor / action / reason / occurredAt；
- beforePlanSignature / afterPlanSignature；
- idempotencyKey；
- deterministicForwardPatch / deterministicInversePatch；
- reversalOf。

## 12. 记忆分层、冲突和时效

### 12.1 命名空间

1. Episode Ledger：不可变真实事件；
2. Current Trip State：订单和当前计划，以交易系统或 fixture 为真源；
3. Semantic Memory：用户确认的稳定偏好；
4. Candidate Memory：推断、观察和待确认模式；
5. Dream Sandbox：假设和模拟，永不被视为真实经历；
6. Audit Log：审核、撤销、删除和失效传播。

### 12.2 冲突优先级

对意图和偏好类谓词：

当前会话明确指令 > 近期明确记忆 > 多次一致行为 > 单次行为推断。

对订单、容量、价格、库存和营业等客观谓词：

对应交易系统或有效 InventorySnapshot > 其他来源。用户陈述可以创建待核验候选，但不能覆盖客观真源。

补充规则：

- 硬约束优先于软偏好；
- 商务与休闲、独行与家庭等情境偏好可以并存；
- 两条同时间、高可信明确声明冲突时保持 unresolved，并阻断受影响建议；
- 客观事实使用谓词级来源策略，不能使用一个全局来源排名；
- simulated 永远不能 supersede factual。

### 12.3 三维可信度

不可压缩成一个“92%”：

- 认知置信度：抽取是否可靠、证据是否一致；
- 来源质量：该来源是否适合证明特定谓词；
- 时间有效性：事实现在是否仍可使用。

Proposal 的可信度不得高于必要前提中最弱的一项。LLM 自报置信度只用于诊断。

### 12.4 衰减与遗忘

- 短期目的地意图、临时预算和同行人默认 Trip Scope，可设置 TTL；
- 稳定偏好采用软降权，不自动删除；
- 无障碍、过敏等安全约束不因低频自动衰减，但每次关键使用前重新确认；
- 订单、付款和投诉等审计事件不可因低召回频率消失；
- 删除必须沿 provenance 传播，使相关派生 Claim、Scenario 和缓存失效。

## 13. 确定性与离线设计

- 所有演示输入是版本化 JSON；
- 固定时钟、IANA 时区和 seed；
- 稳定排序与 canonical JSON；
- 业务路径禁止使用 Date.now 和 Math.random；
- 网络资源为零：不加载远程字体、地图、图片、脚本或分析；
- 运行 manifest 记录输入、规则、schema、Adapter 和输出签名；
- Plan Content、Dream Output 和 Audit 使用三个独立签名；前两者验证可复现结果，后者验证审计账本只追加不抹除；
- 签名输入采用字段白名单、稳定键顺序、统一时区和明确版本的 canonical serializer，再计算 SHA-256；
- canonical serializer 明确定义 null、undefined、NaN、Infinity、-0、对象键顺序和数组顺序；不合法数值直接拒绝，不做隐式修复；
- deterministic ID 由对象类型前缀 + canonical input SHA-256 截断生成，不依赖随机数或系统时间；
- DeterministicAdapter 只返回结构化候选，真正校验和排名由公共内核完成；
- 真实运行可记录响应哈希用于缓存回放，但不宣称首次生成可复现；
- UI 明确写明 Local Deterministic Simulator。

## 14. Adapter 契约

DreamingAdapter 必须提供：

- describe；
- extractClaims；
- generateHypotheses；
- narrate。

请求必须携带：

- runId；
- fixedClock；
- seed；
- locale；
- schemaVersion；
- 允许访问的 snapshot refs；
- 脱敏策略。

响应必须包含：

- 结构化 candidates；
- evidenceRefs；
- adapter metadata；
- response hash；
- warnings。

所有响应进行 schema 校验。缺少 evidenceRefs、引用越界或 simulated / factual 混淆的候选直接拒绝。超时、限流、格式错误和空结果必须显式呈现，禁止静默混合或部分提交。

进一步约束：

- extractClaims 的每个候选必须附 EvidenceAnchor，内核验证 span / pointer、quoteHash、predicate 和 normalizedValue；
- narrate 只能接收内核批准的 WakeReportModel；
- WakeReportModel 中允许出现的数字、实体、日期、链接和动作均使用白名单 token；
- narrate 不得生成新的结构化结论；出现未授权 token 时回退到本地模板文案；
- 所有模型输出按纯文本渲染，禁止 innerHTML，链接使用固定协议白名单；
- sidecar 只接受 localhost、短期本地 session token 和严格 CORS；
- 请求进行字段级脱敏、大小限制和超时取消；
- 同行者敏感字段在 consentScope 不满足时不得发送。

## 15. 状态机与错误处理

### 15.1 DreamRun 状态

idle → freezing → replaying → extracting → consolidating → resolving → incubating → simulating → critiquing → ranking → completed

任何运行态可以进入：

- failed；
- canceled；
- cancel_requested；
- retryable_failure；
- stale_snapshot。

### 15.2 Review 状态

行程 Proposal：

proposed → editing → validating → ready → accepted / rejected / deferred / expired / stale

MemoryProposal：

needs_confirmation → confirmed / rejected / deferred / expired → deleted / undone

accepted 可以进入 undone；editing 不是提交终态，edited patch 必须通过 validating 才进入 ready。deferred 恢复时重新检查 Proposal 时效和 base head。

### 15.3 主要故障与 UX

| 故障 | 系统行为 | 用户界面 |
|---|---|---|
| Snapshot 在运行中变化 | 中止 commit，标记 stale_snapshot | 提示基于新版本重跑 |
| Adapter 超时或格式错误 | 不写入任何派生状态 | 显示错误与手动切回本地 |
| 来源过期 | 保留历史；相关 Scenario 变为 needs_refresh，accept 禁用 | 标记“需刷新”，不得显示 feasible / 零硬冲突 |
| 缺少证据 | 拒绝候选 | 工程视图展示 schema / provenance 错误 |
| 无可行分支 | 不降低硬约束 | 提出需用户放宽的具体约束 |
| localStorage 损坏 | 回退到只读 fixture | 提供安全重置 |
| 提示注入出现在 Episode | 按普通数据处理 | 不执行其中指令，安全测试记录 |
| Undo 依赖冲突 | 阻断直接恢复 | 展示受影响后续版本并请求明确处理 |

## 16. 隐私、安全与人类控制

- 全局、旅行和会话 Scope 明确隔离；
- 提供 Temporary Trip / 不留记忆模式；
- 敏感信息不能通过行为静默推断或长期保存；
- 同行者信息默认仅限当前旅行；
- 个性化、营销和模型训练分别授权；
- consentScope、allowedUses 和 redactionPolicy 由 kernel policy gate 强制执行，不只是展示字段；
- 浏览器包和日志不得包含密钥；
- 真实 LLM 只通过用户主动启用的本地 sidecar；
- Dream Sandbox 无任何外部写权限；
- 预订、付款、改签、取消、签证和健康安全始终需要人类确认；
- 删除偏好记忆与法定交易记录保留必须明确区分；
- 删除、纠正和撤销应与创建同样容易。

Demo Reset 保持固定的 synthetic `demoSessionId` 与 storage key，递增 mutation epoch、终止活动 run、移除本地持久化 projection，并重新发布基线快照；它不伪装成生产环境删除 append-only Audit Log。生产删除使用独立 tombstone、派生失效与法定保留策略。

## 17. 测试与评估

### 17.1 单元测试

- 时间区间、跨时区和 DST；
- 来源策略；
- Claim supersession；
- 置信度上限；
- 容量、预算、营业和步行规则；
- 稳定排序；
- canonical serialization；
- reducer 和 undo。

### 17.2 Golden Tests

- 固定东京场景的 Claim；
- 三个冲突；
- 两个可行分支；
- 醒来报告结构；
- input / output signature。

### 17.3 性质测试

- 相同输入幂等；
- accept 后 undo 恢复；
- 每个派生对象有有效证据；
- inferred 不能静默覆盖 declared；
- simulated 不能进入 factual；
- 过期硬前提不能生成可执行建议。
- Candidate Memory 未确认前不影响分支排序；
- 删除或撤销 MemoryProposal 后，依赖 projection 与缓存全部失效；
- duplicate accept / undo 幂等；
- 有后继版本时不能静默 undo；
- stale CAS 和并发 accept 只有一个成功。

### 17.4 Adapter Contract Tests

- 能力协商；
- schema；
- timeout；
- invalid JSON；
- empty output；
- duplicate candidates；
- invalid evidence refs；
- evidenceRef 存在但 EvidenceAnchor 内容无关；
- 幻觉数字、实体、日期和链接；
- malicious HTML / script；
- 超大响应、超时取消和 CORS；
- fallback 必须显式。

### 17.5 E2E

- P0 Guided E2E：断网启动、运行 Dream、比较分支、查看证据、接受 V4 Draft、独立确认 Memory、两类 Undo、刷新后的语义恢复、Product / Engineer 视角、Adapter 失败关闭；
- 签名 E2E：接受前记录基线，接受后与刷新后保持语义一致；Undo 后 Plan Content 恢复、Dream Output 不变、Audit 继续前进；
- 可访问性与响应式 E2E：键盘导航、焦点圈闭与恢复、reduced motion、390×844 无横向溢出；
- 主动拦截全部网络请求，并断言除 localhost 外请求数为 0；
- Cancel / Replay、新 Episode watermark、过期 Proposal、reject / defer / delete、cascade / branch 等由领域或协议测试覆盖，不宣称为 P0 Guided UI 已交付动作。

### 17.6 视觉与可用性

- 桌面与移动布局；
- 键盘操作；
- 焦点状态；
- 不仅依赖颜色表达；
- PM 和工程角色各完成一次证据追溯；
- 对所有核心页面进行截图审查。
- 遵循 WCAG 2.2 AA；
- 图谱提供键盘节点导航和可读的列表替代表达；
- 支持 prefers-reduced-motion；
- 所有按钮、抽屉和状态拥有读屏标签。

### 17.7 可复现性能口径

- production build；
- Chromium 稳定版；
- Apple Silicon 基准机器；
- 200 Episodes 固定 fixture；
- 冷启动 5 次预热后采样 50 次；
- P95 只计 kernel run，不含可跳过的回放动画；
- “一次交互”定义为一次 click / key activation；
- 理解性评审至少 10 人，其中 PM 和工程各不少于 4 人，8/10 能按 rubric 正确解释事实、推断、模拟和人工提交边界。

## 18. 项目交付结构

新项目只创建在：

/Users/ryanmacpro/Documents/New project 4/dreaming-memory-lab/

建议结构：

    dreaming-memory-lab/
      README.md
      package.json
      src/
        app/
        components/
        domain/
        adapters/
        data/
        research/
        styles/
      tests/
        unit/
        golden/
        e2e/
      docs/
        PRD.md
        RESEARCH.md
        ARCHITECTURE.md
        DATA_MODEL.md
        DESIGN_RATIONALE.md
        EVALUATION.md
        SECURITY_AND_PRIVACY.md
        DEMO_SCRIPT.md
        LLM_ADAPTER.md
      public/
        fixtures/
      artifacts/
        screenshots/
        test-results/

根目录现有 README、package、src 和历史 artifacts 属于用户未提交工作，不覆盖、不还原、不暂存。

## 19. 飞书交付设计

创建一份正式飞书文档：

《Dreaming Memory Lab｜OTA 旅行 Agent 产品与技术设计》

文档包含：

1. 执行摘要；
2. 行业调研与定义边界；
3. OTA 用户问题与产品机会；
4. PRD 与演示故事；
5. 端到端系统设计；
6. 数据模型、冲突、时效和置信度；
7. 安全、人类审核与撤销；
8. 指标、测试和上线建议；
9. 本地项目运行方式；
10. 参考来源。

文档内嵌三张已填充的飞书画板：

1. Dreaming 端到端泳道图
   - Traveler / OTA Agent / Deterministic Core / Optional LLM / Human Review；
   - 从清醒采集到 Wake、Commit 与 Undo。

2. 记忆分层与证据血缘图
   - Episode Ledger；
   - Current Trip State；
   - Semantic / Candidate Memory；
   - Dream Sandbox；
   - `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef`；假设分支值与事实证据分仓。

3. 离线架构与安全边界图
   - React UI；
   - Application Layer；
   - Deterministic Kernel；
   - Adapter；
   - Local Sidecar；
   - 明确模型不能直接写入和执行。

每张画板上传前先本地渲染为 PNG 审查文字、连线和布局；新建空白画板后必须全部填充并再次查询验证。

## 20. 实施顺序

1. 建立项目与测试骨架；
2. 先实现 deterministic kernel 和 golden fixtures；
3. 实现 run state machine 与 repositories；
4. 建立 Product / Engineer 双视角界面；
5. 实现证据图谱、醒来报告和分支 diff；
6. 实现 review / commit / undo；
7. 加入 Research 和 Evaluations；
8. 实现 Sidecar Adapter 契约与失败演示；
9. 完成单元、golden、断网 E2E 和视觉检查；
10. 完善本地文档；
11. 创建飞书文档与三张画板；
12. 做最终 Definition of Done 验收。

## 21. Definition of Done

- 本地 npm install 后可运行；
- 运行时断网不影响核心演示；
- 完整 Dreaming 故事可操作；
- 三个冲突和两个方案符合黄金结果；
- 证据、时间、作用域和模拟标识完整；
- 未确认 Candidate Memory 不影响排序；P0 可演示独立确认与 Undo，删除保留为协议扩展；
- Proposal 通过 CAS 提交，过期前提和 stale snapshot 均能硬阻断；
- P0 Guided UI 的 accept 与两类 undo 可用；edit / reject / defer 保留为协议扩展；
- Product / Engineer View 可切换；
- tests、build、offline E2E 通过；
- 桌面和移动截图通过视觉审查；
- PRD、研究、架构、数据、评测、安全和演示脚本齐全；
- 飞书设计文档已创建；
- 三张飞书画板不是空白，且已验证可查看；
- 最终交付包含项目路径、运行命令、测试结果、飞书链接和关键限制。

## 22. 风险与控制

| 风险 | 控制 |
|---|---|
| Dreaming 被理解为人类意识模拟 | 文案固定为离线综合与受控模拟，研究页写明科学边界 |
| 摘要漂移和反思幻觉 | 不可变 Episode、引用级 provenance、无证据不晋升 |
| 合成误差复利 | factual 与 hypothetical 分仓，模拟永不成为经历 |
| 确认偏差和反刍 | replay budget、冷却、反例和少数类配额 |
| 稀有硬约束遗忘 | 安全约束独立管理，不做频率衰减 |
| 动态 OTA 事实过期 | asOf / expiresAt、需刷新状态、实时系统作为真源 |
| 异步竞态 | snapshot version、stale 检查、幂等 run id |
| 隐私与同行者泄漏 | scope、consent、数据最小化、删除血缘 |
| 模型越权 | Adapter 只产候选、kernel 校验、零外部写权限 |
| Demo 桩被误解成真实模型 | UI 明示 Local Deterministic 和合成数据 |

## 23. 主要来源

行业与产品：

- OpenAI, ChatGPT Memory Dreaming: https://openai.com/index/chatgpt-memory-dreaming/
- OpenAI, Memory FAQ: https://help.openai.com/en/articles/8590148-memory-faq
- Anthropic, Dreams for managed agents: https://platform.claude.com/docs/en/managed-agents/dreams
- Letta, Sleep-time Compute: https://www.letta.com/blog/sleep-time-compute/
- Letta, Towards Agents That Learn: https://www.letta.com/blog/towards-agents-that-learn/
- Honcho, Dreaming: https://honcho.dev/docs/v3/documentation/features/advanced/dreaming
- OpenClaw, Dreaming: https://docs.openclaw.ai/concepts/dreaming
- LangMem: https://langchain-ai.github.io/langmem/
- Zep Graphiti: https://help.getzep.com/graphiti/getting-started/overview
- Booking.com Privacy Notice / AI Memories: https://www.booking.com/content/privacy.html
- Expedia Romie: https://www.expedia.com/newsroom/spring-product-release-2024/
- Expedia AI Trust Gap: https://ir.expediagroup.com/news-and-events/news/news-details/2026/Expedia-Group-Reveals-The-AI-Trust-Gap-Travelers-Embrace-AI-for-Planning-but-Rely-on-Trusted-Brands-to-Book/default.aspx
- Trip.com Trip.Planner: https://www.trip.com/newsroom/trip-com-launches-trip-planner-smart-itineraries-tailored-to-your-travel-style-with-real-time-recommendations/
- Google Travel Canvas: https://blog.google/products-and-platforms/products/search/agentic-plans-booking-travel-canvas-ai-mode/

学术与技术基础：

- Generative Agents: https://doi.org/10.1145/3586183.3606763
- Sleep-time Compute: https://arxiv.org/abs/2504.13171
- Complementary Learning Systems: https://doi.org/10.1037/0033-295X.102.3.419
- Prioritized Memory Access: https://doi.org/10.1038/s41593-018-0232-z
- LoCoMo: https://doi.org/10.18653/v1/2024.acl-long.747
- LongMemEval: https://openreview.net/pdf?id=wIonk5yTDq
- Temporal Databases: https://doi.org/10.1145/318898.318921
- GDPR: https://eur-lex.europa.eu/eli/reg/2016/679/

## 24. 设计批准说明

用户已批准路线 B，并明确要求减少确认频率、完整推进、提供可运行界面、完整设计文档、飞书文档和关键逻辑飞书画板。因此本规格作为实施基线；后续只有账号授权、权限不足、破坏性覆盖或会改变产品方向的重大阻塞需要再次请求用户输入。
