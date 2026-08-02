# OTA Dreaming Memory Lab 数据模型

> **Status:** 领域模型说明；字段和联合类型以 `src/domain/types.ts` 为当前实现契约。<br>
> **Audience:** 领域建模、前后端、Agent/记忆平台、测试、数据与安全团队。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 事件、来源、证据、事实、约束、库存、计划、Dream 派生对象、Proposal、Review 与 projection。<br>
> **Decisions:** 稳定 ID 命名空间；证据锚点内容校验；事实/模拟分仓；Candidate Memory 隔离；三签名与 append-only review。<br>
> **Acceptance criteria:** 每个派生结论有合法 provenance；`sim_` 不能成为事实前提；Proposal 前提闭包、时效、签名和幂等字段完整。<br>
> **Non-goals:** 通用知识图谱 schema、生产数据库 DDL、跨租户身份模型、真实订单与支付对象。<br>
> **Evidence/links:** [架构](ARCHITECTURE.md) · [评测](EVALUATION.md) · [安全](SECURITY_AND_PRIVACY.md) · `src/domain/types.ts`。

## 1. 建模原则

1. **历史不被覆盖。** 新事实通过 `supersedes`、valid time 或 invalidation 让旧事实失效，而不是删除来源。
2. **系统知道的时间与事实有效时间分开。** `eventTime/asOf/validFrom/validTo` 表示世界时间，`ingestedAt/recordedAt/capturedAt` 表示系统记录时间。
3. **事实、推断、模拟、决定分开。** Claim 的 `kind` 只有 declared/observed/inferred；Scenario 必须 `hypothetical=true`；ReviewAction 记录人的决定。
4. **证据不只是一条 source ID。** Anchor 必须落到 JSON Pointer 或文本 span，并绑定 quote hash、归一化值、谓词和 parser 版本。
5. **置信度不能替代来源和时效。** cognitive confidence、source quality、time status 分开呈现。

## 2. 稳定 ID 与命名空间

| 对象 | 前缀 | 示例/规则 |
|---|---|---|
| Episode | `episode_` | 不可变输入事件 |
| SourceRef | `source_` | 原始内容与策略 |
| EvidenceAnchor | `anchor_` | 精确来源锚点 |
| Claim | `claim_` | declared/observed/inferred |
| Constraint | `constraint_` | 硬/软约束 |
| InventorySnapshot | `inventory_` | 有 `asOf/expiresAt` 的合成快照 |
| PlanVersion | `plan_version_` | V3、V4 Draft 等 |
| DreamRun | `run_` | 一次冻结 manifest 的运行 |
| Conflict / Hypothesis | `conflict_` / `hypothesis_` | 解决与推演对象 |
| Scenario / Simulation | `scenario_` / `sim_` | hypothetical-only |
| Proposal / MemoryProposal | `proposal_` / `memory_proposal_` | 两类独立审核候选 |
| ReviewAction | `review_` | append-only 决定与 reversal |
| LabProjection | `projection_` | 当前可读派生状态 |

`FactualPremiseId` 只允许 Claim、Constraint、InventorySnapshot、SourceRef、PlanVersion。`ScenarioId` 与 `SimulationId` 明确不在其中，因此模型想象不能被后续链路误当作事实来源。

## 3. 来源与证据

### Episode

`Episode` 是事件溯源入口，包含类型、`eventTime`、`ingestedAt`、subject scope、JSON payload、SourceRef、content hash、consent scope 和 `synthetic`。黄金 fixture 有 9 条 Episode。

### SourceRef

`SourceRef` 保存来源类型、locator、捕获时间、可选 `asOf/expiresAt`、原始内容、敏感度、redaction policy、consent scope 和 `allowedUses`。来源存在不等于内容可被任意用途使用。

### EvidenceAnchor

一个 Anchor 必须二选一：

- `jsonPointer`：定位结构化字段；或
- `textSpan {start,end}`：定位原文片段。

同时必须包含 `sourceRefId`、`quoteHash`、`normalizedValue`、`predicate`、`parserVersion`。验证器要重新取出内容并校验 hash、归一化值和谓词一致，不能只检查 ID 是否存在。

当前 P0 Evidence Drawer 公开的可点击路径是 `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef`。它用于证明 V3 基线风险；Scenario/Hypothesis/Conflict 仍存在于完整领域图谱，但不得据此声称 P0 抽屉已经展示所有中间对象或证明假设分支库存。

```mermaid
erDiagram
    EPISODE }o--|| SOURCE_REF : points_to
    EVIDENCE_ANCHOR }o--|| SOURCE_REF : anchors
    CLAIM }o--o{ EVIDENCE_ANCHOR : supported_by
    CONSTRAINT }o--o{ CLAIM : derived_from
    CONFLICT }o--o{ CLAIM : cites
    HYPOTHESIS }o--o{ CLAIM : premise
    PROPOSAL }o--o{ CLAIM : requires
```

## 4. Claim、Constraint 与时间

### Claim

| 字段族 | 语义 |
|---|---|
| `subject/predicate/value` | 规范化事实表达 |
| `kind` | `declared`、`observed`、`inferred`；没有 `simulated` |
| `scope` | global、traveler、trip、session、family-trip |
| `evidenceRefs` | 至少能闭包到合法 Anchor 与 SourceRef |
| `cognitiveConfidence` | 推理置信，不替代来源质量或时效 |
| `validFrom/validTo/recordedAt` | 有效时间与记录时间 |
| `status/supersedes` | candidate、active、confirmed、superseded、invalidated |
| `sensitivity/allowedUses` | 策略门，不只是 UI 标签 |

### Constraint

Constraint 区分 `hard`、category、operator、threshold、scope、适用对象、来源 Claims、priority 和 confirmation status。黄金场景五项硬约束分别覆盖 capacity、budget、mobility、accessibility/opening-hours 语义；其中无障碍楼梯校验由计划活动与旅客上下文共同完成。

### 时间状态

统一状态为 `current | stale | expired | unknown`。InventorySnapshot 必有 `asOf` 与 `expiresAt`；黄金快照在 fixed clock 下 current，但任何 Proposal 的 `earliestPremiseExpiry` 都不晚于必要动态前提的最早过期时间。到期后的方案只能 `needs_refresh/planning_only`，不能 accept。

## 5. Plan 与库存

`PlanVersion` 包含 travelers、days/activities、accommodation、cost items、总价、状态、parent/source proposal、validation result 与三类签名。黄金基线：

- V3 / saved / ¥18,250 / capacity 3 / Day 2 walking 11.8 km / 有楼梯 / 1 处闭馆。
- 接受后 V4 / draft / parent=V3 / `sourceProposalId` 指向被接受 Proposal。
- Demo 永远不创建订单；`draft` 不等于 booked。

`InventorySnapshot` 包含 entity、字段、币种/税、容量政策、单位、时区、`asOf/expiresAt`、SourceRef 和 `synthetic=true`。黄金酒店房价为：V3 stay ¥6,200；极简房 ¥6,820（+¥620）；舒适房 ¥7,280（+¥1,080），两种新房容量均为 4。

## 6. DreamRun 与阶段结果

`DreamRun` 冻结 `snapshotId/fixedClock/timezone/seed/engineVersion/ruleVersion/schemaVersion/adapterMeta/inputWatermark`，并保存 input/output signatures、状态、`newEventsPending` 和 11 个 StageResult。

每个 StageResult 包含 stage、输入/输出 Domain IDs、warnings、确定性 duration units 和状态。引擎 stage 的最后一项是 `review_ready`；它表示结果可审核，不表示已提交。

## 7. Conflict、Hypothesis 与 Scenario

- `Conflict`：category、Claims、Constraints、Anchors、severity、resolution policy、状态与受影响计划项。
- `Hypothesis`：事实前提、要验证的问题、预期影响、证据与 candidate/accepted/rejected/expired 状态。
- `ScenarioAssumption/SimulationValue`：必须 `sim_` ID、`hypothetical=true`、`expiresWithRun=true`，并引用合法事实前提。
- `Scenario`：假设、模拟值、Plan patch、metrics、warnings、rank key 与 hard violations。

Scenario 使用判别联合强制不变量：

```text
status=feasible      => feasible=true  && zeroHardConflict=true
status!=feasible     => feasible=false && zeroHardConflict=false
```

`candidate/not_feasible/needs_refresh/planning_only` 均不能产生可接受 Proposal。

## 8. Proposal

Proposal 是“可审核的计划候选”，不是计划本身：

| 字段 | 安全作用 |
|---|---|
| `scenarioId/dreamRunId` | 锁定派生链 |
| `basePlanVersionId` | CAS 目标 head |
| `inputSnapshotSignature` | 锁定冻结输入 |
| `requiredPremiseIds` | 完整事实前提闭包 |
| `earliestPremiseExpiry` | 最早刷新门槛 |
| `validationSignature` | 绑定版本、计划签名、metrics、violations 与 Proposal |
| `planDiff` | 可审阅且可生成 inverse 的 patch |
| `evidenceRefs` | 证据入口；P0 打开其中的 Baseline Risk Claim → Anchor → Source |
| 三维可信字段 | cognitive/source/time 分开展示 |
| `reviewStatus/expiresAt` | 状态机与寿命 |
| `idempotencyKey` | 并发/重复提交稳定性 |

Patch 只允许 add/replace/remove，路径必须经过 allowlist 与 prototype pollution 防护；不能接触 `__proto__` 等危险段。

## 9. MemoryProposal 隔离

`MemoryProposal` 包含 candidate Claim、支持/反证 Anchors、scope、allowed uses、状态、提议/决定/过期时间、原因、可选 committed Claim、幂等键和 reversal relation。

黄金候选：

- Claim：`claim_candidate_family_trip_relaxed_pacing`。
- Scope：`family-trip`；Kind：`inferred`；confidence：`0.7`。
- 文案：偏好低步行强度与下午留白。
- 支持 anchors：大阪旅行反馈 + 本次膝盖不适。
- allowed uses：只有 personalization、narration；从不允许 planning、ranking。
- 初始状态：`needs_confirmation`；30 天后过期。
- 当前 fixture 的 `counterEvidenceAnchors=[]`；schema 已为未来有合法来源的反例预留字段。

在确认前，candidate Claim 不进入 LabProjection 的 active claims。完整领域协议把确认、拒绝、稍后、过期、删除、Undo 建模为独立 MemoryReviewAction；当前 P0 Store/UI 只持久化并开放 confirm 与 undo，不把其余联合类型写成已接通界面。

## 10. ReviewAction 与状态机

完整领域协议定义 Plan actions：accept/edit/reject/defer；Memory actions：confirm/reject/defer/expire/delete；Undo 对两类目标分别建模。当前 P0 application persistence 与公开 UI 仅接通 `accept_plan`、`confirm_memory`、`undo_plan`、`undo_memory`。edit/reject/defer/delete 仍是协议扩展；类型存在不等于 action application、持久化和 UI 已完成。所有真正执行的 ReviewAction 都必须记录 actor、reason、occurredAt、idempotencyKey，以及 deterministic forward/inverse patch。

```mermaid
stateDiagram-v2
    [*] --> Proposed
    Proposed --> Ready: validate
    Ready --> Accepted: CAS commit
    Ready --> Rejected
    Ready --> Deferred
    Proposed --> Stale: head/premise changed
    Accepted --> Undone: append reversal

    state "Memory candidate" as MC
    state "Needs confirmation" as NC
    state "Confirmed" as CF
    state "Rejected / Deferred / Expired / Deleted" as MX
    MC --> NC
    NC --> CF: independent confirm
    NC --> MX
    CF --> NC: independent undo
```

上图描述完整状态机。当前 P0 只演示 `Ready → Accepted → Undone` 与 `NC → CF → NC` 两条路径；Rejected、Deferred、Expired、Deleted 不属于当前可点击验收。

## 11. Projection 与三签名

`LabProjection` 聚合 fixture 输入、所有 Dream 派生对象、版本、两类 proposals、ReviewActions 与当前 active plan。它是可重新计算的本地读模型，不是可变真相源。

| 签名 | 语义 | Accept | Undo |
|---|---|---|---|
| `snapshotSignature` / input | 冻结运行输入 | 不因 Review 改变 | 不变 |
| `planContentSignature` | active plan 业务内容 | V3→V4 时改变 | 恢复 V3 值 |
| `dreamOutputSignature` | 本次 Dream 的派生输出 | 不变 | 不变 |
| `auditSignature` | 完整审核序列 | 改变 | 再改变，不恢复旧值 |

## 12. 数据验收

- Fixture 是 `synthetic=true`，fixed clock/seed/timezone 固定。
- 黄金对象计数为 9/12/3/3/2/2，且两种方案数字精确一致。
- 每个 Claim/Conflict/Hypothesis/Proposal 的 Anchor 与 SourceRef 内容闭包有效。
- 模拟 ID 无法进入 factual premise，过期前提无法进入 feasible Proposal。
- Candidate Memory 未确认时不进入 active claims 或 ranking。
- 同一基线上的并发 accept 结果确定一致；head 前进后的旧 Proposal 变 stale；重复 Undo 幂等；存在后继版本时领域层必须返回显式 resolution。当前 P0 不执行 cascade/branch，只展示协议边界并允许安全取消。
- 计划 Undo 恢复 content signature，审计 signature 继续前进。

## 13. 非目标与证据

本文不定义生产存储表、索引、备份、法定保留或跨租户访问控制。实际字段以 `src/domain/types.ts` 为准，行为以 `src/domain/runDream.ts`、`src/domain/review.ts`（若当前分支已实现）和相应测试为准；设计来源是 [批准版规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md)。
