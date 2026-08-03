# OTA Dreaming Memory Lab 产品需求文档

> **Status:** 批准版产品定义；实现与视觉完成度必须由当前代码和验证产物单独证明。<br>
> **Audience:** AI 产品经理/团队、Agent 记忆团队、技术研发、评测、安全与 Demo 讲解者。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 本地、离线、单用户的 OTA Travel Agent Dreaming 教学与评审 Demo。<br>
> **Decisions:** 采用“可审核的离线综合与受控模拟”，计划 Proposal 与记忆 Proposal 分开审核；默认 Local Deterministic。<br>
> **Acceptance criteria:** 黄金场景发现 3 个风险、形成 2 个零硬冲突分支、0 次外部操作；接受与 Undo 满足签名和版本契约。<br>
> **Non-goals:** 实时 OTA 连接、自动交易、开放域聊天、生产多租户与将推断静默晋升为长期记忆。<br>
> **Evidence/links:** [数据模型](DATA_MODEL.md) · [架构](ARCHITECTURE.md) · [评测](EVALUATION.md) · [安全](SECURITY_AND_PRIVACY.md)

## 1. 产品摘要

普通摘要回答“发生过什么”；本产品要证明 Dreaming 能在用户不继续聊天时，对可追溯历史做后台整合：冻结事实快照、处理时间与冲突、形成受控假设、模拟计划分支、批判硬约束，并把结果交给人审核。它不是人格化“做梦”，也不是行业统一协议，而是一套可验证的产品模式。

演示对象是一位从上海出发、计划东京 6 日游的用户。Plan V3 基于 3 人出行；奶奶加入并出现膝盖不适后，旧计划仍保留 3 人房、11.8 km 步行和周二闭馆景点。Dreaming 将分散事件转成硬约束，发现计划已过时，给出两个安全草案，并严格阻止任何真实预订。

## 2. 用户与核心任务

| 用户 | 需要完成的工作 | 成功信号 |
|---|---|---|
| AI 产品经理/团队 | 解释 Dreaming 与摘要、RAG、普通长记忆的区别，并评审价值/风险 | 3 分钟内说清“事实—推断—模拟—人工提交”边界 |
| 技术研发团队 | 理解可复现内核、证据闭包、时效、CAS、Adapter 与 Undo | 能从 Proposal 追到来源并复现相同输出签名 |
| 旅行者/人工审核者 | 看到旧计划为何不再安全、比较替代方案、控制记忆与计划变更 | 未确认内容不生效，接受和撤销都清楚可见 |
| 安全/评测团队 | 验证离线、隐私、候选隔离与失败关闭 | 无外部动作，无未授权记忆晋升，无过期 Proposal 提交 |

## 3. 目标与衡量

### P0 目标

- 用 4–6 分钟故事证明 Dreaming 不等于摘要。
- 默认断网完成从 Awake 到 Review/Undo 的端到端演示。
- 100% Proposal 包含来源、时间状态、置信类别、必要前提与计划 diff。
- 接受 Proposal 只生成本地 Plan V4 Draft；不触发外部写入。
- Undo 恢复父版本 Plan Content Signature，同时保留新的 Audit Signature。
- 产品与工程双视角使用同一批领域对象和签名。

### 当前 P0 可执行边界

当前 Guided Demo 的业务闭环只承诺：`Start Dream`、跳过阶段回放、选择方案、查看基线风险证据、接受 Plan V4 Draft、独立确认 Candidate Memory、撤销 Plan、撤销 Memory。开始导览、打开/关闭工程轨迹、进入审核等只是页面导航；失败卡片也只是只读安全状态预览，不增加领域动作。`edit/reject/defer/delete`、公开 Replay/Cancel/Reset、Sidecar 模式切换，以及后继版本的 cascade/branch 处理属于协议或领域扩展；它们不得被写成当前可点击闭环。领域内核、Store command 或类型中存在某项能力，也不等于公开 UI 已经提供并通过 E2E。

### Demo 指标

| 指标 | 目标 | 证据方式 |
|---|---:|---|
| 黄金风险召回 | 3/3 | Golden test + UI 证据链 |
| 可行方案 | 2，且硬冲突均为 0 | 模拟器断言 |
| 输出确定性 | 相同快照/时钟/种子，签名一致 | 领域重放测试；不依赖公开 Replay 按钮 |
| Proposal 可追溯 | 100% | premise closure 与 EvidenceAnchor 校验 |
| 原始证据可达 | 不超过 2 次交互 | E2E/可用性评审 |
| 接受与 Undo | 分别不超过 3 次交互 | E2E |
| 离线稳定性 | 断网 20/20 次成功 | 隔离环境采样 |
| 本地内核性能 | 200 Episodes，P95 < 1.5 s | 生产构建、预热 5 次后采样 50 次 |

生产化北极星建议为：30 天内，回访 Dreaming 用户借助记忆形成“已确认且满足硬约束的可预订 shortlist”的比例。该指标不属于本地 Demo 的已测结论。

## 4. 黄金场景与真值

### 固定输入

- 行程：上海 → 东京，6 日；当前计划 `Plan V3`。
- 旧总价 ¥18,250；两位成人 + 一名 6 岁儿童。
- 新事件：奶奶加入，出行人数变为 4；奶奶膝盖不适。
- 固定时钟 `2026-09-01T21:30:00+08:00`，时区 `Asia/Shanghai`。
- Inventory `asOf=2026-09-01T20:00:00+08:00`，`expiresAt=2026-09-02T20:00:00+08:00`。
- 固定种子 `tokyo-family-2026-v1`；所有酒店、景点和报价均为合成数据。

九条 Episode 顺序稳定：大阪旅行“安排太满”反馈、东京旅行创建、3 人确认、预算声明、V3 保存、奶奶加入、膝盖不适、酒店快照、景点营业快照。

### 五项硬约束

1. 房间容量 ≥ 4。
2. 行程总价 ≤ ¥20,000。
3. 每日计划步行 ≤ 7 km。
4. 奶奶参与的必经路线没有不可避免楼梯。
5. 景点在计划时段开放。

### 固定输出

`9 Episodes → 12 Claims → 3 Conflicts → 3 Hypotheses → 2 Scenarios → 2 Proposals`

| 分支 | 总价 | 增量 | Day 2 步行 | 容量 | 楼梯 | 闭馆 | 硬冲突 |
|---|---:|---:|---:|---:|---|---:|---:|
| 极简变更 | ¥18,870 | +¥620 | 6.4 km | 4 | 无 | 0 | 0 |
| 舒适优先 | ¥19,330 | +¥1,080 | 4.1 km | 4 | 无 | 0 | 0 |

Candidate Memory 为“家庭或长辈同行时，偏好低步行强度与下午留白”，`scope=family-trip`、`confidence=0.7`、`status=needs_confirmation`、30 天到期。它只有 `personalization` 与 `narration` 使用权，未确认前绝不能参与 planning/ranking。当前黄金实现的支持 anchor 是“大阪反馈”和“膝盖不适”；数据模型支持反证 anchor，但当前 fixture 没有证据闭包完整的商务独行反例，因此不得把该反例冒充当前运行输出。

## 5. 用户体验与信息架构

### 双视角

- **Product View：** 只看 Recall → Reconcile → Imagine → Wake 四个宏阶段、风险、方案、记忆变化和用户动作。
- **Engineer View：** 展开 Freeze、Replay、Extract、Consolidate、Resolve、Incubate、Simulate、Critique、Rank、Wake、ReviewReady，展示对象计数、签名、时间、Adapter 与警告。

产品视角和工程视角必须引用同一对象 ID；不能为了“好看”维护第二套结果。

### 核心状态

1. **Awake：** V3、Episodes、约束与 Trigger Card。
2. **Running：** 确定性内核结果 + 可跳过的阶段轨迹；工程视角显示 deterministic duration units，不把它解释为 wall-clock duration 或性能数据。
3. **Wake：** 3 个冲突、2 个可行方案、Candidate Memory、证据抽屉。
4. **Review：** 比较 diff、时效、必要前提和签名，独立处理计划与记忆。
5. **Accepted：** V4 Draft，明显标注“未预订”。
6. **Undone：** V3 内容恢复，Audit 记录仍在。
7. **Failed / Needs refresh：** 明确失败原因，不产生部分提交。

## 6. 功能需求

| ID | 需求 | 验收摘要 |
|---|---|---|
| FR-01 | P0 自动加载固定东京 fixture 并显示合成数据警告；公开 Reset 为协议扩展 | 领域 reset 后 Plan Content Signature 等于基线；不据此宣称 P0 有 Reset 按钮 |
| FR-02 | 展示 V3、事件、未处理 Episode、作用域与 Trigger Card；运行中冻结 watermark；P0 方案卡可打开基线风险证据 | `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef` 可达；新事件只标记 `new_events_pending` |
| FR-03 | P0 支持启动、观察和跳过阶段轨迹；公开 Cancel/Replay 为协议扩展 | 领域测试验证同一 manifest 的 Dream Output Signature 一致；Replay 不进入 P0 主路径 |
| FR-04 | 审计容量、预算、步行、楼梯、营业与时间状态 | 3 个黄金冲突全部发现且证据完整 |
| FR-05 | 只读沙盒应用 patches，先硬约束淘汰再稳定排序 | 2 个可行分支；`sim_` 不能进入事实命名空间 |
| FR-06 | Wake Report 区分新事实、过期信息、推断、模拟与待确认记忆 | 非技术评审者能解释 Dreaming 与摘要差异 |
| FR-07 | P0 支持 accept 与独立 memory confirm；edit/reject/defer 为协议扩展 | 未审核 Proposal 不修改 Plan 或长期记忆；扩展按钮不得制造假成功 |
| FR-08 | P0 支持 Plan/Memory 两类独立 Undo；版本、签名、确定性 inverse patch 与幂等语义由领域层约束 | 恢复父内容签名，Audit Signature 必须变化；cascade/branch 不进入 P0 主路径 |
| FR-09 | 本地研究与评测中心 | 断网仍能浏览摘要和引用元数据 |
| FR-10 | P0 固定使用 Local Deterministic；SidecarAdapter 是注入契约，公开模式切换为协议扩展 | sidecar 合同测试验证失败关闭；不宣称 P0 有模式选择器 |

## 7. 审核、提交与撤销规则

- Proposal 必须携带 `dreamRunId`、`basePlanVersionId`、`inputSnapshotSignature`、`requiredPremiseIds`、`earliestPremiseExpiry`、`validationSignature`、`idempotencyKey`。
- 提交时重新计算当前 plan head、计划内容完整性、冻结快照、Scenario 可行性、必要前提当前性、校验签名与幂等键。
- 任一动态必要前提 stale/expired 时，只能 `needs_refresh` 或 `planning_only`，不能 accept。
- 成功接受创建 `plan_version_tokyo_v4_draft`；不会生成订单或网络请求。
- 无后继版本时，Undo 追加 reversal 并返回父版本；重复 Undo 返回同一结果。
- 存在后继版本时，领域协议不允许静默回退，并返回 resolution requirement。cascade invalidate 与从父版本分支属于协议扩展；当前 P0 只展示该边界并保留安全取消，不执行前两项。
- Plan Review 与 Memory Review 是两条独立状态机，分别接受和分别撤销。

## 8. Candidate Memory 产品政策

- LLM 或规则生成的推断首先进入 `candidate` 隔离区，不能伪装为 declared/observed。
- 目标 UI 必须展示 supporting/counter evidence、作用域、置信度、允许用途、过期时间和推断文案；`confidence=0.7` 是否在目标构建可见，必须由该构建的 UI/E2E 验证，不能由本 PRD 预先宣称。
- `needs_confirmation` 状态只允许解释和个性化预览；在本 Demo 中，即使独立确认后也仍只允许 `personalization` / `narration`，永久禁止进入 `constraint` / `planning` / `ranking`。
- 当前 P0 可点击动作只有确认与撤销确认，并与 Plan Review 独立。拒绝、稍后、删除及其审计语义属于 MemoryReviewAction 协议扩展。
- 行为线索不能静默覆盖用户明确声明，同行者健康与无障碍信息默认限定于当前旅行。

## 9. 失败与降级

- Adapter 超时、无效 JSON、超大响应、非法证据或未授权字段：运行失败关闭，保留上一个稳定 projection。
- 运行期间输入变化：当前 Run 使用冻结快照完成并标记 `new_events_pending`，随后提示按新 watermark 重跑。
- Proposal 过期或 plan head 已变化：标为 stale，要求重算或显式 rebase，不能强制提交。
- 取消运行的领域语义是不生成部分 Dream 输出或 ReviewAction；公开 Cancel 控件不属于当前 P0。
- 无网络：Local Deterministic 仍可完成演示；研究外链不参与运行。

## 10. 上线前验收

- `npm run verify` 在目标环境退出码为 0，并保存命令、版本和时间戳。
- 黄金对象计数、金额、步行、容量、营业与签名断言全部一致。
- 断网拦截除 `127.0.0.1` 外全部请求；默认模式请求数为 0。
- 六张 1440×900 桌面截图与一张 390×844 移动截图经过人工审查。
- PM 与工程各至少 4 人参与、总计至少 10 人；8/10 能正确解释事实、推断、模拟和人工提交边界。
- 没有把合成数据、模拟方案或 Candidate Memory 显示为实时事实。

## 11. 非目标

- 不连接航司、酒店、地图、天气、签证、景点或支付 API。
- 不下单、付款、改签、取消或联系任何外部主体。
- 不提供医疗、签证或安全决策建议。
- 不证明某一厂商 Dreaming 已形成标准，不声称类脑或意识。
- 不把 Demo 的性能、安全与可用性结果外推为生产 SLA。

## 12. 证据与关联文档

- 行业定位与原始来源：[RESEARCH.md](RESEARCH.md)
- 分层、管线、确定性与 sidecar：[ARCHITECTURE.md](ARCHITECTURE.md)
- 类型、证据、签名与状态机：[DATA_MODEL.md](DATA_MODEL.md)
- 关键取舍与未选方案：[DESIGN_RATIONALE.md](DESIGN_RATIONALE.md)
- 测试口径与发布门禁：[EVALUATION.md](EVALUATION.md)
- 威胁模型和隐私控制：[SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md)
- 5 分钟与 30 秒演示：[DEMO_SCRIPT.md](DEMO_SCRIPT.md)
- LLM 扩展边界：[LLM_ADAPTER.md](LLM_ADAPTER.md)
