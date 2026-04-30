# 大理视觉图谱 Dali Visual Atlas

一个以云南大理为地理主题的 AI Flipbook 风格视觉浏览器原型。它把旅行攻略从“文字列表”改造成“可点击的生成式视觉图谱”：从大理鸟瞰页开始，点击苍山、洱海、古城、喜洲或白族扎染等区域，即可进入更深一层的视觉页面与知识分支。

> 当前版本是纯前端原型：使用 React 本地状态和预生成视觉页模拟 Flipbook 的核心交互，为后续接入 RAG、图像生成、点击坐标理解和视频流过渡预留结构。

## 预览

![Dali Visual Atlas desktop overview](docs/screenshots/desktop-overview.png)

<p align="center">
  <img src="docs/screenshots/mobile-overview.png" alt="Dali Visual Atlas mobile overview" width="300" />
</p>

## 生成式图谱页面

| 大理总览 | 洱海 |
| --- | --- |
| ![大理总览生成图谱页](public/atlas/dali-overview.png) | ![洱海生成图谱页](public/atlas/erhai.png) |

| 苍山与古城 | 白族扎染 |
| --- | --- |
| ![苍山与大理古城生成图谱页](public/atlas/cangshan-ancient-city.png) | ![白族扎染生成图谱页](public/atlas/bai-tiedye.png) |

## 项目定位

灵感来自 [flipbook.page](https://flipbook.page/) 的“无限视觉浏览器”实验：页面本身是一张由模型生成的图片，用户点击图片中的某个区域，系统理解点击对象并生成下一张更深入的视觉页。

本项目将这个模式落到一个具体目的地：**中国云南大理**。

核心体验：

1. 从大理地区鸟瞰图谱开始。
2. 点击地图上的热点，如苍山、洱海、大理古城、喜洲、白族扎染。
3. 页面出现水波点击反馈和“草稿生成中”状态。
4. 应用切换到对应的子页面，并更新右侧事实面板。
5. 底部历史轨记录探索路径，形成类似 `大理 → 洱海 → 小普陀 → 湿地生态` 的视觉知识链。

## 功能特性

- **视觉图谱画布**：主区域展示大理主题的生成式地图/图鉴页面。
- **点击热点导航**：地图上的可点击区域会触发下一层页面或概念分支。
- **草稿生成反馈**：使用点击水波、loading chip 模拟“先出草稿、再出高清”的 AI 生成流程。
- **右侧详情面板**：展示所选主题的说明、事实笔记、来源置信度和推荐下一步。
- **底部历史轨**：用缩略图记录已生成/已访问页面，便于回跳。
- **提示词入口**：预设大理 2 日路线、洱海生态廊道、喜洲白族建筑等快捷探索主题。
- **响应式布局**：桌面端为画布 + 详情面板，移动端收敛为单列浏览体验。

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 构建 | [Vite](https://vite.dev/) |
| UI | [React](https://react.dev/) |
| 图标 | [lucide-react](https://lucide.dev/) |
| 样式 | 原生 CSS + CSS variables |
| 数据 | 本地静态页面元数据 |

项目目前不依赖后端服务，也不需要数据库。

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

打开 Vite 输出的本地地址，通常是：

```text
http://localhost:5174/
```

构建生产版本：

```bash
npm run build
```

本地预览生产构建：

```bash
npm run preview
```

## 项目结构

```text
dali-flipbook/
├── docs/
│   ├── flipbook-dali-research.md       # Flipbook 调研与大理资料整理
│   └── screenshots/                    # README 展示截图
│       ├── desktop-overview.png
│       └── mobile-overview.png
├── public/
│   └── atlas/                          # 生成式视觉图谱资产
│       ├── bai-tiedye.png
│       ├── cangshan-ancient-city.png
│       ├── dali-overview.png
│       └── erhai.png
├── src/
│   ├── App.jsx                         # 页面数据、交互状态和主 UI
│   ├── main.jsx                        # React 入口
│   └── styles.css                      # 全局视觉系统和响应式样式
├── index.html
├── package.json
└── README.md
```

## 交互实现说明

当前版本把“AI 生成浏览器”的关键链路拆成了可前端模拟的结构：

- `src/App.jsx` 中的 `pages` 保存每个视觉页的标题、图片、热点坐标、事实笔记、来源置信度和推荐分支。
- 每个 hotspot 是一个绝对定位按钮，坐标以百分比写在页面元数据中。
- 点击 hotspot 后调用 `explore(targetId, point)`。
- `explore` 会先更新点击位置和草稿生成状态，再在短延迟后切换到目标页面。
- 如果目标分支还没有完整视觉页，就只在右侧面板展示概念分支，不强行跳转。

这使得后续接真实 AI 后端时，可以自然替换为：

1. 检索大理资料和官方来源。
2. 生成结构化页面 spec。
3. 根据 spec 生成视觉图谱图片。
4. 返回图片、热点区域、事实引用和下一步分支。

## 资料来源

调研文档见：[docs/flipbook-dali-research.md](docs/flipbook-dali-research.md)

主要参考主题：

- 大理市地理位置、苍山洱海格局。
- 大理古城、喜洲、龙尾关等历史文化街区。
- 洱海生态廊道、湖岸村落和骑行路线。
- 周城/喜洲白族扎染工艺。

主要官方来源：

- [大理市概况](https://www.yndali.gov.cn/dlsrmzf/c103380/pc/content/1981555722914205696/content_1981555722914205696.html)
- [大理旅游资源](https://www.yndali.gov.cn/dlsrmzf/c103380/pc/content/1985989376943951872/content_1985989376943951872.html)
- [洱海官方旅游页](https://www.dali.gov.cn/dlzrmzf/c101724/pc/content/1968886945315655680/content_1968886945315655680.html)
- [苍山官方旅游页](https://www.dali.gov.cn/dlzrmzf/c101724/pc/content/1968887167324360704/content_1968887167324360704.html)
- [白族扎染故事](https://www.dali.gov.cn/dlzrmzf/c101725/pc/content/1968887141365813248/content_1968887141365813248.html)

## 后续路线图

- 接入真实图像生成 API，将静态视觉页替换为实时生成。
- 增加 RAG 检索层，为每张视觉页生成真实引用。
- 使用视觉模型理解非热点区域点击。
- 为每个生成节点提供可分享 URL。
- 增加 WebSocket/MediaSource 视频流过渡。
- 增加真实旅行路线规划和导出视觉行程单。
- 支持更多目的地，形成多城市视觉图谱模板。

## 当前限制

- 视觉页是静态图片，尚未实时生成。
- 点击识别依赖预设 hotspot，而不是视觉模型。
- 来源置信度是原型展示数据，不是实时计算结果。
- 涉及票价、开放时间、天气、交通和预约的信息需要上线前重新验证。
- 目前还没有添加 `LICENSE` 文件；公开仓库不等于自动授权复用。

## 开发约定

- UI 文本、按钮、面板和控件尽量保留在 React/CSS 中，避免全部烘焙进图片。
- 生成式图谱资产放在 `public/atlas/`。
- README 展示截图放在 `docs/screenshots/`。
- `artifacts/`、`dist/`、`node_modules/` 不进入版本库。

