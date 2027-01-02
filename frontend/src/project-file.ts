/* A draft of the project file, used only by this prototype. It wraps the two existing input contracts
 * unchanged and refers to sections by geometry ID, which is the same on every computer. The real format
 * needs its own schema in /schemas; see docs/PHASE_8A_DESKTOP_UI.md. */
import type { CatalogRecord, MissionInput, RankingPolicy } from "./contracts/engine";
import { missionProblems, policyProblems } from "./engine/validate";
import { COMPARE_SLOTS, type Project } from "./state";

export interface ProjectFile {
  kutta_project_draft: 0;
  name: string;
  mission: MissionInput;
  ranking_policy: RankingPolicy;
  candidate_geometry_ids: string[];
  comparison_geometry_ids: (string | null)[];
}

export function toFile(project: Project, records: CatalogRecord[]): ProjectFile {
  const geometry = (id: number) => records.find((r) => r.airfoil_id === id)?.geometry_id;
  return {
    kutta_project_draft: 0,
    name: project.name,
    mission: project.mission,
    ranking_policy: project.policy,
    candidate_geometry_ids: project.candidateIds.flatMap((id) => geometry(id) ?? []).sort(),
    comparison_geometry_ids: project.compare.map((id) => (id === null ? null : (geometry(id) ?? null))),
  };
}

export type Opened =
  | { project: Omit<Project, "id" | "sample">; missing: number }
  | { problems: string[] };

export function fromFile(value: unknown, records: CatalogRecord[]): Opened {
  const file = value as Partial<ProjectFile> | null,
    strings = (list: unknown): list is (string | null)[] =>
      Array.isArray(list) && list.every((v) => v === null || typeof v === "string");
  if (!file || typeof file !== "object" || file.kutta_project_draft !== 0)
    return { problems: ["This is not a Kutta project draft."] };
  const problems = [
    ...(typeof file.name === "string" && file.name.trim() ? [] : ["name: a project needs a name"]),
    ...missionProblems(file.mission).map((p) => `mission, ${p}`.replace(", file:", ":")),
    ...policyProblems(file.ranking_policy).map((p) => `ranking_policy, ${p}`.replace(", file:", ":")),
    ...(strings(file.candidate_geometry_ids) ? [] : ["candidate_geometry_ids: must be a list of geometry IDs"]),
    ...(strings(file.comparison_geometry_ids) ? [] : ["comparison_geometry_ids: must be a list of geometry IDs"]),
  ];
  if (problems.length) return { problems };
  const ready = new Map(records.filter((r) => r.local_geometry_ready).map((r) => [r.geometry_id, r.airfoil_id])),
    wanted = file.candidate_geometry_ids!.filter((id) => id !== null),
    found = wanted.flatMap((id) => ready.get(id) ?? []);
  return {
    missing: wanted.length - found.length,
    project: {
      name: file.name!.trim(),
      about: "Opened from a file",
      mission: file.mission!,
      policy: file.ranking_policy!,
      candidateIds: [...new Set(found)].sort((a, b) => a - b),
      compare: Array.from({ length: COMPARE_SLOTS }, (_, i) => ready.get(file.comparison_geometry_ids![i] ?? "") ?? null),
    },
  };
}
