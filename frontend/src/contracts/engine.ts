/* Contracts shared with the Python engine.
 *
 * Types named in /schemas come from generated.ts. The others describe output that the engine documents
 * and versions but that has no JSON Schema yet. docs/PHASE_8A_DESKTOP_UI.md lists them as open work. */
import type {
  CatalogAuditSchema,
  MissionInputSchema,
  PolarDatasetManifestSchema,
  PolarQueryResultSchema,
  PolarShardPlanSchema,
  RankingPolicySchema,
  RankingReportSchema,
} from "./generated";

export type MissionInput = MissionInputSchema.MissionInput;
export type MissionPhase = MissionInputSchema.Phase;
export type RankingPolicy = RankingPolicySchema.RankingPolicy;
export type Preference = RankingPolicy["preferences"][number];
export type Metric = Preference["metric"];
export type Constraints = NonNullable<RankingPolicy["constraints"]>;
export type RankingReport = RankingReportSchema.RankingReport;
export type RankingResult = Extract<RankingReport, { candidates: unknown }>;
export type Candidate = Omit<RankingReportSchema.Candidate, "geometry" | "phases"> & {
  geometry: { geometry_id: string; name: string; airfoil_id: number | null };
  phases: CandidatePhase[];
};
export type CandidatePhase = Omit<RankingReportSchema.Phase, "prediction" | "evidence"> & {
  prediction: SectionPrediction | null;
  evidence: {
    requested_grid_points?: number;
    status_counts?: Record<string, number>;
    refinement_calls?: number;
    reason?: string | null;
    stopped_at?: { alpha_deg: number; cl: number | null; confidence: number | null } | null;
    [key: string]: unknown;
  };
};
export type CatalogAudit = CatalogAuditSchema.CatalogAudit;
export type CatalogRecord = CatalogAuditSchema.Record;
export type PolarManifest = PolarDatasetManifestSchema.PolarDatasetManifest;
export type PolarQueryResult = PolarQueryResultSchema.PolarQueryResult;
export type ShardPlan = PolarShardPlanSchema.PolarShardPlan;

export interface EngineWarning {
  code: string;
  message: string;
}
export type PredictionStatus =
  | "SUCCESS"
  | "LOW_CONFIDENCE"
  | "INVALID_INPUT"
  | "UNSUPPORTED_CONDITION"
  | "INVALID_GEOMETRY"
  | "SOLVER_UNAVAILABLE"
  | "PREPROCESSING_ERROR"
  | "SOLVER_ERROR";

/* docs/MISSION_CALCULATOR.md, result_schema_version 1 */
export interface MissionResult {
  result_schema_version: 1;
  mission_schema_version: 1;
  classification: "analytical_mission_conditions";
  name: string;
  status: "SUCCESS" | "PARTIAL" | "NO_VALID_PHASES";
  phases: MissionPhaseResult[];
  limitations: string[];
}
export interface MissionPhaseResult {
  name: string;
  status: "SUCCESS" | "INVALID_INPUT" | "UNSUPPORTED_CONDITION";
  failure_reason: string | null;
  atmosphere: {
    model: string;
    source: string;
    density_kg_m3: number;
    dynamic_viscosity_pa_s: number;
    speed_of_sound_m_s: number;
    temperature_k?: number;
    pressure_pa?: number;
  } | null;
  flight: {
    true_airspeed_m_s: number;
    section_chord_m: number;
    dynamic_pressure_pa: number;
    reynolds: number;
    mach: number;
  } | null;
  aircraft_lift: { lift_n: number; reference_area_m2: number; aircraft_cl: number } | null;
  section_target: {
    method: string;
    section_cl: number;
    lift_per_span_n_m: number;
    is_approximation: boolean;
  } | null;
  solver_screen: { solver: string; within_reynolds_mach_limits: boolean; reasons: string[] } | null;
  warnings: EngineWarning[];
}

/* docs/NEURALFOIL_INTEGRATION.md, result_schema_version 1 */
export interface SolverIdentity {
  name: string;
  version: string | null;
  model: string | null;
  adapter_version: string;
  dependencies: Record<string, string>;
}
export interface FlowConditions {
  reynolds: number;
  mach: number;
  n_crit: number;
  xtr_upper: number;
  xtr_lower: number;
}
export interface SectionOutputs {
  cl: number | null;
  cd: number | null;
  cm: number | null;
  cl_over_cd: number | null;
  confidence: number | null;
  transition_upper: number | null;
  transition_lower: number | null;
}
export interface SectionPrediction {
  status: PredictionStatus;
  failure_reason: string | null;
  warnings: EngineWarning[];
  solver: SolverIdentity;
  conditions: FlowConditions & { alpha_deg: number };
  outputs: SectionOutputs;
}
export interface SolverStatus {
  name: string;
  available: boolean;
  version: string | null;
  dependencies: Record<string, string>;
  message: string | null;
  adapter_version: string;
  models: string[];
  default_model: string;
  capabilities: {
    limits: Record<string, { minimum: number; maximum: number; basis: string }>;
    mach_treatment: string;
    provides_confidence: boolean;
    low_confidence_threshold: number;
    limitations: string[];
  };
}

/* One angle-of-attack sweep. The recorder stores per-point metadata once; see record_fixtures.py. */
export interface PolarPoint extends SectionOutputs {
  alpha_deg: number;
  status: PredictionStatus;
  warnings: string[];
  failure_reason?: string | null;
}
export interface PolarSweep {
  airfoil_id: number;
  geometry_id: string;
  solver: SolverIdentity;
  conditions: FlowConditions;
  requested_points: number;
  usable_points: number;
  status_counts: Partial<Record<PredictionStatus, number>>;
  warning_messages: Record<string, string>;
  limitations: string[];
  points: PolarPoint[];
}

/* `kutta airfoil inspect`, `stats`, `sources` and import reports (docs/airfoil-database.md) */
export interface SectionGeometry {
  airfoil_id: number;
  geometry_id: string;
  aliases: string[];
  coordinate_format: string;
  points_per_side: number[];
  outline: { upper: [number, number][]; lower: [number, number][] };
}
export interface CatalogStats {
  geometries: number;
  source_records: number;
  aliases: number;
  import_sessions: number;
  schema_version: string;
  database_bytes: number;
}
export interface SourceEntry {
  source_id: string;
  organization: string;
  url: string | null;
  licensing: string;
  redistribution: string;
  restrictions: string;
  automated_acquisition: string;
  approximate_size: string;
}
export interface ImportReport {
  accepted: number;
  rejected: number;
  duplicates: number;
  files_processed: number;
  new_sources: number;
  provider_id: string;
  status: string;
  items: {
    item_index: number;
    original_filename: string;
    name?: string;
    status: "accepted" | "rejected";
    duplicate: boolean;
    reason: string | null;
    airfoil_id: number | null;
  }[];
}

/* `kutta dataset inspect-shards`, report_version 1 (docs/PHASE_7D_SHARDS.md) */
export interface ShardRow {
  index: number;
  filename: string;
  geometry_ids: string[];
  requested_nodes: number;
  status: "MISSING" | "VERIFIED" | "INVALID";
  reason?: string;
  dataset_id?: string;
  node_sha256?: string;
  sqlite_bytes?: number;
  coverage?: { requested: number; success: number; coverage: number; status_counts: Record<string, number> };
}
export interface ShardReport {
  report_version: 1;
  plan_id: string;
  mode: "EXPERIMENTAL";
  physical_validity: "NOT_ESTABLISHED";
  geometry_count: number;
  requested_nodes: number;
  stored_nodes: number;
  successful_nodes: number;
  stored_node_coverage: number | null;
  stored_status_counts: Record<string, number>;
  complete: boolean;
  verified_shards: number;
  missing_shards: number;
  invalid_shards: number;
  sqlite_bytes: number;
  shards: ShardRow[];
}
