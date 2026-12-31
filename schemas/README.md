# Shared schemas

`mission-v1.schema.json` is the Phase 4 structural JSON input contract for the
local mission calculator. It uses JSON Schema Draft 2020-12. The Python parser
rejects missing/unknown fields and malformed JSON; the calculator validates
physical ranges and cross-field requirements. Names are normalized for
duplicate detection. See [Mission calculator](../docs/MISSION_CALCULATOR.md)
and the shared [example](../verification/fixtures/mission-example-v1.json).

The calculation output has `result_schema_version: 1` and documented status
and units. A portable project schema, persistent project storage, UI bridge,
and ranking schema are still future work.
