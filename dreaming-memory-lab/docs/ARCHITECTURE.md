# OTA Dreaming Memory Lab 系统架构

> **Status:** 架构基线；领域内核契约以当前 TypeScript 源码与测试为实现证据，UI/E2E 以验证产物为证据。<br>
> **Audience:** 前端、Agent/记忆平台、测试、架构、安全与技术 PM。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 浏览器本地 Demo 的分层、Dream 管线、确定性、并发、提交、撤销与可选 sidecar 边界。<br>
> **Decisions:** React/Vite + 纯 TypeScript 领域内核；默认离线；确定性硬事实与可选生成候选分离；append-only 审核。<br>
> **Acceptance criteria:** 同 manifest 可复现；模拟不能污染事实；过期/CAS/签名失败关闭；接受只创建 Draft；Undo 内容回退而审计前进。<br>
> **Non-goals:** 生产分布式调度、真实 OTA API、云端数据库、多租户 IAM、通用 Agent 编排。<br>
> **Evidence/links:** [数据模型](DATA_MODEL.md) · [LLM Adapter](LLM_ADAPTER.md) · [安全](SECURITY_AND_PRIVACY.md) · [评测](EVALUATION.md)

## 1. 架构目标

该架构优先优化“可解释、可复现、可撤销”，而不是模型自由度。任何醒来报告都必须能回答：用的是什么冻结输入、哪些来源仍有效、哪些只是推断、模拟改了什么、为何可行、是谁批准、能否撤销。

```mermaid
flowchart LR
    UI["React UI\nProduct / Engineer View"] --> APP["Application Controller\nP0: start / skip / choose / evidence\naccept / confirm / two undos"]
    EXT["Protocol extension controls\npublic cancel / replay / reset / sidecar switch"] -. "not P0 UI" .-> APP
    APP --> KERNEL["Deterministic Dream Kernel\n11 stages"]
    KERNEL --> STORE["In-memory / local projection\nversions + audit"]
    KERNEL --> LOCAL["Deterministic Adapter\ndefault, no network"]
    KERNEL -. "injected adapter contract" .-> SIDE["Local Sidecar Adapter\nhttp://127.0.0.1 only"]
    SIDE -.-> MODEL["User-operated local model service"]
    KERNEL --> SANDBOX["Read-only Plan Simulator\nzero external write permission"]
    APP --> REVIEW["Plan Review / Memory Review\nindependent state machines"]
    REVIEW --> STORE
```

外部 OTA、支付、邮件、日历和通知系统不在图中，因为 Demo 没有这些连接器和权限。

## 2. 分层职责

| 层 | 职责 | 禁止事项 |
|---|---|---|
| Data / Fixture | 提供固定 Episodes、Plan V3、Sources、Inventory、Clock、Seed | 不伪装实时数据 |
| Domain Types | 约束 ID 命名空间、时间、证据、Proposal、Review、签名 | 不依赖 React 或网络 |
| Dream Kernel | 冻结、回放、提取、整合、冲突、假设、模拟、批判、排序、醒来 | 不直接提交 Plan/Memory |
| Simulator | 在克隆计划上应用受控 patch，计算预算/步行/容量/开放日 | 不触发外部动作，不返回事实对象 |
| Adapter | 提供确定性候选，或向 `127.0.0.1` sidecar 请求受限软候选 | 不掌握硬事实，不静默 fallback |
| Review | CAS 验证、原子追加 PlanVersion/ReviewAction、Undo | 不修改历史审计，不绕过 expiry |
| App/UI | P0 呈现 Start/skip/choose/evidence/accept/confirm/two undos；扩展动作明确禁用或不暴露 | 不自行重算另一套业务真值，不把协议扩展伪装成成功 |
| Verification | 单元、golden、contract、E2E、截图、性能 | 不用动画时长冒充 kernel 性能 |

## 3. 两层阶段模型

### 产品宏阶段

1. **Recall / 回忆：** 找出冻结范围内的事件与当前计划。
2. **Reconcile / 校对：** 处理重复、时效、来源与冲突。
3. **Imagine / 推演：** 形成假设并在沙盒中模拟安全分支。
4. **Wake / 醒来：** 形成可审核报告、Proposal 和待确认记忆。

### 引擎 11 阶段

| # | Runtime stage | 主要输入 | 主要输出/门禁 |
|---:|---|---|---|
| 1 | Freeze | Plan、Episodes、Inventory、Clock、规则/Adapter 版本 | 深冻结 manifest、Input Snapshot Signature |
| 2 | Replay | 冻结事件 | 按 eventTime 排序、时区/实体归一化 |
| 3 | Extract | Episodes + Anchors | declared/observed/inferred Claims |
| 4 | Consolidate | Claims | 去重、valid time、supersedes |
| 5 | Resolve | Claims + Plan + Inventory | 3 个冲突及来源闭包 |
| 6 | Incubate | 变化、未满足目标、冲突 | 3 个候选 Hypotheses |
| 7 | Simulate | Hypotheses + 只读计划 | `sim_` Scenarios 与 metrics |
| 8 | Critique | Scenarios + Premises | 硬约束、时效、证据、命名空间检查 |
| 9 | Rank | 合格 Scenarios | 先淘汰硬失败，再按稳定规则排序 |
| 10 | Wake | 排序结果 | 2 个 Proposals、Wake report、MemoryProposal |
| 11 | ReviewReady | 完整 Dream 输出 | 可审核但尚未提交的稳定状态 |

批准版规格的第 11 步写作“Review / Commit”，表示产品流程的人工审核；当前 runtime 枚举使用 `review_ready`，因为真正的 Commit 不属于 Dream 内核，必须由独立 Review application transaction 完成。这一差异是有意的权限边界。

## 4. 运行时序与并发

```mermaid
sequenceDiagram
    participant U as User/UI
    participant A as Application
    participant K as Dream Kernel
    participant D as Adapter
    participant R as Review
    U->>A: Start Dream
    A->>K: fixture + adapter + cancel signal
    K->>K: Freeze deep snapshot + signatures
    K->>D: read-only structured request
    D-->>K: deterministic/validated candidates
    K->>K: resolve → simulate → critique → rank → wake
    K-->>A: immutable DreamRunResult
    Note over A,K: New Episodes do not alter the frozen run; mark new_events_pending
    U->>R: Accept Proposal
    R->>R: CAS + expiry + signature + feasibility checks
    R-->>A: append V4 Draft + ReviewAction
    U->>R: Undo
    R-->>A: append reversal; restore V3 content; advance audit
```

Freeze 必须发生在任何 `await` 之前；输入深拷贝并拒绝 accessor、循环引用和非 canonical 数据。运行中新 Episode 不污染 input signature，只把结果标记 `newEventsPending`。领域/Store 的取消语义通过 signal 终止且不发布部分输出；公开 Cancel 控件不属于当前 P0 UI。

## 5. 确定性设计

- 固定时钟、时区、种子、engine/rule/schema 版本全部进入 manifest。
- canonical serialization 对键顺序、数字、日期和非法对象采用统一规则，再计算 SHA-256。
- Local Deterministic 路径禁止 `Date.now()`、`Math.random()` 与网络。
- Scenario 排序先看硬约束，再看显式偏好、风险、成本和扰动；同分使用稳定 ID。
- Wake narration 只能消费批准的结构化 `WakeReportModel` 与白名单 token；未经授权 markup 失败关闭。
- Adapter 失败不会与本地结果静默拼接。显式切换模式或真实重试是协议扩展；当前 P0 只提供 fail-closed 状态预览和清除预览，不宣称完成 Sidecar 切换。

固定实现版本是 `dream-kernel-v1`、`ota-golden-rules-v1`、schema `1`。版本变化必须导致相应 manifest/签名变化。

## 6. 事实、推断与模拟隔离

```mermaid
flowchart TD
    EP["Episode + SourceRef"] --> AN["EvidenceAnchor\nspan/pointer + quoteHash + predicate"]
    AN --> CL["Factual Claims\ndeclared / observed / inferred"]
    CL --> CO["Constraints + Conflicts"]
    CO --> HY["Hypotheses"]
    HY --> SC["Scenario sim_*\nHypothetical only"]
    SC --> PR["Proposal\nrequired premise closure"]
    CL --> MC["Candidate Memory\nquarantine"]
    MC --> MR["Independent Memory Review"]
```

- `sim_` ID 不得出现在 `FactualPremiseId`。
- LLM 不能生成价格、人数、容量、营业时间、有效期等硬字段。
- `feasible=true` 必须同时满足 `zeroHardConflict=true` 和空 `hardViolations`。
- Proposal 必须只引用允许的事实前提，并记录最早过期时间。
- Candidate Memory 即使高置信，也不会自动进入 Claims 或计划排名。

P0 Evidence Drawer 的公开链路是 `Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef`。它证明 V3 基线风险，不证明 Hypothetical 分支库存；上图的 Scenario、Hypothesis 与 Conflict 关系属于完整领域图谱。

## 7. CAS 提交协议

接受 Proposal 前重新验证：

1. `dreamRunId` 对应当前可用 Dream 输出。
2. `basePlanVersionId` 等于 active plan head。
3. `inputSnapshotSignature` 与冻结输入一致。
4. 当前计划内容重新 canonicalize 后等于 `planContentSignature`。
5. Scenario 仍为 feasible、零硬冲突，patch 与 Proposal 一致。
6. `requiredPremiseIds` 闭包完整，所有必要动态事实在 fixed clock 下仍为 current。
7. `validationSignature` 与内核重算一致。
8. `idempotencyKey` 与提案内容/校验签名一致。

全部通过后，才在一个 application transaction 中追加 PlanVersion V4 Draft 和 ReviewAction。对同一基线并发计算的相同 accept 必须得到同一确定结果；plan head 一旦前进，随后再次提交旧 Proposal 会被判为 stale，不能生成第二个草案。

## 8. 三类签名

| 签名 | 覆盖内容 | 接受 Proposal | Undo |
|---|---|---|---|
| Plan Content Signature | 当前计划的业务内容 | 变化 | 恢复为父版本 V3 的值 |
| Dream Output Signature | 冻结输入下的 Dream 派生输出 | 不变 | 不变 |
| Audit Signature | ReviewAction/AuditEvent 序列 | 前进 | 再次前进 |

分离签名能避免“撤销等于抹历史”的误解，也能区分计划内容变化和 Dream 计算变化。

## 9. Undo 与分支

- 叶子版本：应用 deterministic inverse patch，active head 回到父版本，追加 reversal。
- 重复 Undo：通过幂等键返回相同 projection。
- 已有后继版本：领域层返回明确 resolution requirement，不静默改写。cascade invalidate 与从父版本新建分支属于协议扩展；当前 P0 只展示禁用选项并允许安全取消。
- 依赖被撤销版本的派生产物在同一原子 transaction 中失效。
- Plan 和 Memory 两类 review 独立撤销，不发生隐式联动。
- Audit append-only；领域/Store 的 Demo Reset 保持固定 synthetic `demoSessionId` 与 storage key，递增 mutation epoch，并清除同一 fixture/session 的 projection 与持久化状态；它不冒充生产删除。公开 Reset 控件不属于当前 P0。

## 10. Adapter 与网络边界

默认 `DeterministicAdapter` 标记 `network=false`、`deterministic=true`。当前 P0 固定使用该路径，没有公开 Adapter 选择器。可注入的 `SidecarAdapter` 属于协议与合同测试扩展：

- 只允许字面 `http://127.0.0.1:<valid-port>`；拒绝 `localhost`、非 HTTP、URL credentials 与异常端口。
- 必须由应用注入 `fetch`、显式 session token 和正 timeout。
- 默认请求上限 64 KiB、响应上限 256 KiB；`credentials=omit`、`redirect=error`、`cache=no-store`。
- 只给通过 source policy 的最小化内容；`mask_personal` 与 `aggregate_only` 先脱敏。
- sidecar 当前只能提议 `traveler.prefers_relaxed_pacing` 这一软推断，不能写硬事实或审核状态。
- 严格 schema、证据 anchor、白名单 narration、超时/流取消/非法 JSON 失败关闭。

详见 [LLM_ADAPTER.md](LLM_ADAPTER.md)。项目不提供 sidecar 服务端，也不把浏览器密钥发送到任何第三方。

## 11. 部署与运行

- 开发：Vite 绑定 `127.0.0.1`。
- 构建：静态浏览器应用；默认所有业务数据打包或在本地内存加载。
- E2E：Playwright 使用 `127.0.0.1:4178` 的本地 preview。
- 网络：默认运行不依赖外链；研究页的 URL 是参考资料，不能影响 Dream 计算。
- 浏览器支持：以当前 Playwright Chromium 与项目验证矩阵为准；视觉基准为 1440×900 和 390×844。

## 12. 架构验收

- 对同一 fixture 做领域重放，input 与 output signatures 稳定；该验收不依赖公开 Replay 按钮。
- Freeze 后的外部对象修改不影响当前 run；accessor/循环/原型污染 patch 被拒绝。
- 两个 golden scenarios 精确得到 ¥18,870/6.4 km 与 ¥19,330/4.1 km，硬冲突均为 0。
- stale/expired premise、错误 head、被篡改签名或 infeasible scenario 均不能提交。
- Accept 创建 V4 Draft；Undo 恢复 V3 content signature 且 audit signature 与前后都不同。
- 默认断网运行；除显式 sidecar 外，所有网络请求为 0。

## 13. 非目标与证据

本架构不解决生产级持久化、分布式锁、真实库存刷新、用户身份、支付或 Agent 外部工具权限。设计意图由 [批准版规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) 支持；当前契约由 `src/domain/`、`src/adapters/` 和对应测试支持；“已通过”只能由同一提交上的 [验证流程](EVALUATION.md) 证明。
