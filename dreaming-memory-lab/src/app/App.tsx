import {
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { AppShell } from "../components/AppShell";
import { FailurePanel } from "../components/FailurePanel";
import { DreamRunView } from "../features/guided/DreamRunView";
import { GuidedDemo } from "../features/guided/GuidedDemo";
import { ReviewVersions } from "../features/guided/ReviewVersions";
import { WakeReport } from "../features/guided/WakeReport";
import { LabPage } from "../features/lab/LabPage";
import { ResearchPage } from "../features/research/ResearchPage";
import {
  createLabStore,
  type LabPerspective,
  type LabRoute,
  type LabStore,
  type LabStoreSnapshot,
} from "../state/labStore";

export interface AppSurfaceContext {
  snapshot: LabStoreSnapshot;
  store: LabStore;
}

export type AppSurface = ReactNode | ((context: AppSurfaceContext) => ReactNode);

export interface AppProps {
  store?: LabStore;
  labSurface?: AppSurface;
  researchSurface?: AppSurface;
  dreamRunSurface?: AppSurface;
  wakeReportSurface?: AppSurface;
  reviewSurface?: AppSurface;
}

type ShellCommands = LabStore["commands"] & {
  setRoute?: (route: LabRoute) => void;
  switchPerspective?: (perspective?: LabPerspective) => void;
};

function renderSurface(
  surface: AppSurface | undefined,
  context: AppSurfaceContext,
) {
  return typeof surface === "function" ? surface(context) : surface;
}

export function App({
  store: injectedStore,
  labSurface,
  researchSurface,
  dreamRunSurface,
  wakeReportSurface,
  reviewSurface,
}: AppProps = {}) {
  const storeRef = useRef<LabStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = injectedStore ?? createLabStore();
  }
  const store = storeRef.current;
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  const [fallbackRoute, setFallbackRoute] = useState(snapshot.route);
  const [fallbackPerspective, setFallbackPerspective] = useState(
    snapshot.perspective,
  );
  const commands = store.commands as ShellCommands;
  const route = commands.setRoute === undefined ? fallbackRoute : snapshot.route;
  const perspective =
    commands.switchPerspective === undefined
      ? fallbackPerspective
      : snapshot.perspective;
  const context = { snapshot, store };

  const changeRoute = (next: LabRoute) => {
    if (commands.setRoute !== undefined) commands.setRoute(next);
    else setFallbackRoute(next);
  };
  const changePerspective = (next: LabPerspective) => {
    if (commands.switchPerspective !== undefined) {
      commands.switchPerspective(next);
    } else {
      setFallbackPerspective(next);
    }
  };

  let surface: ReactNode;
  if (route === "guided") {
    const dreamRun = renderSurface(dreamRunSurface, context) ?? (
      <DreamRunView
        run={snapshot.result}
        projection={snapshot.projection}
        snapshot={snapshot}
        commands={store.commands}
      />
    );
    const wakeReport = renderSurface(wakeReportSurface, context) ?? (
      <WakeReport
        run={snapshot.result}
        projection={snapshot.projection}
        snapshot={snapshot}
        commands={store.commands}
      />
    );
    const review = renderSurface(reviewSurface, context) ?? (
      <ReviewVersions snapshot={snapshot} commands={store.commands} />
    );
    surface = (
      <GuidedDemo
        snapshot={snapshot}
        commands={store.commands}
        perspective={perspective}
        dreamRun={dreamRun}
        wakeReport={wakeReport}
        review={review}
      />
    );
  } else if (route === "lab") {
    surface =
      renderSurface(labSurface, context) ?? (
        <LabPage
          projection={snapshot.projection}
          run={snapshot.result}
          externalOperations={snapshot.externalOperations}
        />
      );
  } else {
    surface = renderSurface(researchSurface, context) ?? <ResearchPage />;
  }

  return (
    <AppShell
      route={route}
      perspective={perspective}
      phase={snapshot.phase}
      onRouteChange={changeRoute}
      onPerspectiveChange={changePerspective}
    >
      {snapshot.readOnly && snapshot.warning !== null ? (
        <div className="app-shell__recovery">
          <FailurePanel
            problem={snapshot.warning}
            recoveryLabel="重置 Demo"
            onRecover={() => void store.commands.resetDemo()}
            focusOnMount
          />
        </div>
      ) : null}
      {surface}
    </AppShell>
  );
}
