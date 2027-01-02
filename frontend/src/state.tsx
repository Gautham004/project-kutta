/* Application state: the open project, the newest engine results and display settings. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { MissionInput, MissionResult, RankingPolicy, RankingResult, SolverStatus } from "./contracts/engine";
import { EngineError, type Catalog } from "./engine/client";
import { canonical, RecordedEngine, STUDY_IDS, type StudyId } from "./engine/recorded";
import { initialProjects } from "./samples";
import type { UnitSystem } from "./units";

export const ROUTES = [
  ["mission", "Mission"],
  ["library", "Airfoil Library"],
  ["ranking", "Ranking"],
  ["comparison", "Comparison"],
  ["workbench", "Workbench"],
  ["datasets", "Dataset Manager"],
  ["projects", "Projects"],
  ["settings", "Settings"],
] as const;
export type Route = (typeof ROUTES)[number][0];
export const COMPARE_SLOTS = 4;

export interface Project {
  id: string;
  name: string;
  about: string;
  sample: StudyId | null;
  mission: MissionInput;
  policy: RankingPolicy;
  candidateIds: number[];
  /* A section keeps its slot, and so its color and line style, while others come and go. */
  compare: (number | null)[];
}
interface Stamped<T> {
  key: string;
  value: T;
}
export interface Results {
  mission: Stamped<MissionResult> | null;
  ranking: Stamped<RankingResult> | null;
}
type Draft = Pick<Project, "mission" | "policy" | "candidateIds">;
export const missionKey = (p: Draft) => canonical(p.mission);
export const rankingKey = (p: Draft) =>
  canonical([p.mission, p.policy, [...p.candidateIds].sort((a, b) => a - b)]);

interface App {
  engine: RecordedEngine;
  ready: boolean;
  route: Route;
  go: (route: Route, options?: { airfoil?: number }) => void;
  catalog: Catalog;
  solver: SolverStatus;
  projects: Project[];
  project: Project;
  results: Results;
  dirty: boolean;
  openProject: (id: string) => void;
  addProject: (project: Omit<Project, "id" | "sample">) => void;
  saveProject: () => void;
  update: (change: Partial<Omit<Project, "id" | "sample">>) => void;
  restoreSample: () => void;
  missionFresh: boolean;
  rankingFresh: boolean;
  pending: "mission" | "ranking" | null;
  error: EngineError | null;
  clearError: () => void;
  calculate: () => Promise<boolean>;
  rank: () => Promise<boolean>;
  units: UnitSystem;
  setUnits: (units: UnitSystem) => void;
  model: string;
  setModel: (model: string) => void;
  focus: number | null;
  setFocus: (airfoil: number | null) => void;
  toggleCompare: (airfoil: number) => void;
  nameOf: (airfoil: number) => string;
  invalid: number;
  markInvalid: (id: string, on: boolean) => void;
}
const Context = createContext<App | null>(null);
export function useApp(): App {
  const app = useContext(Context);
  if (!app) throw new Error("useApp needs AppProvider");
  return app;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const engine = useMemo(() => new RecordedEngine(), []);
  const [loaded, setLoaded] = useState<{ catalog: Catalog; solver: SolverStatus } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Project>>({});
  const [results, setResults] = useState<Record<string, Results>>({});
  const [currentId, setCurrentId] = useState<string>("uav");
  const [route, setRoute] = useState<Route>("mission");
  const [pending, setPending] = useState<App["pending"]>(null);
  const [error, setError] = useState<EngineError | null>(null);
  const [units, setUnits] = useState<UnitSystem>("si");
  const [model, setModel] = useState("large");
  const [focus, setFocus] = useState<number | null>(null);
  const invalidIds = useRef(new Set<string>());
  const [invalid, setInvalid] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [catalog, solver, list] = await Promise.all([engine.catalog(), engine.solver(), initialProjects(engine)]),
        studies = await Promise.all(STUDY_IDS.map((id) => engine.study(id)));
      if (!live) return;
      setProjects(list);
      setResults(
        Object.fromEntries(
          list.map((p, i) => [
            p.id,
            {
              mission: { key: missionKey(p), value: studies[i]!.mission_result },
              ranking: { key: rankingKey(p), value: studies[i]!.ranking_result },
            },
          ]),
        ),
      );
      setLoaded({ catalog, solver });
    })();
    return () => void (live = false);
  }, [engine]);

  const saved = projects.find((p) => p.id === currentId),
    project = drafts[currentId] ?? saved,
    current = results[currentId] ?? { mission: null, ranking: null };

  const markInvalid = useCallback((id: string, on: boolean) => {
    if (on === invalidIds.current.has(id)) return;
    if (on) invalidIds.current.add(id);
    else invalidIds.current.delete(id);
    setInvalid(invalidIds.current.size);
  }, []);

  if (!loaded || !project || !saved) return <p className="loading">Loading recorded engine output</p>;

  const update: App["update"] = (change) =>
    setDrafts((all) => ({ ...all, [currentId]: { ...(all[currentId] ?? project), ...change } }));
  const run = async <T,>(kind: "mission" | "ranking", work: () => Promise<T>, keep: (value: T) => Results) => {
    setPending(kind);
    setError(null);
    try {
      const value = await work();
      setResults((all) => ({ ...all, [project.id]: { ...(all[project.id] ?? current), ...keep(value) } }));
      return true;
    } catch (cause) {
      if (!(cause instanceof EngineError)) throw cause;
      setError(cause);
      return false;
    } finally {
      setPending(null);
    }
  };
  const app: App = {
    engine,
    ready: true,
    route,
    go(next, options) {
      if (options?.airfoil !== undefined) setFocus(options.airfoil);
      setError(null);
      setRoute(next);
    },
    catalog: loaded.catalog,
    solver: loaded.solver,
    projects,
    project,
    results: current,
    dirty: canonical(project) !== canonical(saved),
    openProject(id) {
      setCurrentId(id);
      setFocus(null);
      setError(null);
    },
    addProject(next) {
      const id = `session-${projects.length}`;
      setProjects((all) => [...all, { ...next, id, sample: null }]);
      setResults((all) => ({ ...all, [id]: { mission: null, ranking: null } }));
      setCurrentId(id);
      setFocus(null);
      setError(null);
    },
    saveProject() {
      setProjects((all) => all.map((p) => (p.id === project.id ? project : p)));
      setDrafts(({ [project.id]: _, ...rest }) => rest);
    },
    update,
    restoreSample() {
      setError(null);
      setDrafts(({ [project.id]: _, ...rest }) => rest);
      void engine.study(project.sample ?? "uav").then((study) => {
        if (!project.sample) return;
        setProjects((all) =>
          all.map((p) =>
            p.id === project.id
              ? {
                  ...p,
                  mission: study.mission_input,
                  policy: study.policy_input,
                  candidateIds: study.candidate_airfoil_ids,
                }
              : p,
          ),
        );
      });
    },
    missionFresh: current.mission?.key === missionKey(project),
    rankingFresh: current.ranking?.key === rankingKey(project),
    pending,
    error,
    clearError: () => setError(null),
    calculate: () =>
      run("mission", () => engine.calculateMission(project.mission), (value) => ({
        ...current,
        mission: { key: missionKey(project), value },
      })),
    rank: () =>
      run(
        "ranking",
        async () => ({
          mission: await engine.calculateMission(project.mission),
          ranking: await engine.rank({
            mission: project.mission,
            policy: project.policy,
            airfoilIds: project.candidateIds,
          }),
        }),
        (value) => ({
          mission: { key: missionKey(project), value: value.mission },
          ranking: { key: rankingKey(project), value: value.ranking },
        }),
      ),
    units,
    setUnits,
    model,
    setModel,
    focus,
    setFocus,
    toggleCompare(id) {
      const slots = [...project.compare],
        at = slots.indexOf(id),
        free = slots.indexOf(null);
      if (at >= 0) slots[at] = null;
      else if (free >= 0) slots[free] = id;
      else return;
      update({ compare: slots });
    },
    nameOf: (id) => loaded.catalog.sections.find((s) => s.airfoil_id === id)?.aliases[0] ?? `Section ${id}`,
    invalid,
    markInvalid,
  };
  return <Context.Provider value={app}>{children}</Context.Provider>;
}
