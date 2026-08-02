# OTA Dreaming Memory Lab 演示脚本

> **Status:** 当前 P0 可点击讲解脚本；最终可执行性仍以目标构建的 UI/E2E 为证据。<br>
> **Audience:** AI 产品经理、团队负责人、售前/内部分享者、技术讲解者与评审者。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 一个精确 5 分钟 Guided Demo、一个 30 秒电梯版、演示前检查、失败恢复与问答要点。<br>
> **Decisions:** 先讲结果差异，再展示输入、计算、证据、审核和 Undo；全程强调合成/未预订；产品与工程共用同一 run。<br>
> **Acceptance criteria:** 5:00 内完成 5 步主故事；30 秒版说清价值与边界；数字、对象计数、签名和动作均与 golden oracle 一致。<br>
> **Non-goals:** 现场接真实 LLM/OTA、即兴改变 fixture、把动画冒充性能、演示自动预订。<br>
> **Evidence/links:** [PRD](PRD.md) · [评测](EVALUATION.md) · [架构](ARCHITECTURE.md) · [安全](SECURITY_AND_PRIVACY.md)

## 1. 演示前 2 分钟检查

1. 在项目目录执行 `npm run verify`；若未通过，明确说明失败范围，不说“已完整跑通”。
2. 执行 `npm run dev`，打开终端给出的 `127.0.0.1` 地址。
3. 使用预演浏览器上下文打开页面，确认 Guided Demo 位于 `1/5`。当前 P0 没有公开 Reset，不能把 Store reset 写成可点击按钮。
4. 确认页头显示 `Synthetic Data`、全程未预订与本地确定性模拟器边界。
5. 在预演上下文进入 Awake，确认 Plan V3 总价 ¥18,250、房间容量 3、Day 2 11.8 km；随后关闭它，另开无该站点状态的新上下文作为正式演示，并再次确认位于 `1/5`。
6. 5 分钟主路径固定使用 Local Deterministic；当前 P0 没有 Sidecar 模式选择器。
7. 若要证明断网请求数为 0，使用目标构建的 E2E 网络拦截记录，不能用界面中的 `外部操作 0` 代替浏览器网络证据。

业务闭环只包含 Start/skip/choose/evidence/accept/confirm/two undos；“开始 5 分钟演示”、打开/关闭 Drawer 与“进入审核与版本”只是讲解导航。公开 Replay/Cancel/Reset、Sidecar 切换、edit/reject/defer/delete 与 cascade/branch 均不进入本次主路径。若目标构建的按钮名称不同，按实际 E2E 定位符更新脚本，不伪称控件存在。

## 2. 精确 5 分钟脚本

### 0:00–0:30｜Step 1/5：先给结果钩子

**操作**：先停留在起始页，指向 `3 个风险 / 2 个安全分支 / 0 次外部操作`。讲完结果钩子后点击“开始 5 分钟演示”，进入 Awake Context。

**讲稿**：

> 这是一个 OTA 旅行 Agent 的 Dreaming Demo。它昨夜没有替用户预订任何东西，而是发现旧东京计划里 3 个风险，模拟出 2 个安全分支，等待人审核。普通摘要只会复述“奶奶加入、膝盖不适”；Dreaming 会把它们变成约束，回查旧计划、验证动态库存，再形成可撤销草案。全部价格和库存都是合成数据。

**屏幕证据**：`3 个风险 / 2 个安全分支 / 0 次外部操作`；Synthetic / 未预订。

### 0:30–1:05｜Step 2/5：Awake Context

**操作**：依次指向 Plan V3、Episode 时间线和 Trigger Card；本段结尾点击 `Start Dream`。

**讲稿**：

> 当前是上海到东京 6 日 Plan V3，两位成人加一名 6 岁儿童，总价 ¥18,250。9 条不可变 Episode 里新增了“奶奶加入”和“膝盖不适”。Dream Run 固定在 2026 年 9 月 1 日 21:30，冻结 Plan、事件、库存、时钟、种子和规则。生产触发可以来自空闲、事件阈值、计划变化或手动；今天用手动模式。

**屏幕证据**：9 Episodes；fixed clock；seed `tokyo-family-2026-v1`；inventory expiry `2026-09-02 20:00 +08:00`。

### 1:05–1:45｜Step 3/5：Dream Run

**操作**：在 Dream Run 页面指向 Recall → Reconcile → Imagine → Wake；点击“打开工程轨迹”，快速滑过 11 个阶段与签名，再点击“关闭”；最后点击“跳过回放并查看醒来报告”。

**讲稿**：

> 产品只看四步：回忆、校对、推演、醒来。工程视角是 Freeze、Replay、Extract、Consolidate、Resolve、Incubate、Simulate、Critique、Rank、Wake、ReviewReady。工程轨迹中的 duration unit 是确定性工作量单位，不是 wall-clock duration，也不是性能结论。相同 manifest 的签名一致性由领域重放测试验证，当前主路径不点击公开 Replay。

**屏幕证据**：4 个宏阶段；11 个 runtime stages；deterministic duration units；Local Deterministic；input/output signatures。

### 1:45–3:20｜Step 4/5：Wake Report、方案比较与证据

**操作**：先扫 3 个冲突；点击“选择舒适优先”；点击该卡片的“查看为何需要换房的基线风险证据”，展示链路后点击“关闭”；最后指向 Candidate Memory，再点击“进入审核与版本”。

**讲稿**：

> 9 条 Episode 整理成 12 条 Claims，发现 3 个冲突：房间只能住 3 人；Day 2 要走 11.8 公里且有不可避免楼梯；合成的“湾岸数字艺术馆”周二闭馆。系统形成 3 个假设，再淘汰硬失败分支，保留 2 个可行 Proposal。

> 极简变更是 ¥18,870、Day 2 6.4 公里；舒适优先是 ¥19,330、4.1 公里。两者容量都是 4、楼梯和闭馆为 0、硬约束违反为 0。这里不是模型自由打分：人数、价格、容量、营业日和步行由确定性内核验证。

> 当前抽屉诚实展示 `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef`：原始容量 `3` 证明 V3 旧房型存在风险，不证明假设分支的房型库存为 `4`；分支容量与其他模拟指标在方案卡中单独标为 Hypothetical。Anchor 还校验原文位置、hash、归一化值和谓词。旁边这条“家庭旅行偏好低步行和下午留白”只是 Candidate Memory，领域目标置信度为 0.7、30 天到期，未确认前不参与规划或排序。

**屏幕证据**：`9 → 12 → 3 → 3 → 2 → 2`；两个方案精确数字；基线风险 Evidence Drawer；Candidate `needs_confirmation`。`confidence=0.7` 是否已在目标构建显示，须以该构建的 UI/E2E 为准。

### 3:20–4:45｜Step 5/5：Review、V4 Draft 与双重 Undo

**操作**：点击“接受为 V4 草案”；指向 Plan V4 Draft 与签名卡。然后点击“单独确认 Candidate Memory”；再点击“撤销 Plan V4 Draft”，最后点击“撤销已确认记忆”。

**讲稿**：

> 接受前系统重新检查当前 plan head、冻结快照、必要前提是否仍有效、Scenario 是否零硬冲突，以及 validation signature 和 idempotency key。通过后只生成 `plan_version_tokyo_v4_draft`，没有订单、付款或外部写入。

> 记忆确认是另一条审核记录，作用域只有 family-trip。现在先 Undo 计划：Plan Content Signature 恢复 V3，但 Audit Signature 继续前进，因为接受与撤销都没有被抹掉。再单独 Undo 记忆，证明 Plan 与 Memory 可以分别治理。后继版本的 cascade/branch 属于协议扩展，当前 P0 只说明该边界，不在主路径执行。

**屏幕证据**：V4 Draft / 未预订；三签名；V3 content 恢复；Audit 前进；两类独立 ReviewActions。

### 4:45–5:00｜收束

**操作**：停在最终状态卡。

**固定结尾**：

> V4 草案已被安全验证；未发生预订或外部写入。Undo 恢复了 V3 的 Plan Content，Audit 仍完整保留。这个 Demo 的重点不是“模型记得更多”，而是“系统知道什么能信、何时过期、谁来决定”。

## 3. 30 秒电梯版

### 0:00–0:05

> 奶奶临时加入东京家庭旅行且膝盖不适，旧计划却仍是 3 人房、11.8 公里步行和周二闭馆景点。

### 0:05–0:15

> Dreaming 冻结 9 条事件，形成 12 条事实，发现 3 个冲突，并在无外部写权限的沙盒里给出两个零硬冲突分支：¥18,870 的极简方案和 ¥19,330 的舒适方案。

### 0:15–0:24

> 每个 Proposal 都能追到原始证据、时效和计划 diff；候选长期偏好被隔离，未确认前不影响规划。

### 0:24–0:30

> 接受只创建 V4 Draft，未预订；Undo 恢复 V3 内容却保留审计。这就是“可验证地醒来”，不是聊天摘要。

## 4. 技术评审加讲 90 秒

若听众是研发，在 5 分钟后追加：

1. 指向 manifest：fixed clock、timezone、seed、engine/rule/schema、adapter meta、watermark。
2. 说明同步 Freeze 在第一个 await 前完成，并拒绝 accessor/circular；运行中新事件只标 `new_events_pending`。
3. 说明 factual premises 不含 `sim_`；只有 feasible + zeroHardConflict 才形成 Proposal。
4. 展示 `basePlanVersionId/inputSnapshotSignature/requiredPremiseIds/earliestPremiseExpiry/validationSignature/idempotencyKey`。
5. 解释三签名：content 可回退、dream output 稳定、audit 只前进。
6. 说明 SidecarAdapter 契约仅允许 `127.0.0.1`、软 candidate、严格 schema、无静默 fallback；公开 Sidecar 切换不属于 P0 UI。

## 5. 常见问答

**Q：这和摘要有什么不同？**<br>
A：摘要复述事件；这里把事件转为带时间和来源的事实/约束，检查旧计划，模拟分支，再经过人工审核和版本提交。

**Q：方案是 LLM 算的吗？**<br>
A：P0 的金额、步行、容量、营业和硬约束由本地确定性内核计算。可选 LLM 只提议受限软候选，不能改变这些真值。

**Q：为什么没有自动预订？**<br>
A：Dreaming 是后台推演，不应扩大行动权限。动态库存还可能过期，因此 Demo 明确停在 Draft。

**Q：长期记忆会不会越记越错？**<br>
A：推断先进入 Candidate Memory，目标 UI 展示证据、作用域、用途、置信度和过期时间；当前 P0 只支持独立确认与撤销确认。reject/defer/delete 及其依赖失效属于协议扩展。

**Q：Dreaming 是行业标准吗？**<br>
A：不是。它是多家产品对不同后台综合机制使用的共同隐喻；本项目阶段和 schema 是自己的可审计实现。

**Q：为什么当前候选没有反例？**<br>
A：schema 支持 counter evidence，但当前黄金 fixture 没有来源闭包完整的商务独行 Episode，因此运行时如实为 0，不伪造证据。

## 6. 主路径外的安全状态预览

其中“Adapter 超时”和“库存过期”只切换 fail-closed 预览，不调用 Sidecar、不重跑 Dream，也不修改 Plan、Memory、可信 projection 或审核账本；其余条目是讲解者的安全操作说明：

- **Dream/Adapter 失败边界：** 在 Review 页点击“Adapter 超时”失败预览，说“系统保留可信 projection，没有部分提交”，再点击“清除预览并保留可信投影”。这不是一次真实 Sidecar 调用或模式切换。
- **阶段轨迹卡顿：** 点击“跳过回放并查看醒来报告”，直接展示已完成的确定性结果；不要把 UI 轨迹或 duration units 说成计算耗时。
- **Proposal 过期：** 点击“库存过期”失败预览，解释 expiry 是提交门，再清除预览；公开 Reset/重跑恢复不是当前 P0 点击路径。
- **按钮/状态与脚本不符：** 停止宣称该路径已实现，改为用设计稿讲预期流程，并记录为 UI/E2E 验收缺口。
- **现场网络不可用：** 正常继续；默认 Demo 本来就应断网运行。

## 7. 演示验收、非目标与证据

彩排时从起始页结果钩子开始计时，到固定结尾不超过 `5:00`；若从点击“开始 5 分钟演示”才计时，只会更短。30 秒版目标 `0:30 ± 3 秒`。所有数字与 [PRD golden truth](PRD.md#4-黄金场景与真值) 一致，点击路径由目标提交上的 [E2E](EVALUATION.md#7-e2e-场景) 证明。公开 Replay 不进入主路径；脚本不授权接真实 OTA、执行预订或掩盖测试/界面缺口。
