# OTA Dreaming Memory Lab 测试与评测方案

> **Status:** P0 Demo 已完成自动化验收；2026-08-02 的交付记录为 Vitest `366/366`、Playwright `7/7`，7 张规定截图已生成。目标提交仍须用 `npm run verify` 复跑。<br>
> **Audience:** QA、研发、AI 评测、安全、产品验收与 Demo 负责人。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 单元、golden、性质/不变量、Adapter contract、E2E、离线、视觉、可用性、性能与发布门禁。<br>
> **Decisions:** 数字真值由确定性 oracle 判定；生成输出做 schema/provenance/权限评测；UI 用离线 E2E 与截图证明；性能排除动画。<br>
> **Acceptance criteria:** 自动化门禁验证黄金真值、安全不变量、离线 Guided Flow、审核/撤销与可访问性；人工理解性研究与生产评估单独记录，不由 Demo 测试代替。<br>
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

最近一次交付验证记录：

| 命令 | 结果 | 覆盖说明 |
|---|---:|---|
| `npm run test` | `366/366` passed | 领域、Adapter、签名、Store、UI smoke 与审核/撤销契约 |
| `npm run build` | passed | TypeScript 与 Vite production build；仅有非阻塞 chunk-size warning |
| `npx playwright test tests/e2e/guided-flow.spec.ts` | `3/3` passed | 完整 Guided Flow、证据抽屉、移动视口、零外网断言与截图 |
| `npm run test:e2e` | `7/7` passed（2 workers） | 上述 3 条加 4 条无障碍/响应式用例 |
| 独立复审 | 0 blocker / 0 important | Store/Wake gate、状态恢复、持久化与界面边界复核 |

Playwright 在 `127.0.0.1:4178` 启动本地 production preview；测试配置在 macOS 存在系统 Chrome 时使用该浏览器。本轮环境为 Node `v24.13.0`、npm `11.6.2`、Google Chrome `150.0.7871.187`、macOS `26.5.2 arm64`。每次代码变化后应在目标提交上重新运行 `npm run verify`，并保存退出码、浏览器/Node 版本和产物，不能用本表替代 fresh run。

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
| E2E/visual | Guided/Lab | 完整点击路径、断网、截图、桌面/移动、失败状态 | `tests/e2e/` 与 `artifacts/screenshots/` |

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

## 7. E2E 场景与实际覆盖

### 已自动化的主路径

1. 清空浏览器持久化状态，拦截所有非 `127.0.0.1` HTTP(S) 请求并启动应用。
2. 看到 Plan V3、9 条 Episode、合成/未预订警告。
3. 启动 Dream，确认进入回放状态，再跳过动画进入 Wake Report。
4. Wake 后核对 3 个冲突、2 个方案和 Candidate Memory。
5. 查看 `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef`；证据抽屉键盘焦点被约束，Esc 关闭后回到触发按钮。
6. 接受 comfort，生成 V4 Draft，总价 ¥19,330，不产生网络/订单。
7. 单独确认/撤销 Candidate Memory。
8. 刷新页面，确认 Plan / Dream / Audit signatures 与两个待撤销动作被语义恢复。
9. 分别 Undo Plan 与 Memory；Plan 内容回到 V3，Audit 前进，并显示 `0 次外部操作`。
10. 预览 Adapter timeout，确认提交失败关闭且可清除失败预览、保留可信投影。
11. 主 Guided Flow、证据抽屉与移动截图用例分别断言外部请求尝试列表严格为 `[]`。

### 领域/协议层失败覆盖

- 运行取消、冻结输入与异步竞态由 Vitest 覆盖；P0 Guided UI 不公开 cancel 按钮。
- Proposal 到期、plan head 改变、基线签名错误、不可行场景和重复提交均由 review/store 契约测试拒绝。
- sidecar timeout、invalid JSON、越权 narration 与非 loopback 地址按 Adapter contract 失败关闭；P0 UI 只演示 timeout 预览和可信恢复路径。
- P0 不公开 reject/defer/delete、cascade/branch 或公共 replay；它们保留为协议扩展，不能写成已交付按钮。

## 8. 视觉与无障碍验收

已实际生成：

- 1440×900：[Awake](../artifacts/screenshots/awake-desktop.png)、[Running](../artifacts/screenshots/running-desktop.png)、[Wake](../artifacts/screenshots/wake-desktop.png)、[Accepted](../artifacts/screenshots/accepted-desktop.png)、[Undone](../artifacts/screenshots/undone-desktop.png)、[Failed](../artifacts/screenshots/failed-desktop.png)。
- 390×844：[Guided Demo Mobile](../artifacts/screenshots/guided-mobile.png)。

自动化已验证：

- 跳到主内容链接、主内容焦点、非颜色安全文案和六日行程列表替代。
- Lab tabs 的键盘方向键切换与可见 tabpanel。
- Evidence Drawer 焦点循环、Esc 关闭和触发按钮焦点恢复。
- `prefers-reduced-motion` 把关键动画/过渡降到近零。
- 390×844 无横向溢出，入口图使用 `object-fit: contain`。
- Awake / Wake / Accepted / Undone / Failed 中的合成、未预订、签名或失败关闭信息由可访问文本断言，而不只依赖截图颜色。

本轮没有宣称完整 WCAG 2.2 AA 合规审计；对比度、读屏器实机矩阵和认知可用性仍应在产品化前专项验证。截图索引见项目 [README Screenshots](../README.md#screenshots)。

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
- 性能协议只测 `runDream` kernel wall duration，不含可跳过的 UI 回放；领域结果中的确定性 `durationUnits` 也不等同于 wall-clock 时间。
- 报告 P50/P95/max、内存峰值、engine/rule/schema 版本和 input signature。
- 目标 P95 < 1.5 秒。未执行该协议前，不写“已达标”。

## 11. Demo 发布门禁

| Gate | 本轮证据 | 状态 |
|---|---|---|
| Correctness | `366/366` 单元/组件测试；E2E 精确断言黄金数字与签名 | 通过 |
| Determinism | 同输入同签名、冻结输入、语义恢复与幂等契约测试 | 通过（Demo） |
| Safety | candidate 不参与 planning/ranking；过期/CAS/篡改失败关闭；Guided Flow 外网尝试为 0 | 通过（Demo） |
| Review | Plan/Memory 独立确认和 Undo；V4 仅 Draft；0 次外部操作 | 通过 |
| Build/E2E | build passed；Playwright `7/7` | 通过；目标提交继续 fresh verify |
| Visual | 6 张 1440×900 + 1 张 390×844 已生成 | 通过（产物） |
| Independent review | 0 blocker / 0 important | 通过 |
| Documentation | PRD、研究、架构、数据、设计、安全、评测、脚本、Adapter 与飞书画板可追溯 | 通过 |
| Comprehension study | 10 人、8/10 门槛的研究尚未执行 | 产品化前待办，不阻塞 P0 Demo |

任何 Demo 门禁失败都应保留失败证据并明确范围；不得用“Demo 而已”绕过事实、隐私或外部动作边界。

## 12. 非目标与证据

本评测不验证真实报价、实时库存、预订完成率、模型生产成本、跨设备同步或生产法务合规；系统从未执行真实 OTA 预订、付款、改签、取消或通知。默认运行本地确定性内核，可选 LLM sidecar 也不获得事实写入或外部执行权限。

当前唯一已知构建提示是 Vite 对约 500 kB 以上主 JavaScript chunk 的非阻塞 warning；它不影响 Demo 正确性，但产品化时应按路由/功能拆包并复测加载性能。第 9 节的 10 人理解性研究和第 10 节的性能采样协议尚未执行，因此不能声称生产可用性或 SLA。

设计验收来自 [批准版规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md)；自动化覆盖以当前测试源码为准；最终通过状态只以同一构建的命令日志、报告、截图和人工评审记录为准。
