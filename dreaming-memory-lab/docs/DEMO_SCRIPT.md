# OTA Dreaming Memory Lab 演示脚本

> **Status:** 固定讲解脚本与点击路径；只有 UI/E2E 实际提供对应控件后，才能作为可执行演示证据。<br>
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
3. 选择 `Local Deterministic`，关闭真实网络或启用 E2E 网络拦截。
4. 点击“重置东京演示”；确认页头显示 `Synthetic Data · 未预订`。
5. 确认 Plan V3 总价 ¥18,250、房间容量 3、Day 2 11.8 km。
6. 确认 Guided Demo 回到 `1/5`，证据抽屉关闭，Product View 选中。
7. 演示 5 分钟版时不要临时切 sidecar；sidecar 只在技术问答中展示失败边界。

若当前 UI 没有上述标签或操作，使用本文作为产品脚本而不是伪称点击已存在；演示前应以实际 E2E 定位符更新按钮名称。

## 2. 精确 5 分钟脚本

### 0:00–0:30｜Step 1/5：先给结果钩子

**操作**：点击“开始 5 分钟演示”，停留在结果钩子卡。

**讲稿**：

> 这是一个 OTA 旅行 Agent 的 Dreaming Demo。它昨夜没有替用户预订任何东西，而是发现旧东京计划里 3 个风险，模拟出 2 个安全分支，等待人审核。普通摘要只会复述“奶奶加入、膝盖不适”；Dreaming 会把它们变成约束，回查旧计划、验证动态库存，再形成可撤销草案。全部价格和库存都是合成数据。

**屏幕证据**：`3 个风险 / 2 个安全分支 / 0 次外部操作`；Synthetic / 未预订。

### 0:30–1:05｜Step 2/5：Awake Context

**操作**：点击“下一步”。依次指向 Plan V3、Episode 时间线和 Trigger Card。

**讲稿**：

> 当前是上海到东京 6 日 Plan V3，两位成人加一名 6 岁儿童，总价 ¥18,250。9 条不可变 Episode 里新增了“奶奶加入”和“膝盖不适”。Dream Run 固定在 2026 年 9 月 1 日 21:30，冻结 Plan、事件、库存、时钟、种子和规则。生产触发可以来自空闲、事件阈值、计划变化或手动；今天用手动模式。

**屏幕证据**：9 Episodes；fixed clock；seed `tokyo-family-2026-v1`；inventory expiry `2026-09-02 20:00 +08:00`。

### 1:05–1:45｜Step 3/5：Dream Run

**操作**：点击“开始 Dream”。Product View 指向 Recall → Reconcile → Imagine → Wake；随后打开 Engineer Drawer，快速滑过 11 个阶段，再关回 Product View。

**讲稿**：

> 产品只看四步：回忆、校对、推演、醒来。工程视角是 Freeze、Replay、Extract、Consolidate、Resolve、Incubate、Simulate、Critique、Rank、Wake、ReviewReady。注意屏幕区分了真实内核耗时和可跳过的演示回放；动画不是计算性能。相同 manifest 重放会得到相同 Dream Output Signature。

**屏幕证据**：4 个宏阶段；11 个 runtime stages；真实耗时；Local Deterministic；input/output signatures。

### 1:45–3:25｜Step 4/5：Wake Report、方案比较与证据

**操作**：点击“下一步”。先扫 3 个冲突，再在方案对比中选中“舒适优先”；打开容量冲突的“查看证据”，展示链路后关闭 Drawer；最后指向 Candidate Memory。

**讲稿**：

> 9 条 Episode 整理成 12 条 Claims，发现 3 个冲突：房间只能住 3 人；Day 2 要走 11.8 公里且有不可避免楼梯；合成的“湾岸数字艺术馆”周二闭馆。系统形成 3 个假设，再淘汰硬失败分支，保留 2 个可行 Proposal。

> 极简变更是 ¥18,870、Day 2 6.4 公里；舒适优先是 ¥19,330、4.1 公里。两者容量都是 4、楼梯和闭馆为 0、硬约束违反为 0。这里不是模型自由打分：人数、价格、容量、营业日和步行由确定性内核验证。

> 每条建议都能从 Proposal 追到 Scenario、Claim、EvidenceAnchor 和原始 SourceRef；Anchor 还校验原文位置、hash、归一化值和谓词。旁边这条“家庭旅行偏好低步行和下午留白”只是 Candidate Memory，置信度 0.7、30 天到期，未确认前不参与规划或排序。

**屏幕证据**：`9 → 12 → 3 → 3 → 2 → 2`；两个方案精确数字；Evidence Drawer；Candidate `needs_confirmation`。

### 3:25–4:50｜Step 5/5：Review、V4 Draft 与双重 Undo

**操作**：点击“接受舒适优先”；指向 Plan V4 Draft 与签名卡。然后单独点击 Candidate Memory 的“确认，仅家庭旅行”；再点击“撤销计划变更”，最后点击“撤销记忆确认”。

**讲稿**：

> 接受前系统重新检查当前 plan head、冻结快照、必要前提是否仍有效、Scenario 是否零硬冲突，以及 validation signature 和 idempotency key。通过后只生成 `plan_version_tokyo_v4_draft`，没有订单、付款或外部写入。

> 记忆确认是另一条审核记录，作用域只有 family-trip。现在先 Undo 计划：Plan Content Signature 恢复 V3，但 Audit Signature 继续前进，因为接受与撤销都没有被抹掉。再单独 Undo 记忆，证明 Plan 与 Memory 可以分别治理。若计划已有后继版本，系统不会静默回退，而会要求 cascade、branch 或 cancel。

**屏幕证据**：V4 Draft / 未预订；三签名；V3 content 恢复；Audit 前进；两类独立 ReviewActions。

### 4:50–5:00｜收束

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
6. 说明 sidecar 仅 `127.0.0.1`、软 candidate、严格 schema、无静默 fallback。

## 5. 常见问答

**Q：这和摘要有什么不同？**<br>
A：摘要复述事件；这里把事件转为带时间和来源的事实/约束，检查旧计划，模拟分支，再经过人工审核和版本提交。

**Q：方案是 LLM 算的吗？**<br>
A：P0 的金额、步行、容量、营业和硬约束由本地确定性内核计算。可选 LLM 只提议受限软候选，不能改变这些真值。

**Q：为什么没有自动预订？**<br>
A：Dreaming 是后台推演，不应扩大行动权限。动态库存还可能过期，因此 Demo 明确停在 Draft。

**Q：长期记忆会不会越记越错？**<br>
A：推断先进入 Candidate Memory，显示证据、作用域、用途和过期时间；确认后才晋升，删除/撤销会使依赖失效。

**Q：Dreaming 是行业标准吗？**<br>
A：不是。它是多家产品对不同后台综合机制使用的共同隐喻；本项目阶段和 schema 是自己的可审计实现。

**Q：为什么当前候选没有反例？**<br>
A：schema 支持 counter evidence，但当前黄金 fixture 没有来源闭包完整的商务独行 Episode，因此运行时如实为 0，不伪造证据。

## 6. 故障恢复脚本

- **Dream 失败：** 说“失败是可见状态；系统保留上一稳定 projection，没有部分 Proposal”，点击“切回 Local Deterministic / 重试”。
- **动画卡顿：** 点击“跳过回放”，直接展示已完成的真实 kernel 结果；不要把动画问题说成计算问题。
- **Proposal 过期：** 展示“需刷新”，解释 expiry 是执行门，重置 fixture 后重跑。
- **按钮/状态与脚本不符：** 停止宣称该路径已实现，改为用设计稿讲预期流程，并记录为 UI/E2E 验收缺口。
- **现场网络不可用：** 正常继续；默认 Demo 本来就应断网运行。

## 7. 演示验收、非目标与证据

彩排时用秒表从点击“开始 5 分钟演示”计到固定结尾，目标 `5:00 ± 10 秒`；30 秒版目标 `0:30 ± 3 秒`。所有数字与 [PRD golden truth](PRD.md#4-黄金场景与真值) 一致，点击路径由目标提交上的 [E2E](EVALUATION.md#7-e2e-场景) 证明。脚本不授权接真实 OTA、执行预订或掩盖测试/界面缺口。
