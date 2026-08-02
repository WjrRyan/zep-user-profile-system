import type { ReactNode } from "react";

import type {
  LabPerspective,
  LabPhase,
  LabRoute,
} from "../state/labStore";
import { StatusBadge } from "./StatusBadge";

interface AppShellProps {
  route: LabRoute;
  perspective: LabPerspective;
  phase: LabPhase;
  onRouteChange: (route: LabRoute) => void;
  onPerspectiveChange: (perspective: LabPerspective) => void;
  children: ReactNode;
}

const routeLabels: ReadonlyArray<{ id: LabRoute; label: string }> = [
  { id: "guided", label: "Guided Demo" },
  { id: "lab", label: "Lab" },
  { id: "research", label: "Research" },
];

export function AppShell({
  route,
  perspective,
  phase,
  onRouteChange,
  onPerspectiveChange,
  children,
}: AppShellProps) {
  return (
    <div
      className="app-shell"
      data-route={route}
      data-perspective={perspective}
      data-phase={phase}
    >
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>

      <header className="app-shell__header">
        <div className="app-shell__brand" aria-label="产品标识">
          <span className="app-shell__brand-mark" aria-hidden="true">
            DM
          </span>
          <div>
            <strong>Dreaming Memory Lab</strong>
            <span>OTA TRAVEL AGENT</span>
          </div>
        </div>

        <nav className="app-shell__nav" aria-label="主导航">
          {routeLabels.map((item) => (
            <button
              key={item.id}
              type="button"
              className="app-shell__nav-item"
              aria-current={route === item.id ? "page" : undefined}
              onClick={() => onRouteChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="app-shell__controls">
          <StatusBadge tone="verified">
            Local Deterministic · 本地确定性模拟器
          </StatusBadge>
          <fieldset className="perspective-switch">
            <legend>同一场梦，两种视角</legend>
            <div className="perspective-switch__buttons">
              <button
                type="button"
                aria-pressed={perspective === "product"}
                onClick={() => onPerspectiveChange("product")}
              >
                产品视角
              </button>
              <button
                type="button"
                aria-pressed={perspective === "engineer"}
                onClick={() => onPerspectiveChange("engineer")}
              >
                工程视角
              </button>
            </div>
          </fieldset>
        </div>
      </header>

      <div className="synthetic-notice" role="note">
        <strong>Synthetic Data</strong>
        <span>合成演示数据，不代表实时价格、库存或营业状态；全程未预订。</span>
      </div>

      <main id="main-content" className="app-shell__main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
