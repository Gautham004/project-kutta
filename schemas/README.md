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
