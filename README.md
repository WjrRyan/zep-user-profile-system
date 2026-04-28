# Dali Visual Atlas / 大理视觉图谱

An interactive AI-powered flipbook prototype that lets you explore Dali, Yunnan through a visual atlas experience. Click anywhere on a generated map page to dive deeper into landmarks, culture, and geography.

大理视觉图谱 — 一个基于 AI 的交互式视觉浏览原型，让你通过点击地图页面任意位置，逐层深入探索大理的地标、文化与地理。

---

## What It Does

Dali Visual Atlas reimagines how we explore a destination. Instead of scrolling through text articles or photo galleries, you navigate a **visual knowledge graph**:

1. Start with a bird's-eye illustrated map of the Dali region
2. Click any hotspot (Cangshan, Erhai, Ancient City, Xizhou, Bai Tie-dye...)
3. The system identifies what you tapped and generates a deeper child page
4. Your exploration path becomes a trail: `Dali → Erhai → Little Putuo → bird migration`
5. Each page shows grounded facts, source confidence scores, and suggested next pages

Inspired by [flipbook.page](https://flipbook.page/), this prototype applies the "infinite visual browser" concept to a specific destination — Dali, Yunnan, China.

---

## Screenshots

> The app renders four main atlas pages, each with interactive hotspots and an inspector panel:

| Page | Description |
|------|-------------|
| **Dali Overview** (大理总览) | Aerial field-map of the Dali basin — Cangshan, Erhai, old towns, Bai villages |
| **Erhai Lake** (洱海) | Shore villages, cycling routes, Little Putuo, wetland ecology |
| **Cangshan + Ancient City** (苍山与古城) | Mountain vertical ecology, old city gates, cloud path, cableway |
| **Bai Tie-dye** (白族扎染) | Indigo vats, binding patterns, courtyard workshops, Xizhou streets |

---

## Features

- **Interactive Hotspot Navigation** — Click labeled pins on each generated map to explore sub-topics. Hotspots pulse on hover and show an active state.
- **Inspector Panel** — Right sidebar shows the selected topic's description, grounded notes (sourced from official Dali tourism data), and source confidence meters.
- **Exploration History** — Bottom timeline rail tracks your browsing path as thumbnail cards. Click any past page to jump back.
- **Draft Generation Animation** — A "Draft generating" chip with sparkle animation provides visual feedback while a new page loads.
- **Search & Quick Prompts** — Search bar with `⌘K` shortcut, plus one-click prompt chips (大理 2 日视觉路线, 洱海生态廊道, etc.).
- **Responsive Design** — Adapts from desktop (side-by-side stage + inspector) to tablet and mobile layouts.
- **Grounded Facts** — Every page shows notes sourced from official Yunnan/Dali government tourism pages with confidence percentage bars.
- **Branch Suggestions** — "Suggested Next" section recommends deeper topics (e.g., from Erhai → Cycling Route, Little Putuo, Wetland Ecology).

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 19 + Vite 7 |
| Styling | Pure CSS (custom properties, no framework) |
| Icons | Lucide React |
| Language | JavaScript (JSX) |

No backend required — this is a fully static frontend prototype with pre-defined atlas pages and hotspot data.

---

## Project Structure

```
dali-flipbook/
├── index.html                  # App entry point
├── package.json
├── public/
│   └── atlas/                  # Generated atlas page images
│       ├── dali-overview.png
│       ├── erhai.png
│       ├── cangshan-ancient-city.png
│       └── bai-tiedye.png
├── src/
│   ├── main.jsx                # React root mount
│   ├── App.jsx                 # Main application component
│   └── styles.css              # Global styles & responsive breakpoints
└── docs/
    └── flipbook-dali-research.md   # Design research & grounding notes
```

---

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn

### Install & Run

```bash
# Clone the repository
git clone https://github.com/WjrRyan/dali-flipbook.git
cd dali-flipbook

# Install dependencies
npm install

# Start dev server (available at http://localhost:5173)
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

### Available Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | Build optimized production bundle |
| `npm run preview` | Preview production build locally |

---

## Design Decisions

**Paper & Ink Aesthetic** — The UI uses warm parchment tones (`#f8f3ea`), serif headings, and subtle vignettes to evoke a field atlas or travel journal, not a typical SaaS dashboard.

**Hotspot-First Navigation** — Instead of menus or tabs, navigation happens by clicking directly on the map image. This mirrors the "tap anywhere to go deeper" interaction from flipbook.page.

**Grounded Confidence** — Each fact block shows where the information came from and a confidence score. This transparency addresses the accuracy concerns raised in the original Flipbook HN discussion.

---

## Data Sources

Atlas content is grounded in official sources:

- [Dali City Overview](https://www.yndali.gov.cn/dlsrmzf/c103380/pc/content/1981555722914205696/content_1981555722914205696.html) — Yunnan Dali government
- [Dali Tourism Resources](https://www.yndali.gov.cn/dlsrmzf/c103380/pc/content/1985989376943951872/content_1985989376943951872.html)
- [Erhai Official Tourism](https://www.dali.gov.cn/dlzrmzf/c101724/pc/content/1968886945315655680/content_1968886945315655680.html)
- [Cangshan Official Tourism](https://www.dali.gov.cn/dlzrmzf/c101724/pc/content/1968887167324360704/content_1968887167324360704.html)
- [Bai Tie-dye Story](https://www.dali.gov.cn/dlzrmzf/c101725/pc/content/1968887141365813248/content_1968887141365813248.html)

---

## Future Directions

- **Dynamic AI Generation** — Connect to an image generation API (DALL-E 3, Midjourney, etc.) to generate atlas pages on-the-fly instead of using static images
- **Click Coordinate Understanding** — Use a vision model to identify clicked regions when they fall outside predefined hotspots
- **Video Stream Transitions** — Animate between pages using an LTX-style video streaming backend
- **More Destinations** — Generalize the atlas concept to other cities/regions
- **Offline / PWA** — Make the atlas work offline as a travel companion

---

## Inspiration

- [flipbook.page](https://flipbook.page/) — The "infinite visual browser" concept that inspired this project
- [Hacker News Discussion](https://news.ycombinator.com/item?id=47867048) — Community feedback on the original Flipbook

---

## License

Private repository. All rights reserved.
