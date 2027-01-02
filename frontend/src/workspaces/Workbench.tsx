import { useEffect, useState } from "react";
import type { FlowConditions, PolarPoint, PolarSweep } from "../contracts/engine";
import { EngineError } from "../engine/client";
import { useApp } from "../state";
import { readable } from "../text";
import { Key, LineChart, Outlines, type ChartPoint } from "../ui/figures";
import { Button, download, Facts, Notice, NumberField, PageHead, SelectField, Status, Tabs } from "../ui/kit";
import { fixed, grouped } from "../units";
import { Confidence } from "./Ranking";

interface Setup extends FlowConditions {
  airfoilId: number;
  model: string;
}
interface Run {
  slot: number;
  setup: Setup;
  sweep: PolarSweep;
}
type View = "cl" | "polar" | "cm" | "ld" | "transition" | "confidence";
const VIEWS: Record<View, { tab: string; title: string; x: keyof PolarPoint; y: keyof PolarPoint; yName: string; xName: string; digits: number }> = {
  cl: { tab: "Lift", title: "Lift", x: "alpha_deg", y: "cl", xName: "Angle of attack, degrees", yName: "cl", digits: 1 },
  polar: { tab: "Drag polar", title: "Drag polar", x: "cd", y: "cl", xName: "cd", yName: "cl", digits: 1 },
  cm: { tab: "Moment", title: "Pitching moment", x: "alpha_deg", y: "cm", xName: "Angle of attack, degrees", yName: "cm about the quarter chord", digits: 2 },
  ld: { tab: "L/D", title: "Lift-to-drag ratio", x: "alpha_deg", y: "cl_over_cd", xName: "Angle of attack, degrees", yName: "L/D of the section", digits: 0 },
  transition: { tab: "Transition", title: "Transition on the upper surface", x: "alpha_deg", y: "transition_upper", xName: "Angle of attack, degrees", yName: "x/c", digits: 1 },
  confidence: { tab: "Confidence", title: "Solver confidence", x: "alpha_deg", y: "confidence", xName: "Angle of attack, degrees", yName: "0 to 1, not accuracy", digits: 1 },
};
const describe = (s: Setup) =>
  `Re ${grouped(s.reynolds)}, M ${fixed(s.mach, 3)}, Ncrit ${s.n_crit}, ${s.xtr_upper === 1 && s.xtr_lower === 1 ? "free transition" : `trips at ${s.xtr_upper} and ${s.xtr_lower}`}, ${s.model}`;

export function Workbench() {
  const app = useApp(),
    { engine, catalog } = app,
    mission = app.missionFresh ? app.results.mission?.value : undefined,
    phases = (mission?.phases ?? []).filter((p) => p.flight),
    start = app.focus !== null && catalog.audit.candidate_airfoil_ids.includes(app.focus) ? app.focus : null,
    [setup, setSetup] = useState<Setup>(() => ({
      airfoilId: start ?? app.project.compare.find((id) => id !== null) ?? catalog.audit.candidate_airfoil_ids[0]!,
      reynolds: phases[0]?.flight?.reynolds ?? 1e6,
      mach: phases[0]?.flight?.mach ?? 0.1,
      n_crit: 9,
      xtr_upper: 1,
      xtr_lower: 1,
      model: app.model,
    })),
    [recorded, setRecorded] = useState<{ label: string; setup: Setup }[]>([]),
    [runs, setRuns] = useState<Run[]>([]),
    [active, setActive] = useState(0),
    [view, setView] = useState<View>("cl"),
    [cursor, setCursor] = useState<number | null>(24),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<EngineError | null>(null);
  const set = (part: Partial<Setup>) => setSetup((s) => ({ ...s, ...part }));

  async function run(wanted: Setup) {
    setBusy(true);
    setProblem(null);
    try {
      const { airfoilId, model, ...flow } = wanted,
        sweep = await engine.polar({ airfoilId, model, ...flow });
      setRuns((old) => {
        const same = old.find((r) => JSON.stringify(r.setup) === JSON.stringify(wanted));
        if (same) {
          setActive(same.slot);
          return old;
        }
        const used = old.map((r) => r.slot),
          slot = [0, 1, 2, 3].find((n) => !used.includes(n)) ?? old[0]!.slot;
        setActive(slot);
        return [...old.filter((r) => r.slot !== slot), { slot, setup: wanted, sweep }];
      });
    } catch (e) {
      if (!(e instanceof EngineError)) throw e;
      setProblem(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    void engine.runs().then(
      (all) =>
        live &&
        setRecorded(
          all.map((r) => ({
            label: `${app.nameOf(r.airfoil_id)}: ${r.label}`,
            setup: { airfoilId: r.airfoil_id, model: r.solver.model ?? "large", ...r.conditions },
          })),
        ),
    );
    void run(setup);
    return () => void (live = false);
    // The first analysis runs once, for the section the workbench was opened with.
  }, []);

  const shown = runs.find((r) => r.slot === active) ?? runs[0],
    v = VIEWS[view],
    point = shown?.sweep.points[cursor ?? 24],
    failed = shown && shown.sweep.usable_points === 0,
    section = catalog.sections.find((s) => s.airfoil_id === (shown?.setup.airfoilId ?? setup.airfoilId))!,
    limits = app.solver.capabilities.limits,
    threshold = app.solver.capabilities.low_confidence_threshold,
    warnings = shown ? [...new Set(shown.sweep.points.flatMap((p) => p.warnings))].filter((w) => w !== "low_confidence") : [];
  return (
    <>
      <PageHead
        title="Workbench"
        actions={
          <Button disabled={!shown} onClick={() => shown && download("polar.json", shown.sweep)}>
            Export this run
          </Button>
        }
      >
        Analyze one section at conditions you choose, and keep up to four runs side by side.
      </PageHead>
      <div className="bench">
        <div className="stack">
          <section className="panel" aria-label="Analysis settings">
            <h2>Analysis</h2>
            <SelectField
              label="Section"
              value={String(setup.airfoilId)}
              options={catalog.audit.records
                .filter((r) => r.local_geometry_ready)
                .map((r) => [String(r.airfoil_id), r.aliases[0]!] as const)
                .sort((a, b) => a[1].localeCompare(b[1], "en", { numeric: true }))}
              onChange={(id) => set({ airfoilId: Number(id) })}
            />
            <SelectField
              label="Start from"
              value=""
              options={[
                ["", "Choose conditions"],
                ...phases.map((p, i) => [`p${i}`, `Mission: ${p.name}`] as const),
                ...recorded.map((r, i) => [`r${i}`, r.label] as const),
              ]}
              hint="Fills in the fields below"
              onChange={(key) => {
                if (key.startsWith("p")) {
                  const f = phases[Number(key.slice(1))]!.flight!;
                  set({ reynolds: f.reynolds, mach: f.mach });
                } else if (key) setSetup(recorded[Number(key.slice(1))]!.setup);
              }}
            />
            <NumberField
              label="Reynolds number"
              digits={0}
              value={setup.reynolds}
              hint={`${grouped(limits.reynolds!.minimum)} to ${grouped(limits.reynolds!.maximum)}`}
              onChange={(reynolds) => set({ reynolds })}
            />
            <NumberField label="Mach number" digits={4} value={setup.mach} hint={`${limits.mach!.minimum} to ${limits.mach!.maximum}`} onChange={(mach) => set({ mach })} />
            <NumberField label="Ncrit" value={setup.n_crit} hint="Lower means more turbulent air" onChange={(n_crit) => set({ n_crit })} />
            <div className="grid2">
              <NumberField label="Trip, upper" unit="x/c" value={setup.xtr_upper} onChange={(xtr_upper) => set({ xtr_upper })} />
              <NumberField label="Trip, lower" unit="x/c" value={setup.xtr_lower} onChange={(xtr_lower) => set({ xtr_lower })} />
            </div>
            <SelectField label="Solver model" value={setup.model} options={app.solver.models.map((m) => [m, m] as const)} onChange={(model) => set({ model })} />
            <Button kind="primary" disabled={busy || app.invalid > 0} onClick={() => void run(setup)}>
              {busy ? "Running" : "Run analysis"}
            </Button>
            <p className="hint">Angles from −8° to 16° in steps of 0.5°.</p>
          </section>
          <section className="panel" aria-label="Runs">
            <h2>Runs on the chart</h2>
            <ul className="runs">
              {runs.map((r) => (
                <li key={r.slot}>
                  <Key slot={r.slot} />
                  <span>
                    <strong>{app.nameOf(r.setup.airfoilId)}</strong>
                    <small>{describe(r.setup)}</small>
                    {r !== shown && (
                      <Button kind="link" onClick={() => setActive(r.slot)}>
                        Show details
                      </Button>
                    )}
                  </span>
                  {runs.length > 1 && (
                    <Button kind="link" aria-label={`Remove run ${describe(r.setup)}`} onClick={() => setRuns(runs.filter((x) => x !== r))}>
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="stack">
          {problem && (
            <Notice tone="warn" title="This prototype has no answer for these settings">
              {problem.message} Choose a recorded run under “Start from”. The connected app would run the solver here.
            </Notice>
          )}
          {shown && (
            <>
              {failed && (
                <Notice tone="bad" title="The engine refused these conditions">
                  {readable(shown.sweep.points[0]?.failure_reason ?? "")}
                </Notice>
              )}
              <section className="panel" aria-label="Curves">
                <Tabs label="Curve" value={view} onChange={setView} options={(Object.keys(VIEWS) as View[]).map((k) => [k, VIEWS[k].tab] as const)} />
                <LineChart
                  title={v.title}
                  xName={v.xName}
                  yName={v.yName}
                  height={360}
                  xDigits={view === "polar" ? 3 : 0}
                  yDigits={v.digits}
                  xRange={view === "polar" ? [0, 0.04] : [-8, 16]}
                  yRange={view === "transition" || view === "confidence" ? [0, 1.02] : undefined}
                  cursor={cursor}
                  onCursor={setCursor}
                  series={[...runs]
                    .sort((a, b) => a.slot - b.slot)
                    .map((r) => ({
                      name: `${app.nameOf(r.setup.airfoilId)}, ${describe(r.setup)}`,
                      slot: r.slot,
                      points: r.sweep.points.map((p): ChartPoint => ({ x: p[v.x] as number | null, y: p[v.y] as number | null, sure: p.status === "SUCCESS" })),
                    }))}
                />
                {view === "polar" && <p className="hint">The axis ends at cd 0.04. The table below has every point.</p>}
              </section>
              <div className="split even">
                <section className="panel" aria-label="Section at this angle">
                  <h2>
                    {app.nameOf(shown.setup.airfoilId)} at α = {fixed(point?.alpha_deg, 1)}°
                  </h2>
                  <Outlines sections={[{ section, slot: shown.slot }]} filled alpha={point?.alpha_deg ?? 0} height={200} label={`${app.nameOf(shown.setup.airfoilId)} turned to the angle of attack`} />
                  <p className="hint">Air comes from the left. Only the outline is drawn: the engine predicts no flow field or surface pressure.</p>
                </section>
                <section className="panel engine-panel" aria-label="Values at this angle">
                  <h2>Values at this angle</h2>
                  <Facts
                    items={[
                      ["cl", fixed(point?.cl, 4)],
                      ["cd", fixed(point?.cd, 5)],
                      ["L/D", fixed(point?.cl_over_cd, 1)],
                      ["cm, quarter chord", fixed(point?.cm, 4)],
                      ["Transition, upper and lower", `${fixed(point?.transition_upper, 2)} c, ${fixed(point?.transition_lower, 2)} c`],
                      ["Confidence", <Confidence key="c" value={point?.confidence} threshold={threshold} />],
                      ["Usable points in this run", `${shown.sweep.usable_points} of ${shown.sweep.requested_points}`],
                    ]}
                  />
                </section>
              </div>
              {warnings.map((code) => (
                <Notice key={code} tone="warn">
                  {readable(shown.sweep.warning_messages[code] ?? code)}.
                </Notice>
              ))}
              <details className="panel">
                <summary>All points of this run</summary>
                <div className="scroll-y short" tabIndex={0} role="region" aria-label="All points">
                  <table className="table">
                    <thead>
                      <tr>
                        {["α", "cl", "cd", "L/D", "cm", "Confidence"].map((h) => (
                          <th key={h} scope="col" className="n">
                            {h}
                          </th>
                        ))}
                        <th scope="col">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.sweep.points.map((p) => (
                        <tr key={p.alpha_deg}>
                          <td className="n">{fixed(p.alpha_deg, 1)}°</td>
                          <td className="n">{fixed(p.cl, 4)}</td>
                          <td className="n">{fixed(p.cd, 5)}</td>
                          <td className="n">{fixed(p.cl_over_cd, 1)}</td>
                          <td className="n">{fixed(p.cm, 4)}</td>
                          <td className="n">{p.confidence === null ? "—" : fixed(p.confidence, 3)}</td>
                          <td>
                            <Status tone={p.status === "SUCCESS" ? "good" : p.status === "LOW_CONFIDENCE" ? "warn" : "bad"}>
                              {p.status === "SUCCESS" ? "Usable" : p.status === "LOW_CONFIDENCE" ? "Low confidence" : readable(p.status).toLowerCase()}
                            </Status>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <details className="panel">
                <summary>Limits of these predictions</summary>
                <ul className="stack" style={{ gap: 6 }}>
                  {shown.sweep.limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </div>
      </div>
    </>
  );
}
