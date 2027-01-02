/* Generated from /schemas by scripts/contracts.mjs. Do not edit. */

export namespace MissionInputSchema {
  export type Atmosphere =
    | {
        model: "standard_1976";
        geopotential_altitude_m: number;
      }
    | {
        model: "specified";
        density_kg_m3: number;
        dynamic_viscosity_pa_s: number;
        speed_of_sound_m_s: number;
        source: string;
      };
  export type AircraftLift =
    | null
    | {
        method: "mass_load_factor";
        mass_kg: number;
        reference_area_m2: number;
        load_factor: number;
      }
    | {
        method: "specified_force";
        lift_n: number;
        reference_area_m2: number;
      };
  export type SectionTarget =
    | null
    | {
        method: "specified_cl";
        cl: number;
      }
    | {
        method: "specified_line_load";
        lift_per_span_n_m: number;
      }
    | {
        method: "aircraft_cl_approximation";
      };

  /**
   * Structural input contract. Dimensional fields use SI units. Physical ranges, duplicate phase names, and cross-field constraints are checked by kutta_core.mission.
   */
  export interface MissionInput {
    mission_schema_version: 1;
    name: string;
    /**
     * @minItems 1
     */
    phases: Phase[];
  }
  export interface Phase {
    name: string;
    true_airspeed_m_s: number;
    section_chord_m: number;
    atmosphere: Atmosphere;
    aircraft_lift?: AircraftLift;
    section_target?: SectionTarget;
  }
}

export namespace RankingPolicySchema {
  /**
   * Local selection preferences and constraints; the mission supplies named phases.
   */
  export interface RankingPolicy {
    ranking_policy_schema_version: 1;
    alpha_min_deg: number;
    alpha_max_deg: number;
    alpha_step_deg: number;
    /**
     * @default 0.002
     */
    cl_tolerance?: number;
    /**
     * @default 9
     */
    n_crit?: number;
    /**
     * @default 1
     */
    xtr_upper?: number;
    /**
     * @default 1
     */
    xtr_lower?: number;
    /**
     * @default false
     */
    allow_low_confidence?: boolean;
    phase_weights: {
      [k: string]: number;
    };
    constraints?: {
      min_thickness_ratio?: number | null;
      max_thickness_ratio?: number | null;
      max_cd?: number | null;
      max_abs_cm?: number | null;
      max_abs_alpha_deg?: number | null;
      min_confidence?: number | null;
    };
    /**
     * @minItems 1
     * @maxItems 5
     */
    preferences: {
      metric: "cd" | "cl_over_cd" | "abs_cm" | "abs_alpha_deg" | "thickness_ratio";
      weight: number;
      good: number;
      bad: number;
    }[];
  }
}

export namespace RankingReportSchema {
  /**
   * Versioned local result, including explicit rejection or invalid-input outcomes. Embedded mission and solver objects retain their own contracts.
   */
  export type RankingReport =
    | {
        ranking_result_schema_version: 1;
        ranking_policy_schema_version: 1;
        classification: "mission_specific_predicted_section_ranking";
        status: "SUCCESS" | "NO_ELIGIBLE_CANDIDATES" | "INVALID_MISSION";
        mission: {
          mission_schema_version: unknown;
          result_schema_version: unknown;
          phases: unknown;
          status: unknown;
          [k: string]: unknown;
        };
        policy: {
          ranking_policy_schema_version: unknown;
          phase_weights: unknown;
          preferences: unknown;
          [k: string]: unknown;
        };
        normalized_phase_weights: {
          [k: string]: number;
        };
        normalized_metric_weights: {
          [k: string]: number;
        };
        solver: {
          name: string;
          model: string | null;
          adapter_version: string;
        };
        cached_dataset?: {
          dataset_id: string;
          node_sha256: string;
          source_solver: {
            [k: string]: unknown;
          };
          grid: {
            [k: string]: unknown;
          };
          validation_status: "NOT_ESTABLISHED";
          mode: "EXPERIMENTAL";
        };
        candidate_count: number;
        eligible_count: number;
        mission_issues: {
          phase: string;
          code: string;
          reason: string | null;
        }[];
        candidates: Candidate[];
        limitations: string[];
      }
    | {
        ranking_result_schema_version: 1;
        status: "INVALID_INPUT";
        failure_reason: string;
      };

  export interface Candidate {
    geometry: {
      geometry_id: unknown;
      name: unknown;
      sources: unknown;
      [k: string]: unknown;
    };
    thickness_ratio: number | null;
    status: "ELIGIBLE" | "REJECTED";
    rank: number | null;
    score: number | null;
    reasons: string[];
    phases: Phase[];
    target_coverage: number;
    constraint_coverage: number;
  }
  export interface Phase {
    name: string;
    target_cl: number;
    status: "TARGET_MET" | "MISSING_COVERAGE" | "REJECTED_CONSTRAINTS";
    prediction: {
      result_schema_version: unknown;
      data_classification: unknown;
      status: unknown;
      geometry: unknown;
      solver: unknown;
      conditions: unknown;
      outputs: unknown;
      [k: string]: unknown;
    } | null;
    cl_error: number | null;
    evidence: {
      [k: string]: unknown;
    };
    metrics: {
      [k: string]: number;
    } | null;
    constraints_failed: string[];
    preferences: Component[];
    score: number | null;
    weighted_contribution: number | null;
  }
  export interface Component {
    metric: string;
    value: number;
    good: number;
    bad: number;
    utility: number;
    weight: number;
    contribution: number;
  }
}

export namespace CatalogAuditSchema {
  export type Count = number;
  export type NullableText = string | null;
  export type Ids = number[];
  export type TextList = string[];
  export type NullableNumber = number | null;

  export interface CatalogAudit {
    audit_version: 1;
    schema_version: 4;
    sqlite_integrity: "PASSED";
    geometry_count: Count;
    local_geometry_ready_count: Count;
    review_required_count: Count;
    source_status_counts: Counts;
    provider_source_counts: Counts;
    historical_import_session_counts: Counts;
    historical_rejection_attempts: {
      reason: NullableText;
      attempts: Count;
    }[];
    ambiguous_aliases: {
      [k: string]: Ids;
    };
    candidate_airfoil_ids: Ids;
    records: Record[];
    physical_validity: "NOT_ESTABLISHED";
    redistribution_permission: "NOT_DETERMINED";
  }
  export interface Counts {
    [k: string]: Count;
  }
  export interface Record {
    airfoil_id: number;
    geometry_id: string;
    aliases: TextList;
    ambiguous_aliases: TextList;
    contour_status: string;
    contour_sha256: string | null;
    geometry_metrics: {
      max_thickness: NullableNumber;
      max_thickness_x: NullableNumber;
      max_camber: NullableNumber;
      max_camber_x: NullableNumber;
    };
    source_records: Source[];
    local_geometry_ready: boolean;
    reasons: TextList;
  }
  export interface Source {
    source_id: number;
    provider_id: string;
    filename: NullableText;
    dataset_version: NullableText;
    file_sha256: NullableText;
    license: NullableText;
    attribution: NullableText;
    reference: NullableText;
    status: "VERIFIED" | "UNVERIFIABLE" | "MISMATCH";
    reason: NullableText;
    matches_ordered_contour: boolean;
  }
}

export namespace PolarDatasetManifestSchema {
  export interface PolarDatasetManifest {
    dataset_schema_version: 1;
    dataset_id: string;
    data_classification: "predicted";
    validation_status: "NOT_ESTABLISHED";
    solver: {
      name: string;
      version: string;
      model: string | null;
      adapter_version: string;
      dependencies: {
        [k: string]: string;
      };
    };
    solver_capabilities: {
      [k: string]: unknown;
    };
    grid: {
      /**
       * @minItems 1
       */
      alpha_deg: number[];
      /**
       * @minItems 1
       */
      reynolds: number[];
      /**
       * @minItems 1
       */
      mach: number[];
      n_crit: number;
      xtr_upper: number;
      xtr_lower: number;
    };
    /**
     * @minItems 1
     */
    geometries: {
      geometry_id: string;
      name: string;
      aliases: string[];
      airfoil_id: number | null;
      contour_status: "validated";
      sources: {
        [k: string]: unknown;
      }[];
      contour_sha256: string;
      coverage: {
        requested: number;
        success: number;
        coverage: number;
        status_counts: {
          SUCCESS?: number;
          LOW_CONFIDENCE?: number;
          INVALID_INPUT?: number;
          UNSUPPORTED_CONDITION?: number;
          INVALID_GEOMETRY?: number;
          SOLVER_UNAVAILABLE?: number;
          PREPROCESSING_ERROR?: number;
          SOLVER_ERROR?: number;
        };
      };
    }[];
    coverage: {
      requested: number;
      success: number;
      coverage: number;
      status_counts: {
        SUCCESS?: number;
        LOW_CONFIDENCE?: number;
        INVALID_INPUT?: number;
        UNSUPPORTED_CONDITION?: number;
        INVALID_GEOMETRY?: number;
        SOLVER_UNAVAILABLE?: number;
        PREPROCESSING_ERROR?: number;
        SOLVER_ERROR?: number;
      };
    };
    node_sha256: string;
    interpolation: {
      alpha_deg: "linear";
      reynolds: "log-linear";
      mach: "linear";
      fixed_conditions: "exact-only";
      usable_status: "SUCCESS";
    };
    limitations: string[];
    /**
     * @minItems 1
     */
    coverage_by_condition: {
      mach: number;
      reynolds: number;
      requested: number;
      success: number;
      coverage: number;
      status_counts: {
        SUCCESS?: number;
        LOW_CONFIDENCE?: number;
        INVALID_INPUT?: number;
        UNSUPPORTED_CONDITION?: number;
        INVALID_GEOMETRY?: number;
        SOLVER_UNAVAILABLE?: number;
        PREPROCESSING_ERROR?: number;
        SOLVER_ERROR?: number;
      };
    }[];
  }
}

export namespace PolarQueryResultSchema {
  export interface PolarQueryResult {
    polar_query_schema_version: 1;
    dataset_id: string;
    data_classification: "predicted";
    validation_status: "NOT_ESTABLISHED";
    geometry: {
      geometry_id: string;
      name: string;
      aliases: string[];
      airfoil_id: number | null;
      contour_status: "validated";
      sources: {
        [k: string]: unknown;
      }[];
      contour_sha256: string;
      coverage: {
        requested: number;
        success: number;
        coverage: number;
        status_counts: {
          SUCCESS?: number;
          LOW_CONFIDENCE?: number;
          INVALID_INPUT?: number;
          UNSUPPORTED_CONDITION?: number;
          INVALID_GEOMETRY?: number;
          SOLVER_UNAVAILABLE?: number;
          PREPROCESSING_ERROR?: number;
          SOLVER_ERROR?: number;
        };
      };
    } | null;
    solver: {
      name: string;
      version: string;
      model: string | null;
      adapter_version: string;
      dependencies: {
        [k: string]: string;
      };
    };
    conditions: {
      alpha_deg: number | string | null;
      reynolds: number | string | null;
      mach: number | string | null;
      n_crit: number | string | null;
      xtr_upper: number | string | null;
      xtr_lower: number | string | null;
    };
    status:
      | "EXACT"
      | "INTERPOLATED"
      | "INVALID_INPUT"
      | "GEOMETRY_NOT_FOUND"
      | "CONDITION_MISMATCH"
      | "OUTSIDE_ENVELOPE"
      | "UNUSABLE_NODE";
    reason: string | null;
    outputs: {
      cl: number;
      cd: number;
      cm: number;
      confidence: number | null;
      transition_upper: number | null;
      transition_lower: number | null;
      cl_over_cd: number;
    } | null;
    minimum_corner_confidence: number | null;
    /**
     * @maxItems 8
     */
    corners: {
      conditions: {
        alpha_deg: number;
        reynolds: number;
        mach: number;
        n_crit: number;
        xtr_upper: number;
        xtr_lower: number;
      };
      weight: number;
      status:
        | "SUCCESS"
        | "LOW_CONFIDENCE"
        | "INVALID_INPUT"
        | "UNSUPPORTED_CONDITION"
        | "INVALID_GEOMETRY"
        | "SOLVER_UNAVAILABLE"
        | "PREPROCESSING_ERROR"
        | "SOLVER_ERROR";
      outputs: {
        cl: number;
        cd: number;
        cm: number;
        confidence: number | null;
        transition_upper: number | null;
        transition_lower: number | null;
      } | null;
      failure_reason: string | null;
      warnings: {
        code: string;
        message: string;
      }[];
      preprocessing: {
        [k: string]: unknown;
      } | null;
    }[];
    limitations: string[];
    mach_treatment: string;
    solver_limitations: string[];
  }
}

export namespace PolarShardPlanSchema {
  export interface PolarShardPlan {
    plan_version: 1;
    audit_version: 1;
    mode: "EXPERIMENTAL";
    data_classification: "predicted";
    physical_validity: "NOT_ESTABLISHED";
    redistribution_permission: "NOT_DETERMINED";
    solver: {
      name: string;
      version: string;
      model: string | null;
      adapter_version: string;
      dependencies: {
        [k: string]: string;
      };
    };
    solver_capabilities: {
      [k: string]: unknown;
    };
    grid: {
      /**
       * @minItems 1
       */
      alpha_deg: number[];
      /**
       * @minItems 1
       */
      reynolds: number[];
      /**
       * @minItems 1
       */
      mach: number[];
      n_crit: number;
      xtr_upper: number;
      xtr_lower: number;
    };
    shard_node_limit: number;
    total_node_budget: number;
    /**
     * @minItems 1
     * @maxItems 10000
     */
    geometries: {
      geometry_id: string;
      name: string;
      aliases: string[];
      airfoil_id: number;
      contour_status: "validated";
      sources: {
        [k: string]: unknown;
      }[];
      contour_sha256: string;
    }[];
    plan_id: string;
  }
}
