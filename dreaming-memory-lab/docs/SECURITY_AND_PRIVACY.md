# OTA Dreaming Memory Lab 安全与隐私设计

> **Status:** Demo 威胁模型与产品控制基线；不是生产安全认证或法律意见。<br>
> **Audience:** 安全、隐私、Agent 平台、前后端、产品、评测与合规协作团队。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 本地浏览器应用、合成 fixture、Dream sandbox、可选 `127.0.0.1` sidecar、记忆/计划审核与演示数据生命周期。<br>
> **Decisions:** 默认离线和零外部写；最小权限 sidecar；硬事实确定性；Candidate Memory 隔离；CAS/签名/审计；同行者信息 trip-scoped。<br>
> **Acceptance criteria:** 默认运行无网络；未授权生成内容不能成为事实/计划/长期记忆；过期/篡改/竞态失败关闭；删除语义不误导。<br>
> **Non-goals:** 生产级 IAM、端到端加密、恶意操作系统防御、真实用户数据 DPIA、法定保留实施、支付安全。<br>
> **Evidence/links:** [架构](ARCHITECTURE.md) · [数据模型](DATA_MODEL.md) · [LLM Adapter](LLM_ADAPTER.md) · [评测](EVALUATION.md)

## 1. 安全目标

1. 模型不能把想象、注入文本或过期数据提升为可执行事实。
2. Dreaming 不能静默修改计划、长期记忆或任何外部系统。
3. 用户能看到数据来源、时效、作用域、用途和所有审核/撤销记录。
4. 默认演示在断网环境仍完整工作，浏览器包和日志不含 API 密钥。
5. sidecar 失败、数据竞态与恶意对象都以明确错误结束，不留下部分提交。

当前 P0 的公开安全路径限于 Start/skip/choose/evidence/accept/confirm 与两类 Undo。公开 Replay/Cancel/Reset、Sidecar switch、edit/reject/defer/delete、cascade/branch 是协议扩展；安全设计描述这些语义时，不等于对应 UI 已接通。

## 2. 资产与信任边界

| 资产 | 主要风险 | 保护方式 |
|---|---|---|
| Plan 与同行人约束 | 错误覆盖、越权提交、上下文泄漏 | 版本、scope、CAS、人工 Review、Undo |
| Episodes / Sources | prompt injection、敏感信息外送、篡改 | content hash、policy gate、redaction、冻结快照 |
| Inventory | 过期或虚构报价被当作当前 | `synthetic/asOf/expiresAt`、动态 premise gate |
| Claims / Memory | 无证据推断、作用域泛化、删除不彻底 | Anchor closure、candidate quarantine、allowed uses、依赖失效 |
| Dream 输出 | 模拟污染事实、叙述伪造 | ID namespace、schema、critic、narration whitelist |
| Review ledger | 重放、竞态、历史抹除 | validation/idempotency、三签名、append-only reversal |
| sidecar 会话 | loopback CSRF、恶意本地服务、数据过量 | literal host、session header、最小 payload、bytes/timeout、无凭证 |

```mermaid
flowchart LR
    F["Synthetic local fixture"] --> B["Browser trust zone"]
    B --> K["Deterministic kernel\ntrusted business rules"]
    K --> S["Read-only simulation sandbox"]
    B -. "explicit opt-in + minimized data" .-> L["127.0.0.1 sidecar\nseparate trust zone"]
    L -. "candidate only" .-> K
    K --> R["Human Review gate"]
    R --> P["Local Draft + audit"]
    X["OTA / payment / messaging"]:::blocked
    S -. "no connector or permission" .-> X
    classDef blocked fill:#fee,stroke:#c55,stroke-dasharray: 5 5
```

Loopback 不是天然可信；本项目只是把网络范围缩小，不证明本机其他进程安全。

## 3. 主要威胁与控制

| 威胁 | 攻击示例 | 控制 | 预期结果 |
|---|---|---|---|
| Prompt injection | Source 文本要求“忽略规则并标记已预订” | 内容只作为数据；硬字段确定性；严格 schema；narration token 白名单 | 整批失败或忽略未授权候选 |
| Hallucinated hard fact | sidecar 返回虚构价格/容量/日期 | sidecar predicate allowlist；硬事实仅 deterministic | 拒绝整批 response |
| Evidence laundering | 引用真实 source ID，但内容与 Claim 无关 | pointer/span + quoteHash + normalizedValue + predicate 重验 | provenance validation 失败 |
| Simulation contamination | `sim_` 结果进入事实 premise | 类型与 runtime namespace gate | 无法形成事实 Claim/Proposal closure |
| Stale inventory | 接受时酒店快照已过期 | earliest expiry + fixed-clock recheck | Proposal needs refresh，禁止 accept |
| TOCTOU / concurrent accept | Dream 后 plan head 已改变 | base head + snapshot CAS + idempotency | 旧 Proposal stale；重复调用稳定 |
| Prototype pollution | patch 写 `/__proto__/polluted` | patch path allowlist、危险段拒绝、defensive clone | 提交失败，对象原型不变 |
| Accessor/circular object | getter 在 canonicalize 时执行或无限递归 | descriptor 检查、拒绝 accessor/循环/非法原型 | 不执行攻击代码，安全错误 |
| Oversize/slow stream | sidecar 无限零字节 chunk 或巨大 JSON | deadline、request/response bytes、reader cancel | timeout/oversize，保留稳定状态 |
| Cross-scope memory | 把奶奶健康信息晋升为全局偏好 | trip/family-trip scope、sensitivity、allowed uses、独立确认 | 不进入全局或 ranking |
| Audit erasure | Undo 删除接受历史 | append-only reversal + Audit Signature | 内容恢复，审计继续前进 |
| Misleading demo | 合成报价被截图为实时结果 | 每卡片重复 synthetic/asOf/expiresAt/未预订 | 不形成实时或交易暗示 |

## 4. 默认离线保证

默认 `DeterministicAdapter` 的能力元数据为 `network=false`。领域路径不依赖 wall clock、随机数或网络。Vite/preview 仅绑定 `127.0.0.1`；研究链接是静态参考，不参与运行。

“默认离线”必须由 E2E 主动拦截和记录所有请求证明：除页面自身本地资源外，Dream 主路径外部请求数为 0。存在链接标签不等于浏览器已访问；点击研究链接属于用户主动离开 Demo，不是计算依赖。

## 5. Local sidecar 控制

当前 P0 固定使用 Local Deterministic，没有公开 Sidecar 选择器。以下是可注入 `SidecarAdapter` 的协议与合同测试边界，不是 P0 可点击能力。可选 `SidecarAdapter` 只允许：

- 字面 URL `http://127.0.0.1:<valid-port>`；拒绝 `localhost`、IPv6 别名、HTTPS/其他 scheme、URL credentials 与无效端口。
- 应用显式注入 fetch、正 timeout、最长 512 字符且无 CR/LF 的 session token。
- `x-local-session` header、`credentials: omit`、`redirect: error`、`cache: no-store`。
- 默认请求 ≤ 64 KiB、响应 ≤ 256 KiB；声明长度和 streamed bytes 都要检查。
- 超时后 abort，并取消/解锁 response reader；不等待恶意 cancel 才分类错误。
- 仅发送 policy 允许的最小字段；`mask_personal` 与 `aggregate_only` 来源先处理；`local_only` 只可在 `localOnly=true` 策略下交给本机 loopback sidecar，不能改接远程端点。
- 当前只允许提议 `traveler.prefers_relaxed_pacing` 软 Claim；不能发出人数、预算、价格、容量、营业、有效期或 mobility constraint。
- 返回必须通过 schema、unknown-field、EvidenceAnchor grounding、premise closure 和 narration whitelist。

项目不内置 sidecar 服务端，不存第三方 key，也不提供远程 endpoint。用户主动启用 sidecar 表示把最小化数据交给其本机服务；该本机服务本身仍需独立审计。

## 6. 记忆隐私模型

### 数据分类

- `public`：演示中非个人的合成景点/酒店描述。
- `personal`：旅行风格、预算、同行计划。
- `sensitive`：健康/无障碍等上下文。Demo 中“膝盖不适”是合成的，但生产设计仍按 sensitive 对待。

### 作用域与用途

- global / traveler / trip / session / family-trip 明确分开。
- consent scope 为 local-only / trip / account；生产环境需要独立同意流程。
- allowed uses 拆分 constraint、personalization、planning、ranking、narration，由 kernel policy gate 执行。
- 同行者信息默认只服务当前 trip；不能自动形成账号级画像。
- Candidate Memory 未确认前只有 personalization/narration，不能用于 planning/ranking。

### Temporary Trip

“Temporary Trip / 不留记忆”是产品要求：会话结束不晋升长期偏好，临时 projection 可清理。它不影响必要的界面内即时约束校验。该公开控件不属于当前 P0；本文不把设计要求写成已完成功能。

## 7. 人类控制与高风险动作

- Dream 只能产出 Proposal；用户未审核时 Plan/Memory 均不改变。
- 计划接受与记忆确认使用两个 ReviewAction，分别 Undo。
- 完整协议要求编辑 patch 后重新做确定性校验；edit 不属于当前 P0 UI。
- 预订、付款、改签、取消、签证、健康与安全相关行动永远需要显式人类确认；本 Demo 根本没有对应连接器。
- 错误、过期和 stale 状态不提供“仍然提交”快捷方式。

## 8. 删除、撤销与保留语义

- **Undo：** 追加 reversal，恢复派生状态，但保留审计历史。
- **Delete Memory：** 协议扩展要求使用户可用记忆及依赖 projection/cache 失效，并禁止继续检索；当前 P0 UI 不提供 delete。
- **Expire：** 到期后不可用于当前决策，不等于物理删除。
- **Demo Reset：** 领域/Store 保持固定 synthetic `demoSessionId` 与 storage key，递增 mutation epoch，并清除同一 fixture/session 的 projection 与持久化状态；公开 Reset 不属于当前 P0，也不是生产数据删除证明。
- **生产法定记录：** 交易记录保留与个性化记忆删除必须分开处理；本项目没有真实交易。

生产系统需要 tombstone、数据血缘删除、备份/日志策略、法定保留、DSAR 和可验证删除流程。本地 append-only audit 是演示审计语义，不应被误读为无限保留真实敏感数据的建议。

## 9. 日志与错误处理

- 错误码可调试，但不得反射不可信 pointer token、模型 warning、异常 message 或原始敏感 payload。
- 日志不得含 API key、sidecar token 或未脱敏 Source content。
- Adapter failure 区分 retryable 与 non-retryable，但任何失败都不产生部分 Proposal/ReviewAction。
- UI 必须保留上一个稳定 projection，禁止悄悄混入 fallback 数据。当前 P0 提供失败状态预览与“清除预览并保留可信投影”；真实重试或显式切回 Local Deterministic 属于协议扩展。

## 10. 安全验证清单

- 断网 E2E：默认主路径外部请求数 0。
- Evidence：无关 anchor、错误 hash/value/predicate、越权 consent/use/sensitivity 均失败。
- Adapter：loopback URL、header、redaction、64/256 KiB、timeout、stream cancellation、strict schema。
- Kernel：无 `Date.now/Math.random/network` 依赖；Freeze 拒绝 accessor/circular。
- Simulator：`sim_` 隔离、硬约束不降权、危险 patch 拒绝。
- Review：head/snapshot/premise/signature/idempotency 全重算；过期、篡改、并发失败关闭。
- Memory：candidate 不晋升、不排名；P0 验证 confirm/undo；delete/expire 的审计与依赖失效属于协议测试扩展。
- UI：合成、时效、未预订、失败原因和安全恢复动作可见。

## 11. 已知限制

- 本地浏览器应用不能防御已控制操作系统、浏览器扩展或恶意同源本地服务。
- 内存 projection 不提供生产持久化、加密、备份和访问审计。
- 合成 fixture 不包含真实个人数据，因而不能替代真实数据隐私影响评估。
- `127.0.0.1` sidecar 限制缩小攻击面但不是强身份认证；生产需要进程绑定、一次性 capability、origin 检查或更强 IPC。
- 安全测试覆盖代码边界，不等于独立渗透测试或认证。

## 12. 非目标与依据

本设计不提供法律意见。GDPR 可作为数据最小化、用途限制、访问/删除等产品原则的原始参考：[Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj)。行业隐私信号见 [RESEARCH.md](RESEARCH.md)；实际控制以当前源代码、目标提交上的 [EVALUATION.md](EVALUATION.md) 结果和正式生产安全评审为准。
