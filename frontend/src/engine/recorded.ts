/* Replays engine output recorded by scripts/record_fixtures.py. A request that was not recorded fails
 * with NOT_RECORDED. This class must never fill a gap with an estimate. */
import type {
  MissionInput,
  MissionResult,
  PolarPoint,
  PolarSweep,
  RankingPolicy,
  RankingResult,
  ShardReport,
  SolverIdentity,
  SolverStatus,
} from "../contracts/engine";
import {
  EngineError,
  type Catalog,
  type Datasets,
  type EngineClient,
  type JobHandle,
  type PolarRequest,
  type RankingRequest,
} from "./client";

export interface Study {
  mission_input: MissionInput;
  policy_input: RankingPolicy;
  candidate_airfoil_ids: number[];
  mission_result: MissionResult;
  ranking_result: RankingResult;
}
type Column = unknown[] | { all: unknown };
type CompactSweep = Omit<PolarSweep, "points" | "solver" | "limitations" | "warning_messages"> & {
  columns: Record<string, Column>;
};
interface PolarFile {
  solver: SolverIdentity;
  limitations: string[];
  warning_messages: Record<string, string>;
  phases: Record<string, CompactSweep[]>;
}
type Run = PolarSweep & { label: string };

const load = async <T>(file: Promise<{ default: unknown }>): Promise<T> => (await file).default as T;
export const STUDY_IDS = ["uav", "ga", "strict", "problem"] as const;
export type StudyId = (typeof STUDY_IDS)[number];
const studyFiles: Record<StudyId, () => Promise<{ default: unknown }>> = {
  uav: () => import("../fixtures/study-uav.json"),
  ga: () => import("../fixtures/study-ga.json"),
  strict: () => import("../fixtures/study-strict.json"),
  problem: () => import("../fixtures/study-problem.json"),
};

/* Property order does not matter when two requests are compared. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

function expand(sweep: CompactSweep, file: PolarFile): PolarSweep {
  const { columns, ...rest } = sweep;
  const names = Object.keys(columns);
  const points = Array.from({ length: sweep.requested_points }, (_, i) =>
    Object.fromEntries(
      names.map((name) => {
        const column = columns[name]!;
        return [name, Array.isArray(column) ? column[i] : column.all];
      }),
    ),
  ) as unknown as PolarPoint[];
  return {
    ...rest,
    solver: file.solver,
    limitations: file.limitations,
    warning_messages: file.warning_messages,
    points,
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class RecordedEngine implements EngineClient {
  readonly kind = "recorded";
  private cache = new Map<string, Promise<unknown>>();
  private built = 4; // the sample build was paused after four shards
  /* `pause` only makes waiting visible. It does not represent how long the engine needs. */
  constructor(private pause = 450) {}

  private once<T>(key: string, get: () => Promise<T>): Promise<T> {
    if (!this.cache.has(key)) this.cache.set(key, get());
    return this.cache.get(key) as Promise<T>;
  }
  study(id: StudyId): Promise<Study> {
    return this.once(`study-${id}`, () => load<Study>(studyFiles[id]()));
  }
  private shardFile() {
    return this.once("shards", () =>
      load<{
        plan: Datasets["plan"];
        plan_bytes: number;
        progress: ShardReport[];
        damaged: ShardReport;
        lookups: Datasets["lookups"];
        single: { manifest: Datasets["single"]["manifest"]; sqlite_bytes: number; compressed_bytes: number };
      }>(import("../fixtures/shards.json")),
    );
  }
  async runs(): Promise<Run[]> {
    return (await this.workbench()).runs;
  }
  private workbench() {
    return this.once("workbench", () =>
      load<{ runs: Run[]; solver_status: { solvers: SolverStatus[] } }>(import("../fixtures/workbench.json")),
    );
  }

  async solver() {
    return (await this.workbench()).solver_status.solvers[0]!;
  }
  catalog() {
    return this.once("catalog", async (): Promise<Catalog> => {
      const file = await load<
        Omit<Catalog, "importPreview" | "importReport"> & {
          import_dry_run: Catalog["importPreview"];
          import_report: Catalog["importReport"];
        }
      >(import("../fixtures/catalog.json"));
      return { ...file, importPreview: file.import_dry_run, importReport: file.import_report };
    });
  }
  async calculateMission(mission: MissionInput) {
    await wait(this.pause);
    for (const id of STUDY_IDS) {
      const study = await this.study(id);
      if (canonical(study.mission_input) === canonical(mission)) return study.mission_result;
    }
    throw new EngineError("NOT_RECORDED", "No engine output was recorded for these flight phases.");
  }
  async rank({ mission, policy, airfoilIds }: RankingRequest) {
    await wait(this.pause);
    const ids = [...airfoilIds].sort((a, b) => a - b);
    for (const id of STUDY_IDS) {
      const study = await this.study(id);
      if (
        canonical([study.mission_input, study.policy_input, study.candidate_airfoil_ids]) ===
        canonical([mission, policy, ids])
      )
        return study.ranking_result;
    }
    throw new EngineError(
      "NOT_RECORDED",
      "No engine output was recorded for this combination of mission, scoring and candidates.",
    );
  }
  async polar(request: PolarRequest) {
    const same = (sweep: { airfoil_id: number; conditions: PolarSweep["conditions"] }) =>
      sweep.airfoil_id === request.airfoilId &&
      (["reynolds", "mach", "n_crit", "xtr_upper", "xtr_lower"] as const).every(
        (key) => Math.abs(sweep.conditions[key] - request[key]) <= 1e-9 * Math.max(1, Math.abs(request[key])),
      );
    const run = (await this.runs()).find((r) => r.solver.model === request.model && same(r));
    if (run) return run;
    if (request.model === "large")
      for (const get of [
        () => import("../fixtures/polars-uav.json"),
        () => import("../fixtures/polars-ga.json"),
      ]) {
        const file = await this.once(String(get), () => load<PolarFile>(get()));
        for (const sweeps of Object.values(file.phases)) {
          const found = sweeps.find(same);
          if (found) return expand(found, file);
        }
      }
    throw new EngineError("NOT_RECORDED", "No polar was recorded for this section at these conditions.");
  }
  async datasets(): Promise<Datasets> {
    const file = await this.shardFile();
    return {
      plan: file.plan,
      planBytes: file.plan_bytes,
      lookups: file.lookups,
      single: {
        manifest: file.single.manifest,
        sqliteBytes: file.single.sqlite_bytes,
        compressedBytes: file.single.compressed_bytes,
      },
    };
  }
  async inspectShards() {
    return (await this.shardFile()).progress[this.built]!;
  }
  /* The recorded report of a plan with one damaged shard, to design that state. */
  async damagedShards() {
    return (await this.shardFile()).damaged;
  }
  buildShards(onProgress: (report: ShardReport) => void): JobHandle {
    let cancelled = false;
    const done = (async () => {
      const { progress } = await this.shardFile();
      while (!cancelled && this.built < progress.length - 1) {
        await wait(this.pause * 3);
        // A running shard is always finished, as in the engine. Cancelling stops before the next one.
        this.built += 1;
        onProgress(progress[this.built]!);
      }
      return progress[this.built]!;
    })();
    return { cancel: () => void (cancelled = true), done };
  }
}
