/* The boundary between the interface and the Python engine.
 *
 * The interface asks for results through EngineClient and never calculates them. Phase 8A has one
 * implementation, RecordedEngine, which replays saved engine output. Phase 8B can add a second one that
 * calls the local engine through pywebview, without changing the workspaces. */
import type {
  CatalogAudit,
  CatalogStats,
  FlowConditions,
  ImportReport,
  MissionInput,
  MissionResult,
  PolarManifest,
  PolarQueryResult,
  PolarSweep,
  RankingPolicy,
  RankingResult,
  SectionGeometry,
  ShardPlan,
  ShardReport,
  SolverStatus,
  SourceEntry,
} from "../contracts/engine";

export type EngineErrorCode =
  | "NOT_RECORDED" // prototype only: no saved output for this request
  | "INVALID_INPUT"
  | "SOLVER_UNAVAILABLE"
  | "ENGINE_UNAVAILABLE"
  | "CANCELLED";

export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface Catalog {
  audit: CatalogAudit;
  sections: SectionGeometry[];
  stats: CatalogStats;
  sources: SourceEntry[];
  importPreview: ImportReport;
  importReport: ImportReport;
}
export interface RankingRequest {
  mission: MissionInput;
  policy: RankingPolicy;
  airfoilIds: number[];
}
export interface PolarRequest extends FlowConditions {
  airfoilId: number;
  model: string;
}
export interface Datasets {
  plan: ShardPlan;
  planBytes: number;
  single: { manifest: PolarManifest; sqliteBytes: number; compressedBytes: number };
  lookups: { label: string; result: PolarQueryResult }[];
}
export interface JobHandle {
  cancel(): void;
  done: Promise<ShardReport>;
}

export interface EngineClient {
  readonly kind: "recorded" | "local";
  solver(): Promise<SolverStatus>;
  catalog(): Promise<Catalog>;
  calculateMission(mission: MissionInput): Promise<MissionResult>;
  rank(request: RankingRequest): Promise<RankingResult>;
  polar(request: PolarRequest): Promise<PolarSweep>;
  datasets(): Promise<Datasets>;
  inspectShards(): Promise<ShardReport>;
  /* Builds missing shards one at a time and reports after each. Cancelling stops between shards. */
  buildShards(onProgress: (report: ShardReport) => void): JobHandle;
}
