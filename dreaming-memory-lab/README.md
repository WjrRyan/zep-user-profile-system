# OTA Dreaming Memory Lab

> **Status:** 可运行项目骨架与确定性领域内核已落地；界面、E2E 与截图是否达标，以本机执行 `npm run verify` 和 `artifacts/` 中的验证产物为准。<br>
> **Audience:** AI 产品经理、Agent/记忆系统团队、前端与平台研发、评测与安全团队。<br>
> **Source of truth:** [批准版设计规格](../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md) · [实施计划](../docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md)<br>
> **Scope:** 用一个上海到东京的固定 OTA 场景，演示“离线整合记忆—发现旧计划冲突—模拟安全分支—人工审核—版本撤销”的完整闭环。<br>
> **Decisions:** 默认只运行本地确定性内核；可选 LLM 只能通过 `127.0.0.1` sidecar 提议受限候选，不能改写硬事实或直接提交。<br>
> **Acceptance criteria:** 黄金输入稳定产生 `9 → 12 → 3 → 3 → 2 → 2`；接受只生成 V4 Draft；Undo 恢复 V3 Plan Content Signature 且 Audit Signature 继续变化。<br>
> **Non-goals:** 实时库存、真实价格、自动预订、付款、改签、取消、外部通知与生产权限系统。<br>
> **Evidence/links:** [PRD](docs/PRD.md) · [研究](docs/RESEARCH.md) · [架构](docs/ARCHITECTURE.md) · [评测](docs/EVALUATION.md)

这是一个“可审计的 Dreaming”产品与工程 Demo，不是聊天摘要。系统冻结当前计划、事件、库存与时钟，重放证据，解决冲突，在无外部写权限的沙盒中模拟候选方案；只有用户明确审核后，才会生成新的本地计划草案。

> **重要提示：全部酒店、景点、价格、营业日历和用户故事均为合成数据。任何 Proposal 都未预订、不可直接执行，也不代表实时库存或报价。**

## 黄金演示结果

固定时钟为 `2026-09-01T21:30:00+08:00`，时区 `Asia/Shanghai`，种子为 `tokyo-family-2026-v1`。Plan V3 总价 ¥18,250，原同行人是两位成人和一名 6 岁儿童；奶奶加入且膝盖不适后，系统应发现：酒店最多住 3 人、Day 2 步行 11.8 km 且有不可避免楼梯、合成景点“湾岸数字艺术馆”在计划到访的周二闭馆。

| 结果 | V3 | 极简变更 | 舒适优先 |
|---|---:|---:|---:|
| 总价 | ¥18,250 | ¥18,870（+¥620） | ¥19,330（+¥1,080） |
| Day 2 步行 | 11.8 km | 6.4 km | 4.1 km |
| 房间容量 | 3 | 4 | 4 |
| 不可避免楼梯 | 有 | 无 | 无 |
| 计划时段闭馆 | 1 | 0 | 0 |
| 硬约束违反 | 3 | 0 | 0 |

运行对象计数必须是：`9 Episodes → 12 Claims → 3 Conflicts → 3 Hypotheses → 2 Scenarios → 2 Proposals`。另有一条 `family-trip` Candidate Memory，未确认前只用于解释与个性化展示，不进入计划校验、打分或排序。

## 快速开始

要求 Node.js `20.19+` 或 `22.12+`，建议 npm `10+`。

```bash
cd dreaming-memory-lab
npm ci
npm run dev
```

浏览器打开终端显示的 `http://127.0.0.1:<port>`。默认路径不需要互联网，也不会请求真实 OTA 服务。

完整验证：

```bash
cd dreaming-memory-lab
npm run verify
```

也可以分开执行：

```bash
npm run test
npm run build
npm run test:e2e
```

生产构建预览：

```bash
npm run build
npm run preview
```

Playwright 配置使用本地预览地址 `http://127.0.0.1:4178`。命令退出码与测试报告才是验证结论；本文不把“存在测试文件”写成“测试已经通过”。

## 演示路径

1. 加载东京黄金场景，先看 Plan V3 与 9 条 Episode。
2. 启动 Dream Run；产品视角看 Recall / Reconcile / Imagine / Wake，工程视角看 11 个引擎阶段。
3. 在 Wake Report 中查看 3 个冲突、2 个可行方案及独立 Candidate Memory。
4. 打开 `Proposal → Scenario → Claim → EvidenceAnchor → SourceRef` 证据链。
5. 接受“舒适优先”，只生成 `plan_version_tokyo_v4_draft`，不发生预订。
6. Undo 后恢复 V3 的 Plan Content Signature，同时确认 Audit Signature 已前进。

详见 [5 分钟与 30 秒演示脚本](docs/DEMO_SCRIPT.md)。

## 系统边界

- **事实层：** 人数、预算、价格、容量、营业时间和有效期只允许确定性提取器写入。
- **模拟层：** `sim_` 对象永远不能成为事实前提；只有 `feasible=true` 且硬冲突为 0 的 Scenario 才能形成 Proposal。
- **记忆层：** Candidate Memory 默认隔离，确认、拒绝、稍后、删除与 Undo 都拥有独立审核记录。
- **提交层：** Proposal 通过当前 plan head、冻结快照、必要前提、校验签名和幂等键的 CAS 检查后，才可原子追加本地草案。
- **网络层：** 默认完全离线；可选 sidecar 只接受字面地址 `http://127.0.0.1:<port>`，项目不内置通用远程 LLM 端点。
- **外部动作：** Dream Sandbox 没有预订、付款、改签、取消或通知权限。

## 项目地图

```text
dreaming-memory-lab/
├── src/data/                 # 东京黄金 fixture
├── src/domain/               # 类型、证据、冲突、模拟、Dream Run、审核与撤销
├── src/adapters/             # 确定性 Adapter 与受限 localhost sidecar 契约
├── src/app/                  # React 产品界面
├── e2e/                      # Playwright 端到端与视觉验证（若当前分支已生成）
├── docs/                     # 产品、研究、架构、数据、安全、评测和演示文档
├── artifacts/                # 仅由验证流程生成的报告与截图（若已运行）
├── feishu/                   # 飞书文档/画板交付素材（若已生成）
└── package.json              # 本地运行与验证入口
```

完整文档：

- [产品需求文档 PRD](docs/PRD.md)
- [行业与学术调研](docs/RESEARCH.md)
- [系统架构](docs/ARCHITECTURE.md)
- [数据模型](docs/DATA_MODEL.md)
- [设计思考与取舍](docs/DESIGN_RATIONALE.md)
- [测试与评测](docs/EVALUATION.md)
- [安全与隐私](docs/SECURITY_AND_PRIVACY.md)
- [演示脚本](docs/DEMO_SCRIPT.md)
- [LLM Adapter 契约](docs/LLM_ADAPTER.md)

## Screenshots

下列文件名是视觉验收契约，不是现有截图链接。只有验证流程实际生成且人工审查后，才可作为“界面已验证”的证据。

| 计划文件名 | 视口 | 必须表达的状态 |
|---|---|---|
| `artifacts/screenshots/awake-desktop.png` | 1440×900 | Plan V3、事件和合成数据警告 |
| `artifacts/screenshots/running-desktop.png` | 1440×900 | 四宏阶段与真实内核耗时 |
| `artifacts/screenshots/wake-desktop.png` | 1440×900 | 3 冲突、2 方案、Candidate Memory |
| `artifacts/screenshots/accepted-desktop.png` | 1440×900 | V4 Draft、未预订 |
| `artifacts/screenshots/undone-desktop.png` | 1440×900 | V3 内容恢复、Audit 前进 |
| `artifacts/screenshots/failed-desktop.png` | 1440×900 | Adapter 失败且状态未丢失 |
| `artifacts/screenshots/guided-mobile.png` | 390×844 | Guided Demo 移动布局 |

## 文档证据原则

设计规格解释“应当怎样”，源代码和测试解释“当前契约怎样”，`npm run verify` 与验证产物解释“这次构建实际怎样”。三者不互相替代。研究引用只支持行业定位和设计类比，不能替代 OTA 事实校验或生产安全评估。
