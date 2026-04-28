import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Camera,
  ChevronLeft,
  Compass,
  Download,
  Grid3X3,
  ImagePlus,
  Layers3,
  MapPin,
  Route,
  Search,
  Share2,
  Sparkles,
  Waves,
  X,
} from 'lucide-react';

const pages = {
  overview: {
    id: 'overview',
    number: '01',
    title: 'Dali Overview',
    eyebrow: 'Cangshan and Erhai',
    cn: '大理总览',
    image: '/atlas/dali-overview.png',
    description:
      'A generated field-map of Dali: Cangshan to the west, Erhai through the basin, old towns and Bai villages connected by the lake route.',
    facts: [
      'Dali sits in western-central Yunnan, between Cangshan and Erhai.',
      'The city contains historical districts such as Dali Ancient City and Xizhou.',
      'The strongest exploration paths are geography, old-town culture, Bai craft, lake ecology, and routes.',
    ],
    source: [
      ['Official Dali overview', 93],
      ['Tourism resource pages', 88],
      ['Generated visual plan', 81],
    ],
    hotspots: [
      { id: 'cangshan', x: 27, y: 31, label: 'Cangshan', icon: Compass },
      { id: 'erhai', x: 57, y: 46, label: 'Erhai', icon: Waves },
      { id: 'ancient-city', x: 38, y: 64, label: 'Ancient City', icon: BookOpen },
      { id: 'xizhou', x: 77, y: 69, label: 'Xizhou', icon: MapPin },
      { id: 'tie-dye', x: 86, y: 78, label: 'Bai Tie-dye', icon: Sparkles },
    ],
    branches: ['erhai', 'cangshan', 'tie-dye', 'route'],
  },
  erhai: {
    id: 'erhai',
    number: '02',
    title: 'Erhai Lake',
    eyebrow: 'Water routes and ecology',
    cn: '洱海',
    image: '/atlas/erhai.png',
    description:
      'Erhai becomes the blue interface of Dali: shore villages, cycling roads, birds, small islands, and shifting views back toward Cangshan.',
    facts: [
      'Official materials describe Erhai as one of China’s well-known freshwater lakes.',
      'The lake is roughly 40.5 km north-south and 3-9 km east-west.',
      'Good sub-branches include Little Putuo, ecological corridor, bird watching, and west-shore cycling.',
    ],
    source: [
      ['Erhai official tourism page', 94],
      ['Dali tourism resources', 86],
      ['Generated visual plan', 79],
    ],
    hotspots: [
      { id: 'route', x: 70, y: 62, label: 'Cycling route', icon: Route },
      { id: 'little-putuo', x: 48, y: 33, label: 'Little Putuo', icon: MapPin },
      { id: 'ecology', x: 15, y: 31, label: 'Wetland ecology', icon: Waves },
      { id: 'xizhou', x: 83, y: 37, label: 'Villages', icon: Camera },
    ],
    branches: ['route', 'little-putuo', 'ecology', 'overview'],
  },
  cangshan: {
    id: 'cangshan',
    number: '03',
    title: 'Cangshan + Ancient City',
    eyebrow: 'Mountain shadow, old stone',
    cn: '苍山与古城',
    image: '/atlas/cangshan-ancient-city.png',
    description:
      'A mountain-to-city page for Dali: vertical ecology, old gates, tiled roofs, streams, cableway traces, and Cangshan’s ridge line.',
    facts: [
      'Cangshan and Erhai are national scenic and nature-protection resources.',
      'Cangshan is also recognized as a world geopark.',
      'The old city works as the cultural anchor beneath the mountain landscape.',
    ],
    source: [
      ['Cangshan official tourism page', 92],
      ['Dali city overview', 87],
      ['Generated visual plan', 78],
    ],
    hotspots: [
      { id: 'ecology', x: 11, y: 30, label: 'Vertical ecology', icon: Layers3 },
      { id: 'ancient-city', x: 49, y: 66, label: 'Old city gates', icon: BookOpen },
      { id: 'route', x: 68, y: 31, label: 'Cloud path', icon: Route },
      { id: 'erhai', x: 91, y: 20, label: 'Erhai context', icon: Waves },
    ],
    branches: ['ancient-city', 'ecology', 'erhai', 'overview'],
  },
  'tie-dye': {
    id: 'tie-dye',
    number: '04',
    title: 'Bai Tie-dye',
    eyebrow: 'Xizhou and Zhoucheng craft',
    cn: '白族扎染',
    image: '/atlas/bai-tiedye.png',
    description:
      'A craft field page for Bai tie-dye: indigo vats, bound cloth, pattern samples, courtyard workshops, and village architecture.',
    facts: [
      'Zhoucheng and Xizhou are important places for Bai tie-dye craft stories.',
      'The process centers on folding or stitching cloth, binding patterns, indigo dyeing, washing, and drying.',
      'It is strongest as an interactive branch because every tool and pattern can become a deeper page.',
    ],
    source: [
      ['Bai tie-dye official story', 91],
      ['Dali tourism resources', 83],
      ['Generated visual plan', 80],
    ],
    hotspots: [
      { id: 'xizhou', x: 15, y: 29, label: 'Xizhou streets', icon: MapPin },
      { id: 'indigo', x: 57, y: 68, label: 'Indigo vats', icon: Waves },
      { id: 'patterns', x: 86, y: 48, label: 'Pattern library', icon: Grid3X3 },
      { id: 'route', x: 46, y: 84, label: 'Craft steps', icon: Route },
    ],
    branches: ['patterns', 'indigo', 'xizhou', 'overview'],
  },
};

const branchCopy = {
  route: {
    title: 'Erhai Loop Route',
    cn: '环洱海路线',
    description:
      'A route branch would generate a practical lake loop with west-shore old towns, east-shore lake views, photo stops, and low-impact travel notes.',
  },
  'little-putuo': {
    title: 'Little Putuo',
    cn: '小普陀',
    description:
      'A landmark branch for a small lake island, temple silhouette, bird movement, and east-shore views across Erhai.',
  },
  ecology: {
    title: 'Lake + Mountain Ecology',
    cn: '山湖生态',
    description:
      'This branch should ground visuals in wetlands, plant belts, bird habitats, and Cangshan water systems before generating imagery.',
  },
  'ancient-city': {
    title: 'Dali Ancient City',
    cn: '大理古城',
    description:
      'A historical branch for city gates, street grids, temple towers, tea-horse-road memory, food lanes, and evening walks.',
  },
  xizhou: {
    title: 'Xizhou',
    cn: '喜洲',
    description:
      'A branch for Bai architecture, merchant courtyards, Xizhou baba, fields, and the slower rhythm north of the old city.',
  },
  indigo: {
    title: 'Natural Indigo',
    cn: '靛蓝染料',
    description:
      'A material branch for dye vats, plant sources, oxidation, repeated dipping, and how blue becomes the page’s visual language.',
  },
  patterns: {
    title: 'Pattern Library',
    cn: '纹样库',
    description:
      'A zoomable branch for resist-dye motifs, repeat patterns, family workshops, and a visual archive of cloth details.',
  },
};

const suggestions = [
  '大理 2 日视觉路线',
  '洱海生态廊道',
  '喜洲白族建筑',
  '周城扎染工坊',
  '苍山地质与索道',
];

function App() {
  const [activeId, setActiveId] = useState('overview');
  const [selectedId, setSelectedId] = useState('erhai');
  const [history, setHistory] = useState(['overview']);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState(null);
  const [tapPoint, setTapPoint] = useState({ x: 57, y: 46 });
  const generationTimer = useRef(null);

  const activePage = pages[activeId];
  const selected = pages[selectedId] || branchCopy[selectedId] || pages.overview;
  const visualSelected = pages[selectedId] || activePage;

  const historyPages = useMemo(
    () => history.map((id) => pages[id]).filter(Boolean),
    [history],
  );

  function explore(targetId, point = null) {
    const nextPage = pages[targetId];
    const next = nextPage || branchCopy[targetId] || pages.overview;
    setSelectedId(targetId);
    setTapPoint(point || { x: 50, y: 50 });
    setDraft(next.title);

    window.clearTimeout(generationTimer.current);
    generationTimer.current = window.setTimeout(() => {
      if (nextPage) {
        setActiveId(targetId);
        setHistory((items) => {
          const trimmed = items.filter((id) => id !== targetId);
          return [...trimmed, targetId].slice(-7);
        });
      }
      setDraft(null);
    }, 720);
  }

  function submitQuery(event) {
    event.preventDefault();
    const normalized = query.trim();
    if (!normalized) return;
    const match =
      Object.values(pages).find((page) =>
        `${page.title} ${page.cn} ${page.eyebrow}`.toLowerCase().includes(normalized.toLowerCase()),
      ) ||
      (normalized.includes('洱') ? pages.erhai : null) ||
      (normalized.includes('扎') || normalized.includes('染') ? pages['tie-dye'] : null) ||
      (normalized.includes('山') || normalized.includes('古城') ? pages.cangshan : null);

    explore(match?.id || 'overview', { x: 50, y: 52 });
    setQuery('');
  }

  return (
    <main className="app-shell">
      <section className="topbar" aria-label="Dali Visual Atlas controls">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Compass size={24} />
          </div>
          <div>
            <p>Dali Visual Atlas</p>
            <span>AI Flipbook Prototype</span>
          </div>
        </div>

        <nav className="breadcrumbs" aria-label="Exploration path">
          <button type="button" onClick={() => explore('overview', { x: 43, y: 48 })}>
            Library
          </button>
          <span>/</span>
          <button type="button" onClick={() => explore('overview', { x: 43, y: 48 })}>
            Yunnan
          </button>
          <span>/</span>
          <strong>{activePage.cn}</strong>
        </nav>

        <form className="search-box" onSubmit={submitQuery}>
          <Search size={18} aria-hidden="true" />
          <input
            aria-label="Search Dali atlas"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Dali, Erhai, tie-dye..."
          />
          <kbd>⌘K</kbd>
        </form>

        <div className="toolbar-actions">
          <button type="button" aria-label="Upload reference image" title="Upload reference image">
            <ImagePlus size={18} />
            <span>Upload</span>
          </button>
          <button type="button" aria-label="Share current page" title="Share current page">
            <Share2 size={18} />
            <span>Share</span>
          </button>
        </div>
      </section>

      <section className="workspace">
        <section className="visual-stage" aria-label={`${activePage.title} generated visual page`}>
          <div className="page-frame">
            <img src={activePage.image} alt={`${activePage.title} generated atlas page`} />
            <div className="paper-vignette" aria-hidden="true" />
            {activePage.hotspots.map((hotspot) => {
              const Icon = hotspot.icon;
              return (
                <button
                  className={`hotspot ${selectedId === hotspot.id ? 'hotspot-active' : ''}`}
                  key={hotspot.id}
                  style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%` }}
                  type="button"
                  onClick={() => explore(hotspot.id, { x: hotspot.x, y: hotspot.y })}
                  aria-label={`Explore ${hotspot.label}`}
                  title={hotspot.label}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{hotspot.label}</span>
                </button>
              );
            })}
            <span
              className={`tap-ripple ${draft ? 'tap-ripple-live' : ''}`}
              style={{ left: `${tapPoint.x}%`, top: `${tapPoint.y}%` }}
              aria-hidden="true"
            />
            {draft ? (
              <div className="draft-chip" role="status">
                <Sparkles size={16} aria-hidden="true" />
                <span>Draft generating</span>
                <strong>{draft}</strong>
              </div>
            ) : null}
          </div>
        </section>

        <aside className="inspector" aria-label="Selected place details">
          <div className="inspector-head">
            <div>
              <span className="panel-kicker">{selected.cn || visualSelected.cn}</span>
              <h1>{selected.title}</h1>
            </div>
            <button type="button" aria-label="Close selection" title="Close selection" onClick={() => setSelectedId(activeId)}>
              <X size={18} />
            </button>
          </div>

          <img className="inspector-image" src={visualSelected.image} alt="" />
          <p className="description">{selected.description}</p>

          <section className="fact-block" aria-label="Grounded facts">
            <h2>Grounded Notes</h2>
            {(pages[selectedId]?.facts || pages[activeId].facts).map((fact) => (
              <p key={fact}>
                <Bot size={14} aria-hidden="true" />
                <span>{fact}</span>
              </p>
            ))}
          </section>

          <section className="confidence" aria-label="Source confidence">
            <h2>Source Confidence</h2>
            {(pages[selectedId]?.source || pages[activeId].source).map(([label, score]) => (
              <div className="meter-row" key={label}>
                <span>{label}</span>
                <strong>{score}%</strong>
                <i style={{ width: `${score}%` }} />
              </div>
            ))}
          </section>

          <section className="next-list" aria-label="Suggested next pages">
            <h2>Suggested Next</h2>
            {(pages[selectedId]?.branches || activePage.branches).map((id) => {
              const next = pages[id] || branchCopy[id];
              return (
                <button type="button" key={id} onClick={() => explore(id)} className="next-item">
                  <span>
                    <strong>{next.title}</strong>
                    <small>{next.cn}</small>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              );
            })}
          </section>
        </aside>
      </section>

      <section className="timeline" aria-label="Generated page history">
        <div className="timeline-label">
          <span>History</span>
          <strong>{historyPages.length} pages</strong>
        </div>
        <button className="rail-button" type="button" aria-label="Previous page">
          <ChevronLeft size={18} />
        </button>
        <div className="thumb-rail">
          {historyPages.map((page, index) => (
            <button
              type="button"
              className={`thumb ${page.id === activeId ? 'thumb-active' : ''}`}
              key={page.id}
              onClick={() => {
                setActiveId(page.id);
                setSelectedId(page.id);
              }}
            >
              <img src={page.image} alt="" />
              <span>{String(index + 1).padStart(2, '0')}</span>
              <strong>{page.title}</strong>
            </button>
          ))}
          <button type="button" className="new-page" onClick={() => explore('overview')}>
            <Sparkles size={20} />
            <span>New Page</span>
          </button>
        </div>
        <div className="view-tools" aria-label="View tools">
          <button type="button" aria-label="Grid view" title="Grid view">
            <Grid3X3 size={17} />
          </button>
          <button type="button" aria-label="Export sequence" title="Export sequence">
            <Download size={17} />
          </button>
        </div>
      </section>

      <section className="prompt-strip" aria-label="Prompt suggestions">
        {suggestions.map((item) => (
          <button type="button" key={item} onClick={() => setQuery(item)}>
            {item}
          </button>
        ))}
      </section>
    </main>
  );
}

export default App;
