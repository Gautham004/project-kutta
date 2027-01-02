// Generates TypeScript types from the shared JSON Schemas in /schemas, which stay the single source.
//   node scripts/contracts.mjs          write src/contracts/generated.ts
//   node scripts/contracts.mjs --check  fail if that file is out of date
import { readFileSync, writeFileSync } from "node:fs";
import { compile } from "json-schema-to-typescript";

const schemas = {
  MissionInput: "mission-v1",
  RankingPolicy: "ranking-policy-v1",
  RankingReport: "ranking-result-v1",
  CatalogAudit: "catalog-audit-v1",
  PolarDatasetManifest: "polar-dataset-manifest-v1",
  PolarQueryResult: "polar-query-result-v1",
  PolarShardPlan: "polar-shard-plan-v1",
};
const target = new URL("../src/contracts/generated.ts", import.meta.url);
const parts = ["/* Generated from /schemas by scripts/contracts.mjs. Do not edit. */\n"];
for (const [name, file] of Object.entries(schemas)) {
  const schema = JSON.parse(readFileSync(new URL(`../../schemas/${file}.schema.json`, import.meta.url)));
  delete schema.title;
  const code = await compile(schema, name, { bannerComment: "", ignoreMinAndMaxItems: true });
  // Each schema names its own helpers, so they are kept apart in a namespace.
  parts.push(`export namespace ${name}Schema {\n${code.trim().replace(/^(?=.)/gm, "  ")}\n}\n`);
}
const text = parts.join("\n");
if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(target, "utf8");
  } catch {}
  if (current !== text) {
    console.error("src/contracts/generated.ts is out of date; run npm run contracts");
    process.exit(1);
  }
  console.log("Contract types match /schemas");
} else {
  writeFileSync(target, text);
  console.log(`Wrote types for ${Object.keys(schemas).length} schemas`);
}
