# OTA Dreaming Memory Lab 设计思考与取舍

> **Status:** 批准决策记录；用于解释“为什么这样做”，不是测试通过声明。<br>
> **Audience:** AI 产品经理、产品/设计负责人、架构、安全、评测与研发团队。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 路线选择、产品隐喻、确定性/LLM 分工、交互、证据、时效、记忆晋升、提交与撤销。<br>
> **Decisions:** 采用用户批准的路线 B——证据图谱 + 确定性分支模拟器 + 醒来报告；多 Agent 世界模型不进入 P0。<br>
> **Acceptance criteria:** 每项关键选择有用户价值、风险和可验证门槛；没有用“模型很聪明”替代系统契约。<br>
> **Non-goals:** 证明人类梦境机制、模型意识、真实 OTA 交易能力或某厂商路线优越。<br>
> **Evidence/links:** [研究](RESEARCH.md) · [PRD](PRD.md) · [架构](ARCHITECTURE.md) · [安全](SECURITY_AND_PRIVACY.md)

## 1. 核心命题

Dreaming 的产品差异不在于“总结得更好”，而在于：**系统能把跨时间的新旧证据放回当前目标中，主动发现计划已经失效，在隔离沙盒中评估替代路径，再把改变交给人批准。**

因此本 Demo 的核心表达是：

> LLM 可以帮助 Agent 做梦，但证据、时间、约束和人的决定负责让它安全地醒来。

该文案是工程边界，不是人格化主张。界面使用“清醒/梦境/醒来”帮助非技术受众理解后台综合，但所有对象仍以证据、时效、签名和状态机呈现。

## 2. 为什么选择路线 B

用户批准的路线 B 组合了三部分：证据图谱、确定性分支模拟器、醒来报告。

| 维度 | 价值 |
|---|---|
| 产品辨识度 | 明显超过聊天摘要：可看到冲突、方案、diff、审核与 Undo |
| PM 可讲述性 | 用 5 分钟东京故事展示触发—综合—方案—决定 |
| 工程可信度 | 固定 fixture、时钟、种子、规则、签名和 golden oracle 可复现 |
| 安全边界 | 模拟无外部写权限，真实计划/记忆分别人工提交 |
| 离线演示 | 不受 API 密钥、模型抖动、网络和实时库存影响 |
| 扩展性 | 可选 sidecar 能加入生成式候选，但不改业务真值 |

## 3. 被比较但未选为 P0 的路线

### 只有“醒来摘要”

实现快、视觉清楚，但容易退化为长记忆摘要，无法证明时效、约束和计划变更，也无法对模拟/事实混淆做工程验收。保留“醒来报告”作为表达层，而不是核心内核。

### 多 Agent 梦境世界模型

演示张力很强，但离线桩容易显得预演，评审者难分辨模型贡献与脚本结果；多 Agent 的共享记忆、权限和因果归属也会扩大 P0 风险。它被放到研究问题，不进入本次 Demo。

### 直接接真实 LLM 与 OTA API

更接近生产，但会引入密钥、费用、网络、CORS、供应商波动、动态库存和外部动作风险，降低演示复现性。P0 固定使用确定性路径；SidecarAdapter 只作为可注入协议与合同测试边界，公开模式切换不属于 P0 UI。真实 OTA 完全不接入。

### 完整通用知识图谱

对长期复杂记忆有价值，但会把范围从一个可信闭环扩张为图 schema、entity resolution 和图数据库运维。P0 只实现满足 provenance 和时间语义的显式对象链。

## 4. 为什么选 OTA 东京家庭场景

OTA 同时具备四类 Dreaming 难题：

- **跨时间：** 计划保存后，同行人和身体条件改变。
- **上下文偏好：** 家庭出行的慢节奏不能无条件覆盖商务独行。
- **动态事实：** 房价、容量和营业日历有 as-of 与 expiry。
- **高行动成本：** 错误方案可能造成无法入住、超预算或关闭景点；交易必须保留人工确认。

固定 6 日东京场景又足够具体，可用精确金额、公里、容量和开放日作为 oracle，而不是只靠主观“方案不错”。

## 5. 为什么默认确定性、LLM 只做候选

硬事实错误会直接破坏方案安全，因此人数、预算、价格、容量、营业时间和有效期由确定性 extractor/kernel 掌握。LLM 擅长的部分是跨事件的软模式、解释和候选问题，但这些输出仍会受 schema、证据 anchor、作用域、allowed uses 和人工确认约束。

这不是否定 LLM，而是把它放到合适的位置：

| 能力 | 确定性内核 | 可选 LLM sidecar |
|---|---|---|
| 数字/日期/容量/营业提取 | 唯一真源 | 禁止 |
| 硬约束验证 | 唯一真源 | 禁止 |
| Plan patch 模拟与评分 | 唯一真源 | 禁止改写 |
| 软偏好候选 | 可生成基线 | 可提议，需证据和策略校验 |
| 醒来报告数据 | 结构化唯一真源 | 只能使用白名单片段辅助叙述 |
| Commit/Undo | Review 内核 | 无权限 |

## 6. 为什么不是一个置信度

“0.83 可信”无法告诉用户问题来自模型不确定、来源质量差还是信息过期。系统分开表达：

- cognitive confidence：推断本身有多确定；
- source quality：来源是明确声明、观测还是弱线索；
- time status：当前、陈旧、过期或未知。

硬前提过期时，即使模型置信度再高也不能 accept。该设计让时效成为门，而不是评分项。

## 7. 为什么 Candidate Memory 必须隔离

“奶奶膝盖不适”是本次旅行的明确约束；“用户在家庭旅行中偏好慢节奏”则是跨事件推断。把后者直接晋升会产生确认偏差、作用域泄漏和长期画像风险。

因此候选具备：

- `inferred` kind 与 `family-trip` scope；
- supporting/counter anchors；
- 30 天寿命；
- needs-confirmation 状态；
- 仅 personalization/narration 用途；
- 与 Plan Proposal 完全独立的 Review/Undo。

当前黄金 fixture 有两个支持 anchor，但没有来源闭包完整的商务独行反证，所以 runtime 的 counter anchors 为空。早期构想中的“商务独行反例”只是理想产品故事，不应冒充当前实现证据。两种合理后续是：补一条真实合成 Episode/Anchor 并更新 fixture oracle，或在 UI 明确显示“当前未发现有证据反例”；在未修改批准 fixture 前，本项目采用后者语义。

## 8. 为什么 4 个宏阶段、11 个引擎阶段

非技术用户不需要理解 canonical hash 和 premise closure；工程团队又必须看到冻结、整合、批判与排序。双层模型让同一状态服务两种认知深度：

- Recall / Reconcile / Imagine / Wake 用于演示和产品理解。
- Freeze → … → Wake → ReviewReady 用于追踪和测试。

两种视角引用相同对象 ID。`ReviewReady` 被留在内核末端，而 Commit 在独立 Review 模块中完成，避免“Dream 完成即自动写入”的错误心智模型。

## 9. 为什么证据链用抽屉

Guided Demo 的主任务是理解故事，不应因为跳到独立证据页丢失当前方案、步骤和比较上下文。P0 Evidence Drawer 在当前卡片上展开，使用 `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef`：它证明 V3 旧房型容量为 3、因此需要换房，不把该来源冒充为假设分支容量 4 的库存证明。Scenario 的 Hypothetical 指标留在方案卡；完整 Scenario/Hypothesis/Conflict 图谱属于领域模型与后续探索能力。

P0 验收不以“页面很多”为目标，而以从选中方案两次交互内到达这条基线风险原始证据为目标；不能把单条链扩写成“任一约束均已提供 UI 入口”。

## 10. 为什么 UI 动画与计算耗时分离

确定性内核可能瞬间完成，如果直接切屏，观众看不懂流程；如果强制等待，又会把戏剧化延迟冒充计算量。当前 P0 用可跳过、支持 reduced motion 的阶段轨迹表达过程；默认调度可即时完成，不承诺固定 3–5 秒动画。

每个 StageResult 记录 deterministic duration units，界面只把它解释为稳定工作量单位，不写成真实 wall-clock duration。性能若要测量，必须由独立基准对 `runDream` 采集 wall-clock telemetry，且不含 UI 轨迹；当前界面数字不能证明性能达标。

## 11. 为什么 Proposal / Review / Commit 和 CAS

Dream Run 与用户点击接受之间可能有新 Episode、库存过期或 plan head 改变。仅凭“这个 Proposal 当时有效”不足以提交。CAS 重新检查 head、冻结快照、事实闭包、expiry、Scenario 可行性、validation signature 和 idempotency key。

这让异步 Dreaming 可以安全失败：旧 Proposal 变 stale，用户重算或显式 rebase，而不是把旧结论强行写进新计划。

## 12. 为什么三类签名与 append-only Undo

如果 Undo 把所有 hash 恢复成过去值，审计系统会假装“接受从未发生”。因此：

- Plan Content Signature 表达现在的业务内容；Undo 应恢复 V3 值。
- Dream Output Signature 表达冻结输入下的计算结果；Review 不应改变它。
- Audit Signature 表达完整决定历史；Accept 和 Undo 都应推动它前进。

有后继版本时不静默 Undo，是为了避免删除后继依赖。领域协议要求返回 resolution requirement；cascade invalidate 与从父版本分支是协议扩展。当前 P0 只展示被禁用的扩展选项并允许安全取消，不执行 cascade/branch。

## 13. 为什么明确“合成、未预订”

OTA 数字非常像真实报价。只在首页写一次警告不足，因为单张方案卡可能被截图、分享或脱离上下文。每个方案、accepted 状态和最终文案都需要重复：Synthetic Data、asOf、expiresAt、未预订。

这既是安全控制，也是 Demo 诚信：我们证明的是记忆与决策架构，不是供应能力。

## 14. 视觉与角色设计

- 清醒层使用暖纸色，Dream Run 使用夜色，但状态同时有文字/图标，不能只依赖颜色。
- 桌面三栏服务讲解与工程追踪；移动端变为纵向卡片与底部审核动作。
- Product/Engineer 切换不重置步骤、分支、证据抽屉或 run 状态，表达“同一场梦，两种视角”。
- 编辑部式信息设计优先于霓虹“AI 魔法”，让证据、时间和取舍成为视觉中心。

## 15. 成功与失败的定义

成功不是“模型写出更动人的报告”，而是：

- 3 个已知风险全部发现且证据完整；
- 2 个方案数字精确、硬冲突为 0；
- 候选记忆不越权；
- 过期、篡改、并发和 Adapter 故障安全关闭；
- 接受只创建 Draft，撤销内容可回退、审计不可擦除；
- PM 和工程能从同一界面分别理解用户价值与系统契约。

失败包括：把模拟写成事实、把 candidate 自动晋升、把动画写成性能、把合成报价写成实时、把设计规格写成测试通过。

当前 P0 可执行成功路径严格限于 Start、skip、choose、evidence、accept、confirm 与 Plan/Memory 两类 Undo。edit/reject/defer/delete、公开 Replay/Cancel/Reset、Sidecar switch、cascade/branch 是协议扩展；将其中任一项口述成已经可点击，同样属于 Demo 失败。

## 16. 接受标准、非目标与证据

设计验收要求每项核心决定都能回到 [PRD](PRD.md) 的用户任务、[RESEARCH.md](RESEARCH.md) 的证据等级、[ARCHITECTURE.md](ARCHITECTURE.md) 的边界和 [EVALUATION.md](EVALUATION.md) 的测试。P0 不实现多 Agent 世界模型、通用知识图、真实 OTA、自动交易或生产权限系统，也不声称 Dreaming 是统一标准或人类意识模拟。
