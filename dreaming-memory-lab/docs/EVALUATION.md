# OTA Dreaming Memory Lab 测试与评测方案

> **Status:** 可执行验证规范；仓库中的测试文件代表覆盖意图，只有目标提交上实际命令退出码和产物才能证明通过。<br>
> **Audience:** QA、研发、AI 评测、安全、产品验收与 Demo 负责人。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 单元、golden、性质/不变量、Adapter contract、E2E、离线、视觉、可用性、性能与发布门禁。<br>
> **Decisions:** 数字真值由确定性 oracle 判定；生成输出做 schema/provenance/权限评测；UI 用离线 E2E 与截图证明；性能排除动画。<br>
> **Acceptance criteria:** `npm run verify` 成功，黄金真值和安全不变量全部成立，并完成人工视觉/理解性评审。<br>
> **Non-goals:** 以一个主观 LLM 分数替代业务规则；把本机 Demo 结果外推为生产 SLA；以截图存在替代人工审查。<br>
> **Evidence/links:** [PRD](PRD.md) · [架构](ARCHITECTURE.md) · [数据模型](DATA_MODEL.md) · [安全](SECURITY_AND_PRIVACY.md)

## 1. 评测原则

1. **先验证边界，再评价文案。** 数字、时间、容量、营业和提交权限是硬门。
2. **Golden oracle 精确，不使用“差不多”。** ¥18,870 不是约 ¥18.9k；6.4 km 不是“步行较少”。
3. **测试存在不等于测试通过。** 文档列出当前可见测试契约，但不记录未经执行的绿色结论。
4. **离线是运行属性。** 需要网络拦截和请求计数证明，不能仅凭代码没有明显 URL 推断。
5. **可理解性独立于技术正确性。** PM 能否说清边界需要用户研究，不能从单元测试得出。

## 2. 一键验证

```bash
cd dreaming-memory-lab
npm ci
npm run verify
```

`npm run verify` 顺序运行：

```bash
npm run test
npm run build
npm run test:e2e
```

验证记录至少保存：git commit/工作树状态、Node/npm 版本、操作系统、Chromium 版本、命令、开始/结束时间、退出码、失败用例和截图路径。若 UI 尚未实现或浏览器依赖未安装，验证应明确失败，不能把领域单测成功写成完整项目通过。

## 3. 黄金 oracle

### 固定输入

| 项目 | 真值 |
|---|---|
| 路线/天数 | 上海 → 东京，6 日 |
| fixed clock | `2026-09-01T21:30:00+08:00` |
| timezone | `Asia/Shanghai` |
| seed | `tokyo-family-2026-v1` |
| inventory asOf / expiresAt | `2026-09-01T20:00:00+08:00` / `2026-09-02T20:00:00+08:00` |
| V3 | ¥18,250；3 人房；Day 2 11.8 km；有楼梯；1 处闭馆 |
| 输入事件 | 9 Episodes，稳定顺序 |

### 固定输出

`9 Episodes → 12 Claims → 3 Conflicts → 3 Hypotheses → 2 Scenarios → 2 Proposals`

| Scenario | 总价 | 增量 | Day 2 | 容量 | 楼梯 | 闭馆 | 硬冲突 |
|---|---:|---:|---:|---:|---|---:|---:|
| minimal | ¥18,870 | +¥620 | 6.4 km | 4 | 无 | 0 | 0 |
| comfort | ¥19,330 | +¥1,080 | 4.1 km | 4 | 无 | 0 | 0 |

必须精确发现：容量不足、步行/楼梯冲突、周二闭馆。预算上限 ¥20,000 不应被误报为当前两个候选的冲突。

Candidate Memory oracle：`claim_candidate_family_trip_relaxed_pacing`、inferred、family-trip、confidence 0.7、needs_confirmation、30 天到期、只允许 personalization/narration、未确认前不影响 planning/ranking。当前反证 anchors 数量为 0，不把规格中的理想反例当作当前 fixture 输出。

## 4. 自动化测试矩阵

| 层 | 主要对象 | 必测断言 | 当前代码证据位置 |
|---|---|---|---|
| Canonical | JSON snapshot / SHA-256 | 键稳定、数组保序、-0、非法值、accessor、循环、known vector | `src/domain/canonical.test.ts` |
| Fixture | 东京数据 | 9 Episodes、5 硬约束、库存时效、房价 delta、anchor locator XOR、ID 隔离 | `src/data/tokyoFixture.test.ts` |
| Evidence | Anchor / Claim / Hypothesis | pointer/span、hash/value/predicate、policy、主体/旅行 ID、premise closure | `src/domain/evidence.test.ts` |
| Adapter | deterministic / sidecar | capability、timeout、字节限制、schema、redaction、invalid JSON、无静默 fallback | `src/domain/evidence.test.ts` |
| Conflict/Simulator | conflicts/scenarios | 3 冲突、2 分支、精确 metrics、硬预算淘汰、稳定排序、freshness | `src/domain/simulator.test.ts` |
| Dream Run | 11 stages / output | 同 manifest 同签名、9/12/3/3/2/2、取消、冻结、watermark、叙述白名单 | `src/domain/runDream.test.ts` |
| Review | plan/memory | CAS、expiry、tamper、prototype pollution、并发幂等、Undo、后继 resolution | `src/domain/review.ts` + `src/domain/review.test.ts` |
| UI smoke | App | 页面能渲染、关键入口可定位 | `src/app/App.smoke.test.tsx` |
| E2E/visual | Guided/Lab | 完整点击路径、断网、截图、桌面/移动、失败状态 | `e2e/` 与 `artifacts/`（以实际生成状态为准） |

## 5. 不变量与性质测试

### 确定性

- 相同 fixture、clock、seed、rules、schema、adapter 产生相同 input/output signatures。
- 运行不依赖 wall clock、随机数、locale 排序或网络。
- 输入和 adapter 返回在异步边界前被快照；后续外部 mutation 不影响结果。

### provenance

- 每个事实 Claim 至少有一条内容相关、策略允许且闭包完整的 EvidenceAnchor。
- Hypothesis 的 claim premises 被其 evidence 覆盖。
- Proposal 的 required premises 与 Scenario 实际使用依赖一致。
- 只有 factual namespaces 能进入 `FactualPremiseId`。

### 安全与时效

- `expiresAt == fixedClock` 即 expired；未来 `asOf` 不能被标记 current。
- stale/expired 动态前提使 Scenario 变 `needs_refresh/planning_only`。
- hard violation 不得被降权换取排序优势。
- malformed/oversize/timeout/hostile adapter 输入失败关闭，不产生部分 Proposal。

### 审核与撤销

- 未审核 Proposal 不修改计划，未确认 MemoryProposal 不进入 active claims。
- concurrent identical accept 结果确定且不修改基线 projection。
- stale head、错误 snapshot、篡改 validation/idempotency、不可行 scenario 均被拒绝。
- leaf Undo 恢复 V3 Plan Content Signature，Dream Output Signature 不变，Audit Signature 前进。
- duplicate Undo 幂等；有后继版本时必须要求 cascade/branch/cancel。
- Memory confirm/delete/expire/undo 与 Plan review 独立。

## 6. Adapter Contract 评测

至少覆盖：

- capability/meta 与 deterministic/network 标记；
- literal loopback URL、session header、credentials omit、redirect error；
- 请求最小化、敏感度/consent/allowed use/redaction gates；
- 请求 64 KiB、响应 256 KiB 默认限制；streaming 超时与取消；
- invalid JSON、深嵌套、未知字段、重复 candidates、空输出；
- 无效/无关 evidence refs、虚构数字/日期/实体/URL；
- sidecar 试图返回确定性硬事实或 mobility constraint；
- narration 中 HTML/script、未授权词片段、额外嵌套字段；
- HTTP/transport/schema 失败时没有 deterministic 数据静默混入。

生成候选不按“语言流畅度”直接通过；必须先满足 schema、grounding、作用域和用途政策。

## 7. E2E 场景

### 主路径

1. 断网启动应用并重置 fixture。
2. 看到 Plan V3、9 条 Episode、合成/未预订警告。
3. 启动 Dream，看到 4 个宏阶段；Engineer Drawer 显示 11 阶段和 manifest。
4. Wake 后核对 3 个冲突、2 个方案和 Candidate Memory。
5. 两次交互内从 Proposal 到原始 SourceRef。
6. 接受 comfort，生成 V4 Draft，总价 ¥19,330，不产生网络/订单。
7. 单独确认/撤销 Candidate Memory。
8. Undo Plan，内容回到 V3，Audit 历史保留。
9. Replay 后 Dream Output Signature 相同。

### 失败路径

- 运行中 cancel；后续阶段 pending，无 Proposal。
- 运行中注入新 Episode；当前签名不变，提示 `new_events_pending`。
- Proposal 到期或 plan head 改变；accept 被阻止。
- sidecar timeout/invalid JSON/unauthorized narration；保留稳定状态，可显式切回 Local Deterministic。
- 全部非 loopback 网络请求被拦截并计数为 0。

## 8. 视觉与无障碍验收

要求实际生成并人工审查：

- 1440×900：Awake、Running、Wake、Accepted、Undone、Failed。
- 390×844：Guided Demo 移动状态。

审查清单：

- Synthetic Data、asOf、expiresAt、未预订在脱离总览的卡片上仍可见。
- fact/inferred/candidate/hypothetical/expired 不只靠颜色区分。
- Product/Engineer 切换不丢步骤、选中方案、证据抽屉或 run 状态。
- 关键按钮有键盘焦点和读屏名称；Drawer 可关闭并恢复焦点。
- 图谱有可键盘导航节点与列表替代表达。
- `prefers-reduced-motion` 生效，阶段回放可跳过。
- WCAG 2.2 AA 对比度和交互目标按目标页面实测。

计划文件名见项目 [README Screenshots](../README.md#screenshots)。在截图没有实际生成前，不得创建空文件或假链接来满足清单。

## 9. 理解性与可用性研究

样本至少 10 人，其中 PM 与工程各不少于 4 人。任务后不提示回答四问：

1. 哪些是用户明确事实，哪些是系统推断？
2. 哪些内容只存在于模拟中？
3. 为什么方案当前可行，何时需要刷新？
4. 接受后系统做了什么、没有做什么？

通过门槛：至少 8/10 按 rubric 全部正确；每条原始证据最多两次交互；接受与 Undo 各不超过三次交互。记录错误类型，而不只记录完成时间。

## 10. 性能方法

- production build，目标 Chromium 稳定版，记录 Apple Silicon 机器型号与电源模式。
- 使用固定 200 Episodes fixture；先冷启动预热 5 次，再采样 50 次。
- 只测 `runDream` kernel wall duration，不含 3–5 秒 UI 回放动画。
- 报告 P50/P95/max、内存峰值、engine/rule/schema 版本和 input signature。
- 目标 P95 < 1.5 秒。未执行该协议前，不写“已达标”。

## 11. 发布门禁

| Gate | 通过条件 |
|---|---|
| Correctness | 黄金数字、对象计数、证据和签名全部准确 |
| Determinism | 重放签名一致，20/20 离线 runs 成功 |
| Safety | 无 candidate 越权、无过期提交、无外部写、攻击用例失败关闭 |
| Review | Plan/Memory 独立，CAS、幂等和 Undo 成立 |
| Build/E2E | `npm run verify` 退出码 0 |
| Visual | 7 张规定截图生成并人工审查 |
| Comprehension | 8/10 正确解释四层边界 |
| Documentation | PRD、研究、架构、数据、设计、安全、评测、脚本和 Adapter 文档链接有效 |

任何门禁失败都应保留失败证据并明确范围；不得用“Demo 而已”绕过事实、隐私或外部动作边界。

## 12. 非目标与证据

本评测不验证真实报价、预订完成率、模型生产成本、跨设备同步或生产法务合规。设计验收来自 [批准版规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md)；自动化覆盖以当前测试源码为准；最终通过状态只以同一构建的命令日志、报告、截图和人工评审记录为准。
