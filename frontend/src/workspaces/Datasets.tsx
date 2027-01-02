import { useEffect, useRef, useState } from "react";
import type { ShardReport } from "../contracts/engine";
import type { Datasets as DatasetsFile, JobHandle } from "../engine/client";
import { useApp } from "../state";
import { readable } from "../text";
import { Button, Facts, Hash, Notice, PageHead, SelectField, Status, Tabs } from "../ui/kit";
import { bytes, fixed, grouped, percent } from "../units";

type Tab = "catalog" | "polars" | "shards" | "storage";

export function Datasets() {
  const { engine } = useApp(),
    [tab, setTab] = useState<Tab>("catalog"),
    [data, setData] = useState<DatasetsFile | null>(null),
    [report, setReport] = useState<ShardReport | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([engine.datasets(), engine.inspectShards()]).then(([d, r]) => {
      if (!live) return;
      setData(d);
      setReport(r);
    });
    return () => void (live = false);
  }, [engine]);
  return (
    <>
      <PageHead title="Dataset Manager">
        Geometry and predicted polars kept on this computer. Nothing is uploaded, and nothing is downloaded automatically.
      </PageHead>
      <Tabs
        label="Datasets"
        value={tab}
        onChange={setTab}
        options={[
          ["catalog", "Geometry catalog"],
          ["polars", "Polar datasets"],
          ["shards", "Shard generation"],
          ["storage", "Storage"],
        ]}
      />
      {!data || !report ? (
        <p>Reading datasets</p>
      ) : tab === "catalog" ? (
        <CatalogTab />
      ) : tab === "polars" ? (
        <PolarsTab data={data} />
      ) : tab === "shards" ? (
        <ShardsTab data={data} report={report} setReport={setReport} />
      ) : (
        <StorageTab data={data} report={report} />
      )}
    </>
  );
}

function CatalogTab() {
  const app = useApp(),
    { audit, sources, stats } = app.catalog,
    review = audit.records.filter((r) => !r.local_geometry_ready);
  return (
    <>
      <dl className="summary">
        <div>
          <dt>Database check</dt>
          <dd>
            <Status tone={audit.sqlite_integrity === "PASSED" ? "good" : "bad"}>
              {audit.sqlite_integrity === "PASSED" ? "SQLite integrity passed" : "SQLite integrity failed"}
            </Status>
          </dd>
        </div>
        <div>
          <dt>Sections</dt>
          <dd>{audit.geometry_count}</dd>
        </div>
        <div>
          <dt>Ready for analysis</dt>
          <dd>{audit.local_geometry_ready_count}</dd>
        </div>
        <div>
          <dt>Need review</dt>
          <dd>{audit.review_required_count}</dd>
        </div>
        <div>
          <dt>Source records</dt>
          <dd>{stats.source_records}</dd>
        </div>
        <div>
          <dt>Imports</dt>
          <dd>{stats.import_sessions}</dd>
        </div>
      </dl>
      {review.map((r) => (
        <Notice
          key={r.airfoil_id}
          tone="bad"
          title={`${r.aliases[0]} failed its check`}
          actions={<Button onClick={() => app.go("library", { airfoil: r.airfoil_id })}>Show in library</Button>}
        >
          {readable(r.source_records.find((s) => s.reason)?.reason ?? r.reasons[0] ?? "No reason stored")}. Import the original file again to repair it. Until then it
          cannot be analyzed or ranked.
        </Notice>
      ))}
      <div className="split even">
        <section className="panel" aria-label="Files refused in past imports">
          <h2>Files refused in past imports</h2>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Reason</th>
                <th scope="col" className="n">
                  Attempts
                </th>
              </tr>
            </thead>
            <tbody>
              {audit.historical_rejection_attempts.map((r) => (
                <tr key={r.reason}>
                  <td>{readable(r.reason ?? "No reason stored")}</td>
                  <td className="n">{r.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel" aria-label="What ready means">
          <h2>What the check covers</h2>
          <ul className="stack" style={{ gap: 8 }}>
            <li>The outline passes every geometry rule.</li>
            <li>The stored source file still has its original checksum and produces the same outline.</li>
            <li>It does not show that predictions for the section are accurate.</li>
            <li>It does not give permission to share the coordinates. That has not been determined for any record.</li>
          </ul>
        </section>
      </div>
      <section className="panel" aria-label="Known outside sources">
        <h2>Known outside sources</h2>
        <div className="scroll-x">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Licensing</th>
                <th scope="col">Redistribution</th>
                <th scope="col">Getting the data</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.source_id}>
                  <th scope="row">{s.organization}</th>
                  <td className="wrap-cell">{s.licensing}</td>
                  <td className="wrap-cell">{s.redistribution}</td>
                  <td className="wrap-cell">{s.automated_acquisition}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const list = (values: number[], digits = 0) =>
  values.length > 8 ? `${values[0]} to ${values.at(-1)}, ${values.length} values` : values.map((v) => (v >= 1000 ? grouped(v) : fixed(v, digits))).join(", ");

function PolarsTab({ data }: { data: DatasetsFile }) {
  const { manifest: m, sqliteBytes, compressedBytes } = data.single,
    machs = m.grid.mach,
    [pick, setPick] = useState("0"),
    look = data.lookups[Number(pick)]!.result,
    answers = { EXACT: "On a stored point", INTERPOLATED: "Interpolated between stored points" } as Record<string, string>;
  return (
    <>
      <Notice tone="warn" title="Experimental">
        No stored grid is approved for ranking yet. Rankings use the live solver unless you choose a dataset yourself.
      </Notice>
      <div className="split even">
        <section className="panel" aria-label="Dataset with six sections">
          <div className="title-row">
            <h2>Six NACA sections</h2>
            <Status tone="good">Checksum verified</Status>
          </div>
          <Facts
            items={[
              ["Dataset ID", <Hash key="d" value={m.dataset_id} />],
              ["Sections", m.geometries.map((g) => g.name.replace("NACA ", "")).join(", ")],
              ["Predicted by", `${m.solver.name} ${m.solver.version}, ${m.solver.model}`],
              ["Angles of attack", `${list(m.grid.alpha_deg)}, in degrees`],
              ["Reynolds numbers", list(m.grid.reynolds)],
              ["Mach numbers", list(m.grid.mach, 1)],
              ["Transition", `Ncrit ${m.grid.n_crit}, ${m.grid.xtr_upper === 1 && m.grid.xtr_lower === 1 ? "free" : "fixed"}`],
              ["Usable points", `${grouped(m.coverage.success)} of ${grouped(m.coverage.requested)} (${percent(m.coverage.coverage)})`],
              ["Size", `${bytes(sqliteBytes)}, or ${bytes(compressedBytes)} compressed`],
              ["Validity", "Not established"],
            ]}
          />
        </section>
        <section className="panel" aria-label="Usable points by condition">
          <h2>Usable points by condition</h2>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Reynolds</th>
                {machs.map((mach) => (
                  <th key={mach} scope="col" className="n">
                    Mach {fixed(mach, 1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.grid.reynolds.map((re) => (
                <tr key={re}>
                  <th scope="row">{grouped(re)}</th>
                  {machs.map((mach) => (
                    <td key={mach} className="n">
                      {percent(m.coverage_by_condition.find((c) => c.mach === mach && c.reynolds === re)?.coverage)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">The rest are stored as low confidence and are never used to fill in a value.</p>
        </section>
      </div>
      <section className="panel" aria-label="Look up a point">
        <h2>Look up a point</h2>
        <div className="split even">
          <div className="stack">
            <SelectField
              label="Recorded question"
              value={pick}
              onChange={setPick}
              options={data.lookups.map((l, i) => [String(i), l.label] as const)}
            />
            <Facts
              items={[
                ["Section", look.geometry?.name ?? "Unknown"],
                ["Angle of attack", `${look.conditions.alpha_deg}°`],
                ["Reynolds number", grouped(Number(look.conditions.reynolds))],
                ["Mach number", String(look.conditions.mach)],
              ]}
            />
          </div>
          <div className="stack">
            {look.outputs ? (
              <>
                <Status tone="good">{answers[look.status]}</Status>
                <Facts
                  items={[
                    ["cl", fixed(look.outputs.cl, 4)],
                    ["cd", fixed(look.outputs.cd, 5)],
                    ["cm, quarter chord", fixed(look.outputs.cm, 4)],
                    ["Lowest confidence used", percent(look.minimum_corner_confidence)],
                    ["Stored points used", String(look.corners.length)],
                  ]}
                />
              </>
            ) : (
              <Notice tone="bad" title={look.status === "OUTSIDE_ENVELOPE" ? "Outside the stored range" : "A needed point is not usable"}>
                {readable(look.reason ?? "")}. No value is returned.
              </Notice>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function ShardsTab({
  data,
  report: live,
  setReport,
}: {
  data: DatasetsFile;
  report: ShardReport;
  setReport: (report: ShardReport) => void;
}) {
  const { engine } = useApp(),
    { plan } = data,
    job = useRef<JobHandle | null>(null),
    [state, setState] = useState<"idle" | "running" | "stopping">("idle"),
    [damaged, setDamaged] = useState<ShardReport | null>(null),
    report = damaged ?? live,
    next = state !== "idle" ? report.shards.find((s) => s.status === "MISSING")?.index : undefined,
    names = new Map(plan.geometries.map((g) => [g.geometry_id, g.name]));
  useEffect(() => () => job.current?.cancel(), []);
  async function start() {
    setState("running");
    job.current = engine.buildShards(setReport);
    await job.current.done;
    job.current = null;
    setState("idle");
  }
  return (
    <>
      <section className="panel" aria-label="Progress">
        <div className="title-row">
          <div>
            <h2>{damaged ? "Example with a damaged shard" : `${report.geometry_count} sections, experimental grid`}</h2>
            <p className="hint" role="status">
              {report.verified_shards} of {report.shards.length} shards stored and verified
              {report.invalid_shards > 0 && `, ${report.invalid_shards} damaged`}
              {report.missing_shards > 0 && `, ${report.missing_shards} still to generate`}
              {state === "stopping" && ". Finishing the current shard"}
            </p>
          </div>
          <div className="row">
            <Button
              disabled={state !== "idle"}
              onClick={() => (damaged ? setDamaged(null) : void engine.damagedShards().then(setDamaged))}
            >
              {damaged ? "Back to this plan" : "Show a damaged example"}
            </Button>
            {state === "idle" ? (
              <Button kind="primary" disabled={report.complete || report.invalid_shards > 0} onClick={() => void start()}>
                {report.complete ? "Complete" : "Generate missing shards"}
              </Button>
            ) : (
              <Button
                disabled={state === "stopping"}
                onClick={() => {
                  job.current?.cancel();
                  setState("stopping");
                }}
              >
                Stop after this shard
              </Button>
            )}
          </div>
        </div>
        <div className="progress" aria-hidden="true">
          {report.shards.map((s) => (
            <i key={s.index} className={`${s.status} ${s.index === next ? "next" : ""}`} style={{ flex: s.requested_nodes }} />
          ))}
        </div>
        {report.invalid_shards > 0 && (
          <Notice tone="bad" title="Generation is stopped until this is resolved">
            Shard {report.shards.find((s) => s.status === "INVALID")!.index} does not pass its check. Move the file away yourself, then
            generate again. The engine never overwrites a damaged file.
          </Notice>
        )}
        <dl className="summary" style={{ border: 0, padding: 0 }}>
          <div>
            <dt>Points stored</dt>
            <dd>
              {grouped(report.stored_nodes)} of {grouped(report.requested_nodes)}
            </dd>
          </div>
          <div>
            <dt>Usable, of those stored</dt>
            <dd>{percent(report.stored_node_coverage)}</dd>
          </div>
          <div>
            <dt>On disk</dt>
            <dd>{bytes(report.sqlite_bytes)}</dd>
          </div>
          <div>
            <dt>Validity</dt>
            <dd>Not established</dd>
          </div>
        </dl>
        <p className="hint">
          Prototype: each step shows a report the engine really produced, but the time between steps is invented. You can stop between
          shards and continue later.
        </p>
      </section>
      <div className="split">
        <section className="panel flush" aria-label="Shards">
          <div className="scroll-x">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col" className="n">
                    Shard
                  </th>
                  <th scope="col">State</th>
                  <th scope="col">Sections</th>
                  <th scope="col" className="n">
                    Points
                  </th>
                  <th scope="col" className="n">
                    Usable
                  </th>
                  <th scope="col" className="n">
                    Size
                  </th>
                  <th scope="col">Checksum</th>
                </tr>
              </thead>
              <tbody>
                {report.shards.map((s) => (
                  <tr key={s.index}>
                    <th scope="row" className="n">
                      {s.index}
                    </th>
                    <td>
                      <Status tone={s.status === "VERIFIED" ? "good" : s.status === "INVALID" ? "bad" : "plain"}>
                        {s.status === "VERIFIED" ? "Verified" : s.status === "INVALID" ? "Damaged" : s.index === next ? "Generating" : "Missing"}
                      </Status>
                    </td>
                    <td className="wrap-cell">
                      {s.reason ? (
                        <span className="wrong">{readable(s.reason)}</span>
                      ) : (
                        s.geometry_ids.map((id) => names.get(id)?.replace("NACA ", "")).join(", ")
                      )}
                    </td>
                    <td className="n">{grouped(s.requested_nodes)}</td>
                    <td className="n">{percent(s.coverage?.coverage)}</td>
                    <td className="n">{s.sqlite_bytes ? bytes(s.sqlite_bytes) : "—"}</td>
                    <td>{s.node_sha256 ? <Hash value={s.node_sha256} /> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel" aria-label="Plan">
          <h2>Plan</h2>
          <Facts
            items={[
              ["Plan ID", <Hash key="p" value={plan.plan_id} />],
              ["Solver", `${plan.solver.name} ${plan.solver.version}, ${plan.solver.model}`],
              ["Angles of attack", list(plan.grid.alpha_deg)],
              ["Reynolds numbers", list(plan.grid.reynolds)],
              ["Mach numbers", list(plan.grid.mach, 1)],
              ["Points per shard, at most", grouped(plan.shard_node_limit)],
              ["Points in total, at most", grouped(plan.total_node_budget)],
            ]}
          />
          <p className="hint">
            A plan is fixed once it is made. If the catalog or the solver changes, the engine refuses to continue, and you make a new plan.
          </p>
        </section>
      </div>
    </>
  );
}

function StorageTab({ data, report }: { data: DatasetsFile; report: ShardReport }) {
  const { stats } = useApp().catalog,
    rows: [string, string, number][] = [
      ["Polar shards", `${report.verified_shards} verified files`, report.sqlite_bytes],
      ["Geometry catalog", `${stats.geometries} sections with their source files`, stats.database_bytes],
      ["Six NACA sections", "One polar dataset", data.single.sqliteBytes],
      ["Six NACA sections, compressed copy", "For transport. Unpack it before use", data.single.compressedBytes],
      ["Shard plan", "One JSON file", data.planBytes],
    ],
    total = rows.reduce((sum, [, , size]) => sum + size, 0),
    most = Math.max(...rows.map(([, , size]) => size));
  return (
    <section className="panel" aria-label="Storage">
      <div className="title-row">
        <h2>{bytes(total)} on this computer</h2>
      </div>
      <div className="bars">
        {rows.map(([name, note, size]) => (
          <div key={name}>
            <span>
              <strong>{name}</strong>
              <small>{note}</small>
            </span>
            <span className="meter" aria-hidden="true">
              <i style={{ width: `${Math.max(0.5, (size / most) * 100)}%` }} />
            </span>
            <span className="num">{bytes(size)}</span>
          </div>
        ))}
      </div>
      <p className="hint">
        File sizes as recorded. The connected app would also show the folder and free disk space, which the engine does not report yet.
      </p>
    </section>
  );
}
