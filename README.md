# Dali Visual Atlas

An AI Flipbook-style visual browser for exploring Dali, Yunnan. Instead of presenting travel information as a conventional text itinerary, the prototype turns Dali into a generated visual atlas: tap a region on the image, branch into a deeper page, and keep a breadcrumb-like trail of visual exploration.

The current build is a front-end prototype. It simulates the Flipbook interaction model with local state and pre-generated atlas pages, while leaving clear seams for a future image-generation, retrieval, and live-video backend.

## Preview

![Dali Visual Atlas desktop overview](docs/screenshots/desktop-overview.png)

<p align="center">
  <img src="docs/screenshots/mobile-overview.png" alt="Dali Visual Atlas mobile overview" width="300" />
</p>

## Generated Atlas Pages

| Dali Overview | Erhai Lake |
| --- | --- |
| ![Dali overview generated atlas page](public/atlas/dali-overview.png) | ![Erhai generated atlas page](public/atlas/erhai.png) |

| Cangshan + Ancient City | Bai Tie-dye |
| --- | --- |
| ![Cangshan and Dali Ancient City generated atlas page](public/atlas/cangshan-ancient-city.png) | ![Bai tie-dye generated atlas page](public/atlas/bai-tiedye.png) |

## What This Project Recreates

This project is inspired by the recent Flipbook-style AI browser pattern:

1. The main page is a generated image, not a conventional article layout.
2. Clickable visual regions behave like search queries.
3. Each click produces a deeper child page.
4. The user journey is stored as a visual history rail.
5. A side panel keeps the experience grounded with notes, source confidence, and suggested next branches.

For this prototype, the chosen geography is Dali:

- Cangshan and Erhai as the core spatial frame.
- Dali Ancient City, Xizhou, Shuanglang, Haidong, and Little Putuo as exploration anchors.
- Bai tie-dye and village craft as a cultural branch.
- Lake-loop routing and ecology as practical branches.

## Features

- **Visual atlas canvas**: large generated map-like pages with Dali-specific landmarks.
- **Tap-to-expand interaction**: hotspots simulate selecting visual regions and generating deeper pages.
- **Draft generation state**: a short loading chip and ripple marker imitate the fast-draft-to-final generation flow.
- **Grounded inspector**: right-side panel shows page description, factual notes, source confidence, and next branches.
- **History rail**: generated page history is displayed as visual thumbnails.
- **Prompt chips**: quick entry points for common Dali exploration themes.
- **Responsive layout**: desktop workspace plus a compact mobile presentation.

## Tech Stack

- [Vite](https://vite.dev/)
- [React](https://react.dev/)
- [lucide-react](https://lucide.dev/)
- CSS modules are not used; styling is plain CSS in `src/styles.css`.

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, usually:

```text
http://localhost:5174/
```

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Project Structure

```text
.
├── docs/
│   ├── flipbook-dali-research.md
│   └── screenshots/
│       ├── desktop-overview.png
│       └── mobile-overview.png
├── public/
│   └── atlas/
│       ├── bai-tiedye.png
│       ├── cangshan-ancient-city.png
│       ├── dali-overview.png
│       └── erhai.png
├── src/
│   ├── App.jsx
│   ├── main.jsx
│   └── styles.css
├── index.html
├── package.json
└── README.md
```

## Interaction Model

The prototype keeps the full interaction local:

- `pages` in `src/App.jsx` contains page metadata, generated image paths, hotspot positions, factual notes, source confidence, and branch ids.
- Clicking a hotspot calls `explore(targetId, point)`.
- The app briefly sets a draft state, moves the ripple marker to the click point, then switches to the next generated page after a short delay.
- If the branch does not yet have a full visual page, it appears as a conceptual branch in the side panel instead of navigating.

This mirrors the shape of a production pipeline without requiring an AI backend.

## Future AI Backend Direction

A production version could split generation into four layers:

1. **Retrieval layer**: load curated Dali sources, official tourism pages, local notes, and route data.
2. **Page planning layer**: produce a structured page spec with title, facts, layout, clickable regions, and citations.
3. **Image generation layer**: generate a full visual page from the page spec.
4. **Interaction layer**: map click coordinates to known regions first, then fall back to vision-based subject detection.

Optional later work:

- Shareable generated nodes.
- Real RAG citations in the inspector.
- Image upload as a starting point.
- WebSocket-based video transitions.
- Route planning mode for actual trips.
- Exportable visual itinerary.

## Research Notes

The background research and Dali source links are collected in:

[docs/flipbook-dali-research.md](docs/flipbook-dali-research.md)

Key local themes:

- Cangshan and Erhai geography.
- Dali Ancient City and Xizhou as historical/cultural districts.
- Bai tie-dye as a craft branch.
- Erhai ecological corridor and lake-loop travel.

## Current Limitations

- The generated pages are static assets, not generated live.
- Hotspot detection is deterministic rather than vision-based.
- The source confidence values are prototype UI data, not computed scores.
- Travel facts that depend on current conditions, tickets, opening hours, transport, or weather should be verified before real-world use.
- No license file has been added yet.

## Development Notes

- Keep UI text in React/CSS rather than baking it into generated images.
- Keep generated atlas art in `public/atlas/` so it can be served directly by Vite.
- Keep README and verification screenshots in `docs/screenshots/`.
- `artifacts/`, `dist/`, and `node_modules/` are intentionally ignored.

