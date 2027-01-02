import { readdirSync, readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";
import type { Candidate } from "../src/contracts/engine";
import { EngineError } from "../src/engine/client";
import { RecordedEngine, STUDY_IDS } from "../src/engine/recorded";
import { fromFile, toFile } from "../src/project-file";
import { initialProjects } from "../src/samples";
import { toShown, toSI, type Quantity } from "../src/units";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const check = (schema: string, value: unknown) => {
  const ajv = new Ajv2020({ strict: false, logger: false });
  const ok = ajv.compile(read(`../../schemas/${schema}.schema.json`))(value);
  return ok;
};
const engine = new RecordedEngine(0);
const code = (p: Promise<unknown>) =>
  p.then(
    () => "answered",
    (e: unknown) => (e instanceof EngineError ? e.code : String(e)),
  );

describe("recorded data matches the shared schemas", () => {
  it.each(STUDY_IDS)("study %s", async (id) => {
    const study = await engine.study(id);
    expect(check("mission-v1", study.mission_input)).toBe(true);
    expect(check("ranking-policy-v1", study.policy_input)).toBe(true);
    expect(check("ranking-result-v1", study.ranking_result)).toBe(true);
  });
  it("catalog, dataset, plan and lookups", async () => {
    const { audit } = await engine.catalog(),
      { plan, single, lookups } = await engine.datasets();
    expect(check("catalog-audit-v1", audit)).toBe(true);
    expect(check("polar-dataset-manifest-v1", single.manifest)).toBe(true);
    expect(check("polar-shard-plan-v1", plan)).toBe(true);
    for (const { result } of lookups) expect(check("polar-query-result-v1", result)).toBe(true);
  });
  it("uses the repository's own example mission and policy unchanged", async () => {
    const study = await engine.study("uav");
    expect(study.mission_input).toEqual(read("../../verification/fixtures/mission-example-v1.json"));
    expect(study.policy_input).toEqual(read("../../verification/fixtures/ranking-policy-example-v1.json"));
  });
  it("says that physical validity is not established", async () => {
    expect((await engine.catalog()).audit.physical_validity).toBe("NOT_ESTABLISHED");
    const { plan, single } = await engine.datasets();
    for (const source of [plan, single.manifest])
      expect(JSON.stringify(source)).toContain("NOT_ESTABLISHED");
  });
});

describe("the recorded engine never fills a gap", () => {
  it("replays a recorded mission and ranking", async () => {
    const study = await engine.study("uav");
    expect(await engine.calculateMission(study.mission_input)).toBe(study.mission_result);
    const request = { mission: study.mission_input, policy: study.policy_input, airfoilIds: study.candidate_airfoil_ids };
    expect(await engine.rank({ ...request, airfoilIds: [...request.airfoilIds].reverse() })).toBe(study.ranking_result);
  });
  it("refuses any changed input", async () => {
    const study = await engine.study("uav"),
      mission = structuredClone(study.mission_input);
    mission.phases[0]!.true_airspeed_m_s = (mission.phases[0]!.true_airspeed_m_s as number) + 0.1;
    expect(await code(engine.calculateMission(mission))).toBe("NOT_RECORDED");
    const request = { mission: study.mission_input, policy: study.policy_input, airfoilIds: study.candidate_airfoil_ids };
    expect(await code(engine.rank({ ...request, airfoilIds: request.airfoilIds.slice(1) }))).toBe("NOT_RECORDED");
  });
  it("refuses a polar between two recorded Reynolds numbers", async () => {
    const [run] = await engine.runs(),
      request = { airfoilId: run!.airfoil_id, model: "large", ...run!.conditions };
    expect(await code(engine.polar(request))).toBe("answered");
    expect(await code(engine.polar({ ...request, reynolds: request.reynolds * 1.001 }))).toBe("NOT_RECORDED");
    expect(await code(engine.polar({ ...request, model: "medium" }))).toBe("NOT_RECORDED");
  });
  it("has a polar for every candidate in every comparable phase", async () => {
    const study = await engine.study("uav");
    for (const phase of study.mission_result.phases)
      for (const airfoilId of study.candidate_airfoil_ids) {
        const sweep = await engine.polar({
          airfoilId,
          reynolds: phase.flight!.reynolds,
          mach: phase.flight!.mach,
          n_crit: 9,
          xtr_upper: 1,
          xtr_lower: 1,
          model: "large",
        });
        expect(sweep.points).toHaveLength(sweep.requested_points);
      }
  });
  it("keeps refused and low-confidence points apart from usable ones", async () => {
    const refused = (await engine.runs()).find((r) => r.conditions.reynolds < 1e5)!;
    expect(refused.usable_points).toBe(0);
    expect(refused.points.every((p) => p.status === "UNSUPPORTED_CONDITION" && p.cl === null)).toBe(true);
    const candidates = (await engine.study("uav")).ranking_result.candidates as unknown as Candidate[];
    expect(candidates.every((c) => (c.status === "ELIGIBLE") === (c.score !== null))).toBe(true);
  });
  it("finishes the running shard when it is stopped", async () => {
    const own = new RecordedEngine(0),
      before = await own.inspectShards(),
      job = own.buildShards(() => job.cancel());
    expect((await job.done).verified_shards).toBe(before.verified_shards + 1);
  });
});

describe("project files", () => {
  it("survive a round trip", async () => {
    const { audit } = await engine.catalog();
    for (const project of await initialProjects(engine)) {
      const opened = fromFile(JSON.parse(JSON.stringify(toFile(project, audit.records))), audit.records);
      if ("problems" in opened) throw new Error(opened.problems.join());
      expect(opened.missing).toBe(0);
      for (const key of ["name", "mission", "policy", "candidateIds", "compare"] as const)
        expect(opened.project[key]).toEqual(project[key]);
    }
  });
  it("report every problem and open nothing", async () => {
    const { audit } = await engine.catalog(),
      [project] = await initialProjects(engine),
      file = toFile(project!, audit.records);
    expect(fromFile({ hello: 1 }, audit.records)).toHaveProperty("problems");
    expect(fromFile(null, audit.records)).toHaveProperty("problems");
    const broken = { ...file, mission: { ...file.mission, schema_version: 9 }, candidate_geometry_ids: 4 };
    const opened = fromFile(broken, audit.records);
    expect("problems" in opened && opened.problems.length).toBeGreaterThan(1);
  });
  it("count sections that this library does not have", async () => {
    const { audit } = await engine.catalog(),
      [project] = await initialProjects(engine),
      file = { ...toFile(project!, audit.records), candidate_geometry_ids: ["0".repeat(64)] };
    expect(fromFile(file, audit.records)).toMatchObject({ missing: 1, project: { candidateIds: [] } });
  });
});

describe("display units", () => {
  it("convert and return to the same SI value", () => {
    for (const quantity of ["speed", "altitude", "length", "mass", "area", "force", "lineLoad", "pressure", "density"] as Quantity[])
      expect(toSI(toShown(12.34, quantity, "us"), quantity, "us")).toBeCloseTo(12.34, 10);
  });
  it("match reference values", () => {
    expect(toShown(0.3048, "length", "us")).toBeCloseTo(1, 12);
    expect(toShown(1852 / 3600, "speed", "us")).toBeCloseTo(1, 12);
    expect(toShown(1.225, "density", "us")).toBeCloseTo(0.076474, 5);
    expect(toShown(47.88026, "pressure", "us")).toBeCloseTo(1, 5);
  });
});

describe("source rules", () => {
  const root = new URL("../src/", import.meta.url),
    files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f)),
    sources = files.map((f) => [f, readFileSync(new URL(f, root), "utf8")] as const);
  it("has no gradients and no outside addresses", () => {
    for (const [file, text] of sources) {
      if (/gradient\(|Gradient/.test(text)) throw new Error(`gradient in ${file}`);
      if (/https?:\/\/(?!www\.w3\.org)|\bfetch\(/.test(text) && !file.includes("generated")) throw new Error(`address in ${file}`);
    }
  });
  it("reads recorded output only through the engine client", () => {
    for (const [file, text] of sources)
      if (text.includes("/fixtures/") && !file.endsWith("recorded.ts")) throw new Error(file);
  });
});
