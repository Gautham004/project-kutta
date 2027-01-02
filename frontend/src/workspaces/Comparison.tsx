import { useEffect, useMemo, useState } from "react";
import type { Candidate, PolarSweep } from "../contracts/engine";
import { useApp } from "../state";
import { readable } from "../text";
import { Key, LineChart, Mini, Outlines, type ChartSeries } from "../ui/figures";
import { Button, Notice, PageHead, SelectField, Tabs } from "../ui/kit";
import { fixed, grouped, percent } from "../units";
import { Confidence } from "./Ranking";

type Loaded = { sweep: PolarSweep } | { problem: string };

export function Comparison() {
  const app = useApp(),
    { project, engine, catalog } = app,
    { policy } = project,
    mission = app.missionFresh ? app.results.mission?.value : undefined,
    usable = (mission?.phases ?? []).filter((p) => p.flight && p.solver_screen?.within_reynolds_mach_limits),
    [wanted, setWanted] = useState(""),
    phase = usable.find((p) => p.name === wanted) ?? usable[0],
    [polars, setPolars] = useState<Record<number, Loaded>>({}),
    [cursor, setCursor] = useState<number | null>(24);
  const reynolds = phase?.flight?.reynolds,
    mach = phase?.flight?.mach,
    ids = project.compare.filter((id) => id !== null),
    wantedIds = ids.join(",");
  useEffect(() => {
    let live = true;
    setPolars({});
    if (reynolds === undefined || mach === undefined) return;
    for (const id of wantedIds.split(",").filter(Boolean).map(Number))
      engine
        .polar({
          airfoilId: id,
          reynolds,
          mach,
          n_crit: policy.n_crit ?? 9,
          xtr_upper: policy.xtr_upper ?? 1,
          xtr_lower: policy.xtr_lower ?? 1,
          model: app.model,
        })
        .then(
          (sweep): Loaded => ({ sweep }),
          (e: Error): Loaded => ({ problem: e.message }),
        )
        .then((value) => live && setPolars((all) => ({ ...all, [id]: value })));
    return () => void (live = false);
  }, [engine, reynolds, mach, wantedIds, policy.n_crit, policy.xtr_upper, policy.xtr_lower, app.model]);

  const ranked = app.rankingFresh ? (app.results.ranking?.value.candidates as unknown as Candidate[] | undefined) : undefined,
    matched = (id: number) =>
      ranked?.find((c) => c.geometry.airfoil_id === id)?.phases.find((p) => p.name === phase?.name) ?? undefined,
    target = phase?.section_target?.section_cl,
    threshold = app.solver.capabilities.low_confidence_threshold;
  const active = project.compare.flatMap((id, slot) => {
    if (id === null) return [];
    const loaded = polars[id];
    return [{ id, slot, name: app.nameOf(id), sweep: loaded && "sweep" in loaded ? loaded.sweep : undefined, problem: loaded && "problem" in loaded ? loaded.problem : undefined }];
  });
  const series = (
    x: "alpha_deg" | "cd",
    y: "cl" | "cm" | "cl_over_cd",
  ): ChartSeries[] =>
    active
      .filter((a) => a.sweep)
      .map(({ id, slot, name, sweep }) => {
        const at = matched(id)?.prediction;
        return {
          name,
          slot,
          points: sweep!.points.map((p) => ({ x: p[x], y: p[y], sure: p.status === "SUCCESS" })),
          ring: at ? { x: (x === "cd" ? at.outputs.cd : at.conditions.alpha_deg) ?? 0, y: at.outputs[y] ?? 0 } : null,
        };
      });
  const reading = cursor === null ? null : cursor,
    alpha = active.find((a) => a.sweep)?.sweep!.points[reading ?? 24]?.alpha_deg,
    geometry = useMemo(() => new Map(catalog.sections.map((s) => [s.airfoil_id, s])), [catalog]),
    chart = { cursor: reading, onCursor: setCursor },
    level = target === undefined ? null : { y: target, name: `target cl ${fixed(target, 2)}` },
    options = catalog.audit.records
      .filter((r) => r.local_geometry_ready && !ids.includes(r.airfoil_id))
      .map((r) => [String(r.airfoil_id), r.aliases[0]!] as const)
      .sort((a, b) => a[1].localeCompare(b[1], "en", { numeric: true }));
  return (
    <>
      <PageHead
        title="Comparison"
        actions={
          <Button disabled={!ids.length} onClick={() => app.update({ compare: project.compare.map(() => null) })}>
            Clear all
          </Button>
        }
      >
        Up to four sections under the same conditions. Each keeps its color and line style while you change the others.
      </PageHead>
      <div className="slots">
        {project.compare.map((id, slot) => (
          <section key={slot} className="slot" aria-label={`Slot ${slot + 1}`}>
            <header>
              <Key slot={slot} />
              <strong>{id === null ? "Empty" : app.nameOf(id)}</strong>
              {id !== null && (
                <Button kind="link" aria-label={`Remove ${app.nameOf(id)}`} onClick={() => app.toggleCompare(id)}>
                  Remove
                </Button>
              )}
            </header>
            {id !== null ? (
              <Mini section={geometry.get(id)} width={130} />
            ) : (
              <SelectField
                label="Add a section"
                value=""
                options={[["", "Choose"], ...options]}
                onChange={(v) => v && app.update({ compare: project.compare.map((old, i) => (i === slot ? Number(v) : old)) })}
              />
            )}
          </section>
        ))}
      </div>
      {active.length > 0 && (
        <section className="panel" aria-label="Geometry">
          <h2>Geometry</h2>
          <Outlines
            height={230}
            label={`Outlines of ${active.map((a) => a.name).join(", ")}`}
            sections={active.map(({ id, slot }) => ({ section: geometry.get(id)!, slot }))}
          />
        </section>
      )}
      {!phase ? (
        <Notice tone="warn" title="No flight phase to compare at" actions={<Button onClick={() => app.go("mission")}>Go to Mission</Button>}>
          Curves need the Reynolds and Mach number of a calculated phase that lies inside the solver’s limits.
        </Notice>
      ) : active.length > 0 ? (
        <section className="panel" aria-label="Predicted curves">
          <div className="title-row">
            <div>
              <h2>Predicted curves</h2>
              <p className="hint">
                Re {grouped(reynolds!)}, Mach {fixed(mach, 3)}, Ncrit {policy.n_crit ?? 9},{" "}
                {(policy.xtr_upper ?? 1) === 1 && (policy.xtr_lower ?? 1) === 1 ? "free transition" : "fixed transition"}. NeuralFoil
                predictions, not measurements.
              </p>
            </div>
            <Tabs label="Flight phase" value={phase.name} onChange={setWanted} options={usable.map((p) => [p.name, p.name] as const)} />
          </div>
          {active.some((a) => a.problem) && (
            <Notice tone="warn" title="Some curves are missing">
              {active.filter((a) => a.problem).map((a) => a.name).join(", ")}: {active.find((a) => a.problem)!.problem}
            </Notice>
          )}
          <div className="charts">
            <LineChart title="Lift" yName="cl" xName="Angle of attack, degrees" series={series("alpha_deg", "cl")} xRange={[-8, 16]} level={level} {...chart} />
            <LineChart title="Drag polar" yName="cl" xName="cd" series={series("cd", "cl")} xRange={[0, 0.04]} xDigits={3} level={level} {...chart} />
            <LineChart title="Pitching moment" yName="cm about the quarter chord" xName="Angle of attack, degrees" series={series("alpha_deg", "cm")} xRange={[-8, 16]} yDigits={2} {...chart} />
            <LineChart title="Lift-to-drag ratio" yName="L/D of the section" xName="Angle of attack, degrees" series={series("alpha_deg", "cl_over_cd")} xRange={[-8, 16]} yDigits={0} {...chart} />
          </div>
          <p className="hint">
            {ranked && "A ring marks the point that reaches the phase’s target cl in the ranking. "}
            Small open circles are low-confidence predictions. The drag axis ends at 0.04. Point at a curve, or use the arrow keys, to read values.
          </p>
          <div className="scroll-x">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{alpha === undefined ? "Values" : `At α = ${fixed(alpha, 1)}°`}</th>
                  <th scope="col" className="n">cl</th>
                  <th scope="col" className="n">cd</th>
                  <th scope="col" className="n">L/D</th>
                  <th scope="col" className="n">cm</th>
                  <th scope="col" className="n">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {active.map(({ id, slot, name, sweep }) => {
                  const p = sweep?.points[reading ?? 24];
                  return (
                    <tr key={id}>
                      <th scope="row">
                        <Key slot={slot} /> {name}
                      </th>
                      <td className="n">{fixed(p?.cl, 3)}</td>
                      <td className="n">{fixed(p?.cd, 5)}</td>
                      <td className="n">{fixed(p?.cl_over_cd, 1)}</td>
                      <td className="n">{fixed(p?.cm, 4)}</td>
                      <td className="n">
                        <Confidence value={p?.confidence} threshold={threshold} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {ranked && target !== undefined && (
            <div className="scroll-x">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">
                      At the {phase.name.toLowerCase()} target, cl {fixed(target, 3)}
                    </th>
                    <th scope="col" className="n">α</th>
                    <th scope="col" className="n">cd</th>
                    <th scope="col" className="n">L/D</th>
                    <th scope="col" className="n">cm</th>
                    <th scope="col" className="n">Mission rank</th>
                    <th scope="col" className="n">Mission score</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map(({ id, slot, name }) => {
                    const c = ranked.find((r) => r.geometry.airfoil_id === id),
                      at = matched(id)?.prediction;
                    return (
                      <tr key={id}>
                        <th scope="row">
                          <Key slot={slot} /> {name}
                        </th>
                        <td className="n">{at ? `${fixed(at.conditions.alpha_deg, 2)}°` : "—"}</td>
                        <td className="n">{fixed(at?.outputs.cd, 5)}</td>
                        <td className="n">{fixed(at?.outputs.cl_over_cd, 1)}</td>
                        <td className="n">{fixed(at?.outputs.cm, 4)}</td>
                        <td className="n">{c?.rank ?? (c ? <span title={c.reasons.map(readable).join("; ")}>Rejected</span> : "Not ranked")}</td>
                        <td className="n">{fixed(c?.score, 1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="hint">
            {active
              .map(({ id, name }) => {
                const m = catalog.audit.records.find((r) => r.airfoil_id === id)?.geometry_metrics;
                return `${name}: ${percent(m?.max_thickness)} thick, ${percent(m?.max_camber)} camber`;
              })
              .join(". ")}
            .
          </p>
        </section>
      ) : (
        <Notice title="Nothing to compare yet">Add sections above, or press Compare in the library or the ranking.</Notice>
      )}
    </>
  );
}
