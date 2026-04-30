# Zep 用户画像系统

一个基于 **Zep / Agent Memory / 用户画像图谱** 方向做的中文企业 SaaS 原型。项目使用 React + Vite + Mock 数据实现，重点展示如何把用户档案从“字段列表”升级为可被智能体使用的上下文系统。

> 当前版本是纯前端 Vibe Coding 原型，没有接真实 Zep Cloud API。它模拟了“主档案库 + Zep 用户记忆图谱 + 上下文包 + 智能体行动建议”的产品形态，方便做产品汇报、方案讨论和后续 PoC。

## 在线产品思路

传统用户档案通常只回答：

- 这个用户是谁？
- 属于哪个公司？
- 当前套餐和状态是什么？

这个原型进一步拆成两个更适合 Agent 使用的视角：

1. **长期画像 Persona**
   - 相对稳定的角色、决策风格、价值驱动、沟通偏好、产品成熟度和主要约束。
   - 适合决定智能体“应该如何理解这个人”。

2. **近期行为与意图**
   - 最近行为、触发事件、活跃工单、意图阶段、紧急度、置信度和下一步建议。
   - 适合决定智能体“现在应该采取什么行动”。

这两个视角共同组成智能体上下文：Persona 提供稳定背景，近期意图提供行动优先级。

## 概念图

![Zep 用户画像系统 Persona / Intent 概念图](docs/screenshots/zep-profile-persona-intent-concept.png)

## 最新界面

默认工作台围绕“长期画像 Persona”和“近期行为与意图”重新组织信息，避免把图谱、JSON、时间线全部挤在首屏。

![Zep 用户画像系统桌面预览](docs/screenshots/zep-profile-persona-intent-desktop.png)

滚动后可以看到完整的近期行为与意图区域，以及右侧智能行动建议。

![近期行为与意图区域](docs/screenshots/zep-profile-persona-intent-desktop-scrolled.png)

移动端为单列堆叠布局。

<p align="center">
  <img src="docs/screenshots/zep-profile-persona-intent-mobile.png" alt="Zep 用户画像系统移动端预览" width="320" />
  <img src="docs/screenshots/zep-profile-persona-intent-mobile-scrolled.png" alt="Zep 用户画像系统移动端 Persona 区域" width="320" />
</p>

## 核心功能

- **中文企业工作台 UI**
  - 左侧导航、顶部工作区/生产环境、全局搜索、新增数据源、立即同步等国内 B 端常见入口。

- **用户列表与状态筛选**
  - 支持按姓名、手机号、公司搜索。
  - 支持活跃用户、沉睡用户、流失风险等生命周期筛选。

- **长期画像 Persona**
  - 角色定位：例如客户成功经理、产品负责人、研发工程师。
  - 决策风格：例如先看 ROI、偏好结论先行、重视证据链。
  - 价值驱动：例如报表分析、续费、API 稳定性、增长激活。
  - 主要约束：例如权限边界、数据准确性、接入稳定性。
  - 触达偏好：例如飞书、企业微信、钉钉、邮件摘要。
  - 产品成熟度：例如稳定使用、沉睡唤醒、试用受阻。

- **近期行为与意图**
  - 当前意图：例如推进续费价值回顾、排除接入阻塞、评估复访价值。
  - 紧急度：高中低语义化展示。
  - 意图阶段：例如评估方案、风险挽回、沉睡唤醒。
  - 意图置信度：模拟 Zep 图谱推理结果。
  - 活跃工单：从近期事件中抽取。
  - 近期触发事件：来自飞书群聊、产品埋点中心、工单系统、CRM 等 Mock 数据源。

- **智能行动建议**
  - 基于 Persona + 近期意图生成下一步最佳动作。
  - 展示推荐理由、关键证据和上下文包摘要。
  - 支持在右侧直接“询问智能体”。

- **Zep 用户记忆图谱**
  - 在「画像图谱」Tab 中展示用户、公司、角色、套餐、来源、风险、事实之间的关系。
  - 默认页不展示大图谱，避免首屏信息过载。

- **上下文包编排**
  - 在「上下文包」Tab 中展示主档案快照、Zep 图谱检索和治理过滤链路。
  - 用 JSON 结构模拟传给智能体的 Context Pack。

- **治理审计**
  - 展示授权范围、敏感信息处理、经营风险和来源追溯。
  - 强调隐私、来源、有效期和租户隔离。

## Mock 数据范围

项目中内置了 5 个中文企业用户样例：

| 用户 | 公司 | 角色 | 生命周期 | 核心场景 |
| --- | --- | --- | --- | --- |
| 李思睿 | 北京智云科技有限公司 | 客户成功经理 | 活跃用户 | 报表导出、续费价值回顾 |
| 王宇航 | 上海云途数字科技 | 产品负责人 | 沉睡用户 | 行业案例、ROI、复访唤醒 |
| 陈佳怡 | 广州袋鼠未来信息技术 | 运营专员 | 活跃用户 | 增长运营、标签体系、自动化触达 |
| 刘子墨 | 深圳星海互联科技 | 研发工程师 | 流失风险 | API 接入、权限隔离、SDK 鉴权 |
| 周雨欣 | 杭州微光科技有限公司 | 市场经理 | 沉睡用户 | 活动模板、标签复盘、邮件触达 |

Mock 数据源包括：

- 飞书群聊
- 企业微信
- 钉钉工作台
- CRM
- 工单系统
- 产品埋点中心
- 产品帮助中心
- 接入日志
- 腾讯会议

## 产品架构假设

```text
主档案库 / CRM / CDP
        │
        │  权威字段：身份、公司、生命周期、套餐、权限、续费窗口
        ▼
Zep User Graph
        │
        │  动态事实：偏好、意图、行为、关系、有效期、来源
        ▼
Context Pack
        │
        │  面向智能体的短上下文：Persona + 近期意图 + 证据 + 治理规则
        ▼
Agent / 客户成功助手 / 产品运营助手
```

建议定位：

- **主档案库**：继续作为 source of truth，保存权威字段。
- **Zep User Graph**：作为动态画像和上下文理解层，保存可变化、可追溯、带时间语义的用户事实。
- **Context Pack**：作为智能体输入层，把主档案字段、Zep 检索结果和治理规则压缩成短上下文。

## 目录结构

```text
zep-user-profile-system/
├── docs/
│   └── screenshots/
│       ├── zep-profile-persona-intent-concept.png
│       ├── zep-profile-persona-intent-desktop.png
│       ├── zep-profile-persona-intent-desktop-scrolled.png
│       ├── zep-profile-persona-intent-mobile.png
│       └── zep-profile-persona-intent-mobile-scrolled.png
├── src/
│   ├── App.jsx        # Mock 数据、状态、组件和核心交互
│   ├── main.jsx       # React 入口
│   └── styles.css     # 中文企业 SaaS 视觉系统与响应式样式
├── index.html
├── package.json
└── README.md
```

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 构建工具 | Vite |
| UI 框架 | React |
| 图标 | lucide-react |
| 样式 | 原生 CSS + CSS variables |
| 数据 | 本地 Mock 数据 |
| 部署形态 | 静态前端应用 |

## 快速开始

环境要求：

- Node.js 18+
- npm

安装依赖：

```bash
npm install
```

启动开发环境：

```bash
npm run dev
```

Vite 会输出本地地址，默认类似：

```text
http://localhost:5175/
```

构建生产版本：

```bash
npm run build
```

本地预览生产构建：

```bash
npm run preview
```

## 已验证内容

当前版本已做过以下验证：

- `npm run build` 构建通过。
- 桌面 1440 × 900 截图检查通过。
- 移动端 390 × 844 截图检查通过。
- 默认页无水平溢出。
- 默认页包含「长期画像 Persona」「近期行为与意图」「智能行动建议」。
- 「画像图谱」Tab 可正常切换。
- 「新增信号」可写入 Mock fact，并更新上下文摘要。
- 切换“刘子墨”等风险用户后，近期意图和行动建议会随用户变化。

## 后续 PoC 方向

1. **接入真实 Zep Cloud**
   - 用 Zep SDK 替换本地 Mock 数据。
   - 将 `thread.add_messages`、`graph.add` 和 `thread.get_user_context` 接入真实链路。

2. **接入主档案库**
   - CRM / CDP / 用户中心作为 source of truth。
   - Zep 只存动态上下文、偏好、意图和可追溯事实。

3. **建立画像 Schema**
   - 定义 Persona 维度：角色、决策风格、价值驱动、约束、偏好渠道。
   - 定义意图维度：当前意图、阶段、紧急度、置信度、下一步动作。

4. **增加评测闭环**
   - 对比“只用主档案字段”和“主档案 + Zep 上下文”的 Agent 回复质量。
   - 评估准确率、响应延迟、token 使用量、来源可追溯性。

5. **治理与权限**
   - 增加租户隔离、PII 脱敏、来源过滤、过期事实剔除。
   - 为每条事实记录来源、有效期和撤销逻辑。

## 当前限制

- 仅为前端 Mock 原型，不包含真实后端。
- 没有真实调用 Zep Cloud、Graphiti 或任何 LLM API。
- 用户事实、意图置信度、行动建议均为本地模拟。
- 图谱布局为前端静态计算，不代表真实 Zep Graph 可视化结果。
- README 中的截图来自本地开发环境。

## License

当前仓库未添加开源许可证。公开仓库不等于自动授权复用；如需复用，请先补充 LICENSE。
