import { useEffect, useRef } from "react";
import { ROUTES, useApp, type Route } from "./state";
import { Button, EngineNotice, Status } from "./ui/kit";
import { Comparison } from "./workspaces/Comparison";
import { Datasets } from "./workspaces/Datasets";
import { Library } from "./workspaces/Library";
import { Mission } from "./workspaces/Mission";
import { Projects } from "./workspaces/Projects";
import { Ranking } from "./workspaces/Ranking";
import { Settings } from "./workspaces/Settings";
import { Workbench } from "./workspaces/Workbench";

const PAGES: Record<Route, () => React.JSX.Element> = {
  mission: Mission,
  library: Library,
  ranking: Ranking,
  comparison: Comparison,
  workbench: Workbench,
  datasets: Datasets,
  projects: Projects,
  settings: Settings,
};

export function App() {
  const app = useApp(),
    { route, go, project, dirty, results, catalog, solver } = app,
    main = useRef<HTMLElement>(null),
    first = useRef(true),
    Page = PAGES[route];
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const at = Number(e.key) - 1;
      if (ROUTES[at]) {
        e.preventDefault();
        go(ROUTES[at][0]);
      }
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  });
  useEffect(() => {
    main.current!.scrollTop = 0;
    if (!first.current) main.current!.focus({ preventScroll: true });
    first.current = false;
    document.title = `${ROUTES.find(([id]) => id === route)![1]}, ${project.name}, Project Kutta`;
  }, [route, project.name]);

  const ranking = results.ranking?.value,
    compared = project.compare.filter((id) => id !== null).length;
  const aside: Partial<Record<Route, string>> = {
    mission: `${project.mission.phases.length} phases`,
    library: `${catalog.audit.geometry_count} sections`,
    ranking: ranking ? (app.rankingFresh ? `${ranking.eligible_count} eligible` : "Out of date") : "Not run",
    comparison: `${compared} of ${project.compare.length}`,
    projects: dirty ? "Unsaved" : undefined,
  };
  return (
    <div className="app">
      <nav className="side" aria-label="Workspaces">
        <div className="brand">
          <svg viewBox="0 0 34 14" width="34" height="14" aria-hidden="true">
            <path d="M1.5 8.2C2.4 3.4 8.6 1.4 15 2.2C21.6 3 27.6 5.8 32.5 9.4C24 10.6 5 12.6 1.5 8.2Z" />
          </svg>
          Project Kutta
        </div>
        <ul>
          {ROUTES.map(([id, name], i) => (
            <li key={id} className={id === "datasets" ? "apart" : undefined}>
              <button
                type="button"
                aria-current={route === id ? "page" : undefined}
                aria-keyshortcuts={`Control+${i + 1}`}
                title={`${name} (Ctrl+${i + 1})`}
                onClick={() => go(id)}
              >
                <span>{name}</span>
                {aside[id] && <small>{aside[id]}</small>}
              </button>
            </li>
          ))}
        </ul>
        <div className="open-project">
          <small>Open project</small>
          <strong>{project.name}</strong>
          <Button onClick={app.saveProject} disabled={!dirty}>
            {dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
      </nav>
      <main ref={main} tabIndex={-1}>
        <EngineNotice />
        <Page key={project.id} />
      </main>
      <footer className="bar">
        <span className="proto">Prototype: recorded engine output, no calculations</span>
        <span>
          <Status tone={solver.available ? "good" : "bad"}>
            {solver.name} {solver.version}, {app.model}
          </Status>
        </span>
        <span>Predictions only. Physical validity not established.</span>
        <span className="end">{app.units === "si" ? "SI units" : "US customary units"}</span>
      </footer>
    </div>
  );
}
