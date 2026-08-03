# OTA Dreaming Memory Lab LLM Adapter 契约

> **Status:** 当前 TypeScript Adapter/sidecar 边界说明；项目不包含 sidecar 服务端或远程模型配置。<br>
> **Audience:** LLM 平台、Agent 工程、前端、安全、评测与集成团队。<br>
> **Source of truth:** [批准版设计规格](../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** `DreamingAdapter` 三个操作、Local Deterministic 与 Local Sidecar 能力、wire envelope、数据最小化、验证和错误语义。<br>
> **Decisions:** 默认确定性；sidecar 只接受 literal loopback HTTP、用户会话 token、严格 schema 和软候选；禁止静默 fallback。<br>
> **Acceptance criteria:** 配置、请求、响应、policy、grounding、bytes、timeout、narration 和 hard-fact gates 全部可由 contract tests 验证。<br>
> **Non-goals:** 通用 OpenAI-compatible API、浏览器直连云模型、sidecar 部署教程、模型路由、真实 OTA tool calling、模型持有提交权。<br>
> **Evidence/links:** [架构](ARCHITECTURE.md) · [安全](SECURITY_AND_PRIVACY.md) · [评测](EVALUATION.md) · `src/adapters/`。

## 1. 角色与能力边界

`DreamingAdapter` 只有三个只读操作：

```ts
interface DreamingAdapter {
  describe(): AdapterMeta;
  extractClaims(request: ExtractRequest): Promise<AdapterResult<ClaimCandidate[]>>;
  generateHypotheses(request: HypothesisRequest): Promise<AdapterResult<HypothesisCandidate[]>>;
  narrate(request: NarrativeRequest): Promise<AdapterResult<string>>;
}
```

Adapter 不接触 Plan commit、Memory promotion、ReviewAction、外部 OTA 或 payment。它返回的只是候选，必须再次经过 deterministic schema、evidence、policy、critic 和 Review gates。

| 能力 | DeterministicAdapter | SidecarAdapter |
|---|---|---|
| 默认 | 是 | 否，用户显式启用 |
| `deterministic` | true | false |
| `network` | false | true，仅 loopback |
| 硬事实 | 12 条 approved golden candidates | 禁止 |
| 假设 | 3 条稳定 golden hypotheses | 仅闭包完整的候选 |
| narration | 模板 + approved tokens | 只能重组 approved whole fragments |
| 失败 fallback | 不适用 | 禁止静默混入 deterministic 数据 |

当前 sidecar 唯一允许的 Claim predicate 是 `traveler.prefers_relaxed_pacing`。人数、预算、价格、容量、开放日、有效期、mobility/accessibility 硬约束都留在确定性侧。

## 2. 配置契约

```ts
new SidecarAdapter({
  endpoint: "http://127.0.0.1:8765/dream",
  fetch: injectedFetch,
  timeoutMs: 3_000,
  sessionToken: oneTimeLocalToken,
  // optional; defaults shown
  maxRequestBytes: 64 * 1024,
  maxResponseBytes: 256 * 1024,
});
```

这只是集成形状，不是仓库自带服务的运行命令。约束：

- endpoint 正则和 URL 解析都必须通过，只接受 `http://127.0.0.1`、可选合法端口/路径。
- `localhost`、`[::1]`、HTTPS、非 HTTP、query/fragment、URL username/password 和 0/大于 65535 端口被拒绝。
- fetch 必须显式注入，便于测试和禁止隐式全局网络依赖。
- timeout 必须有限且大于 0。
- session token 长度 1–512，不能含 CR/LF；生产集成应使用短期、不可猜、单会话 token。
- byte limits 必须为正安全整数。

## 3. 传输协议

浏览器向同一个 endpoint 发送 HTTP POST：

```http
POST /dream HTTP/1.1
Host: 127.0.0.1:8765
Content-Type: application/json
X-Local-Session: <token>
```

fetch 固定使用：

```text
credentials = omit
redirect = error
cache = no-store
signal = AbortController.signal
```

body 是 canonical JSON：

```json
{
  "operation": "extractClaims",
  "request": {}
}
```

`operation` 只能是 `extractClaims`、`generateHypotheses`、`narrate`。真实 `request` 按下文最小化；对象键 canonical 排序，所以 sidecar 不应依赖原始键顺序。

### 成功响应 envelope

```json
{
  "ok": true,
  "data": [],
  "warnings": ["LOCAL_ONLY"]
}
```

`warnings` 可省略；如存在，最多 8 个、必须唯一，每项最长 32 字符且只允许 `LOCAL_ONLY`、`MODEL_DEGRADED`、`TRUNCATED`。当前客户端只接受严格成功 envelope；失败请使用合适的非 2xx HTTP 状态，客户端会转成结构化 `AdapterFailure`。响应任何位置都不能回显 session token。

## 4. ExtractRequest 最小化

内核原始请求包含：runId、fixedClock、seed、locale、schemaVersion、snapshotRefs、Sources、EvidenceAnchors 和 EvidencePolicy。发送前：

1. 对整个请求做 own-data/strict-key snapshot，拒绝 accessor、异常原型、未知字段。
2. 每个 SourceRef 先通过 requested use、consent scope、sensitivity、synthetic 和 local-only policy。
3. Source 只发送 `id/sourceType/content`。
4. `mask_personal` 或 `aggregate_only` 的 content 变为 `{ "redacted": true }`。
5. 对应 Anchor 只发送 `id/sourceRefId/predicate/redacted=true`；其他来源才发送 locator/hash/value/parser。
6. policy 不整包外送，只发送已批准的 `requestedUse`。

概念示例：

```json
{
  "operation": "extractClaims",
  "request": {
    "runId": "run_tokyo_family_2026_v1",
    "fixedClock": "2026-09-01T21:30:00+08:00",
    "seed": "tokyo-family-2026-v1",
    "locale": "zh-CN",
    "schemaVersion": "1",
    "snapshotRefs": ["fixture_tokyo_family_2026_v1"],
    "requestedUse": "personalization",
    "sources": [
      {"id": "source_example", "sourceType": "feedback", "content": {"redacted": true}}
    ],
    "evidenceAnchors": [
      {"id": "anchor_example", "sourceRefId": "source_example", "predicate": "traveler.prefers_relaxed_pacing", "redacted": true}
    ]
  }
}
```

示例 ID 只展示 wire 形状，不是 golden fixture 的完整真实请求。

## 5. ClaimCandidate 响应

每个 candidate 必须且只能包含：

```json
{
  "id": "claim_candidate_example",
  "subject": "traveler_primary",
  "predicate": "traveler.prefers_relaxed_pacing",
  "value": true,
  "kind": "inferred",
  "scope": "family-trip",
  "evidenceRefs": ["anchor_example"],
  "premiseIds": ["source_example"]
}
```

校验顺序：strict schema → 唯一 ID → allowed predicate → evidenceRefs 命名空间/存在 → Anchor 内容 grounding → 主体/作用域一致 → 每个 premise 有自己的 evidence-source provenance → policy/allowed use。空数组、重复 ID、unknown field 或任一 candidate 无效会使整批失败。

## 6. HypothesisRequest/Response

`generateHypotheses` 发送与 extract 相同的最小上下文，再附上已经验证的 `claimCandidates`。如果 Claim 的证据来源被 `mask_personal/aggregate_only`，该派生 Claim 不能越过 redacted boundary 发送给 sidecar。

HypothesisCandidate 严格形状：

```json
{
  "id": "hypothesis_example",
  "premiseIds": ["claim_candidate_example"],
  "question": "是否应在家庭旅行中保留更多下午休息？",
  "expectedImpact": "减少步行和连续活动",
  "evidenceRefs": ["anchor_example"]
}
```

所有 claim premise 必须出现在本次已验证 Claim registry，所有非 Claim factual premises 必须映射到引用 evidence；Evidence 必须覆盖 premise。Hypothesis 不能直接变成计划，它还要进入 deterministic Simulate/Critique/Rank。

## 7. NarrationRequest/Response

sidecar 只能看到经过严格字段校验的 `WakeReportModel` 和 `allowedTokens`：

```json
{
  "operation": "narrate",
  "request": {
    "model": {
      "id": "wake_report_example",
      "runId": "run_example",
      "generatedAt": "2026-09-01T21:30:00+08:00",
      "title": "东京家庭旅行醒来报告",
      "summaryLines": [],
      "counts": {"episodes": 9, "claims": 12, "conflicts": 3, "hypotheses": 3, "scenarios": 2, "proposals": 2},
      "conflictIds": [],
      "proposalIds": [],
      "memoryProposalIds": [],
      "questions": [],
      "warnings": []
    },
    "allowedTokens": ["发现 3 个风险", "形成 2 个安全分支", "未发生预订"]
  }
}
```

响应 `data` 是非空字符串，但每一行只能是批准的**完整 token 片段**，或内核唯一固定片段“唤醒报告”，并禁止 markup。不能新增数字、实体、URL、“已预订”等叙述。任何额外 model/count 字段、非法 token 或 HTML/script 都让 narration 失败，且不混入本地模板。

## 8. AdapterResult 与哈希

应用内部统一返回：

```ts
type AdapterResult<T> =
  | { ok: true; data: T; meta: AdapterMeta; responseHash: string; warnings: string[] }
  | { ok: false; error: AdapterFailure; meta: AdapterMeta; responseHash?: string; warnings: string[] };
```

成功数据在返回前被快照/冻结，并计算稳定 response hash。调用者不能依赖 sidecar 原始对象引用，Adapter 也不能在返回后修改 run。

## 9. 错误语义

| 层 | 典型 code | retryable | 行为 |
|---|---|---:|---|
| 配置 | `sidecar_endpoint_forbidden`、`sidecar_session_invalid` | 否 | 构造 Adapter 即失败 |
| 传输 | `sidecar_timeout`、`sidecar_network_error` | 是 | abort/cancel，保留稳定状态 |
| HTTP | `sidecar_http_error` | 429/5xx 是 | 不解析/不 fallback |
| 大小 | `sidecar_request_too_large`、`sidecar_response_too_large` | 否 | 请求前拒绝或中止 stream |
| JSON/schema | `sidecar_invalid_json`、`sidecar_schema_error` | 否 | 丢弃整批 |
| policy | `sidecar_policy_error` | 否 | 不发送或不接受越权数据 |
| 业务边界 | `hard_fact_forbidden`、`sidecar_narrative_forbidden` | 否 | 不产出派生结果 |
| 空输出 | `sidecar_empty_output` | 否 | 显式失败，不当作“没有变化” |

公开错误 message 使用固定安全文本，不反射模型 warning、恶意 JSON pointer、transport exception 或敏感 payload。

## 10. Sidecar 服务实现者清单

- 只监听 loopback，并校验 `X-Local-Session`；token 不写日志、不回显。
- 对 3 个 operation 使用独立 strict schema；拒绝 unknown fields。
- 不自行扩展 predicate、premise 或 warning vocabulary。
- 在客户端 timeout 前返回；正确设置 Content-Length 但不能依赖客户端只看 header。
- 不返回 Markdown/HTML；narration 只拼接 allowlisted fragments。
- 不做 OTA tool call、不写计划/记忆、不保存用户输入，除非另有明确本地产品协议。
- 记录模型/版本只用于 Adapter meta 和可复现诊断，不声称生成结果确定。

## 11. Contract 测试与验收

必须验证：literal URL、credentials/redirect/cache、session header、请求最小化、redaction、policy gates、64/256 KiB、timeout/late response/zero-byte stream、invalid JSON、unknown/deep fields、重复/空 candidates、无关 evidence、out-of-snapshot premise、hard fact、unauthorized narration、session echo 和 no-fallback。

实际覆盖位置是 `src/domain/evidence.test.ts` 的 SidecarAdapter/Narrative boundary 用例；目标提交是否通过由 [EVALUATION.md](EVALUATION.md) 中的 `npm run verify` 记录证明。

## 12. 非目标与依据

本契约不是 OpenAI-compatible API，不包含可运行 sidecar server，也不授权浏览器直连云模型。研究依据见 [RESEARCH.md](RESEARCH.md)，安全理由见 [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md)，当前字段与 wire 行为以 `src/adapters/DreamingAdapter.ts` 和 `src/adapters/SidecarAdapter.ts` 为准。
