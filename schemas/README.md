# Shared schemas

`mission-v1.schema.json` is the Phase 4 structural JSON input contract for the
local mission calculator. It uses JSON Schema Draft 2020-12. The Python parser
rejects missing/unknown fields and malformed JSON; the calculator validates
physical ranges and cross-field requirements. Names are normalized for
duplicate detection. See [Mission calculator](../docs/MISSION_CALCULATOR.md)
and the shared [example](../verification/fixtures/mission-example-v1.json).

The calculation output has `result_schema_version: 1` and documented status
and units. A portable project schema, persistent project storage, and UI bridge
are still future work.

`ranking-policy-v1.schema.json` defines explicit Phase 5 local selection policy.
`ranking-result-v1.schema.json` defines the ranking report and rejects/invalid
input outcomes; embedded solver and mission records keep their own contracts.
Cross-field bounds, weight/mission matching and unique preferences are checked
by the Python engine. See [ranking engine](../docs/RANKING_ENGINE.md) and the
[example policy](../verification/fixtures/ranking-policy-example-v1.json).

`polar-dataset-manifest-v1.schema.json` and `polar-query-result-v1.schema.json` define the local-only Phase 7A dataset metadata and query result. SQLite user_version 1 stores the indexed nodes; runtime validation enforces cardinality, fixed settings, sorted axes, coefficient/status coherence, solver bounds, checksums and recomputed coverage. See [polar datasets](../docs/POLAR_DATASETS.md).

Phase 7B adds optional `cached_dataset` metadata to ranking result v1 exclusively for explicit experimental cache-only requests. The existing live result remains unchanged. Cached point records retain dataset and source solver identity and node evidence; no physical validity is claimed. See [Phase 7B verification](../docs/PHASE_7B_VERIFICATION.md).

`catalog-audit-v1.schema.json` records local geometry/provenance readiness (Phase 7C). `polar-shard-plan-v1.schema.json` pins the experimental Phase 7D grid, solver, audited local geometry IDs/ordered hashes, and resource limits. Runtime enforces sorted unique identities, plan digest and cross-field node budgets. See [Phase 7D](../docs/PHASE_7D_SHARDS.md).
