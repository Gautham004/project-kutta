import { useRef, useState } from "react";
import type { Constraints, Metric, MissionPhase, MissionPhaseResult, Preference, RankingPolicy } from "../contracts/engine";
import { missionProblems, policyProblems } from "../engine/validate";
import { useApp } from "../state";
import { Button, Check, download, Facts, Notice, NumberField, PageHead, SelectField, Status, Tabs, TextField } from "../ui/kit";
import { fixed, grouped, percent, shown } from "../units";

type Tab = "phases" | "requirements" | "scoring";

export function Mission() {
  const app = useApp(),
    { project, update } = app,
    [tab, setTab] = useState<Tab>("phases"),
    [fileProblems, setFileProblems] = useState<string[] | null>(null),
    file = useRef<HTMLInputElement>(null);

  async function load(chosen: File | undefined) {
    if (!chosen) return;
    setFileProblems(null);
    try {
      const value: unknown = JSON.parse(await chosen.text()),
        problems = missionProblems(value);
      if (problems.length) return setFileProblems(problems);
      const mission = value as typeof project.mission;
      update({ mission, policy: matchWeights(project.policy, mission.phases) });
    } catch {
      setFileProblems(["file: this is not valid JSON"]);
    }
  }
  const blocked = app.invalid > 0 || app.pending !== null;
  return (
    <>
      <PageHead
        title="Mission"
        actions={
          <>
            <Button onClick={() => file.current!.click()}>Import mission</Button>
            <Button onClick={() => download("mission.json", project.mission)}>Export mission</Button>
            <Button disabled={blocked} onClick={() => void app.calculate()}>
              {app.pending === "mission" ? "Calculating" : "Calculate conditions"}
            </Button>
            <Button
              kind="primary"
              disabled={blocked || !project.candidateIds.length}
              onClick={() => void app.rank().then((ok) => ok && app.go("ranking"))}
            >
              {app.pending === "ranking" ? "Ranking sections" : "Rank airfoils"}
            </Button>
          </>
        }
      >
        {project.mission.name}
      </PageHead>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {fileProblems && (
        <Notice
          tone="bad"
          title="The mission file was not imported"
          actions={
            <Button kind="link" onClick={() => setFileProblems(null)}>
              Dismiss
            </Button>
          }
        >
          <ul>
            {fileProblems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      {!app.missionFresh && (
        <Notice tone="warn" title={app.results.mission ? "Calculated values are out of date" : "Conditions are not calculated yet"}>
          {app.results.mission
            ? "The inputs have changed since the engine ran. Old values are hidden until you calculate again."
            : "Calculate the conditions to see Reynolds number, Mach number and section cl for each phase."}
        </Notice>
      )}
      <Tabs
        label="Mission sections"
        value={tab}
        onChange={setTab}
        options={[
          ["phases", "Flight phases"],
          ["requirements", "Airfoil requirements"],
          ["scoring", "Scoring preferences"],
        ]}
      />
      {tab === "phases" ? <Phases /> : tab === "requirements" ? <Requirements /> : <Scoring />}
    </>
  );
}

/* Every phase needs a weight and no others may be present, so weights follow the list of phases. */
function matchWeights(policy: RankingPolicy, phases: MissionPhase[]): RankingPolicy {
  return { ...policy, phase_weights: Object.fromEntries(phases.map((p) => [p.name, policy.phase_weights[p.name] ?? 1])) };
}

function phaseState(result: MissionPhaseResult | undefined): { tone: "good" | "warn" | "bad" | "plain"; text: string } {
  if (!result) return { tone: "plain", text: "Not calculated" };
  if (result.status !== "SUCCESS") return { tone: "bad", text: "Not supported" };
  if (result.solver_screen && !result.solver_screen.within_reynolds_mach_limits)
    return { tone: "bad", text: "Outside solver limits" };
  if (!result.section_target) return { tone: "bad", text: "No section cl" };
  if (result.warnings.length) return { tone: "warn", text: "Check warning" };
  return { tone: "good", text: "Calculated" };
}

function Phases() {
  const app = useApp(),
    { project, update, units } = app,
    { phases } = project.mission,
    [chosen, setChosen] = useState(0),
    at = Math.min(chosen, phases.length - 1),
    phase = phases[at]!,
    fresh = app.missionFresh ? app.results.mission?.value : undefined,
    result = fresh?.phases[at];

  const replace = (next: MissionPhase[], policy = matchWeights(project.policy, next)) =>
    update({ mission: { ...project.mission, phases: next }, policy });
  const change = (part: Partial<MissionPhase>) => {
    const next = phases.map((p, i) => (i === at ? { ...p, ...part } : p));
    if (part.name === undefined) return update({ mission: { ...project.mission, phases: next } });
    const { [phase.name]: weight = 1, ...others } = project.policy.phase_weights,
      weights = { ...others, [part.name]: weight };
    replace(next, { ...project.policy, phase_weights: Object.fromEntries(next.map((p) => [p.name, weights[p.name] ?? 1])) });
  };
  const same = (name: string) => phases.filter((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase()).length;
  function add() {
    let n = phases.length + 1;
    while (same(`Phase ${n}`)) n++;
    replace([...phases, { ...structuredClone(phase), name: `Phase ${n}` }]);
    setChosen(phases.length);
  }
  const lift = phase.aircraft_lift ?? null,
    target = phase.section_target ?? null,
    air = phase.atmosphere,
    area = lift?.reference_area_m2 ?? 1;
  return (
    <>
      <div className="panel flush">
        <div className="scroll-x">
          <table className="table pick">
            <thead>
              <tr>
                <th scope="col">Phase</th>
                <th scope="col" className="n">
                  True airspeed
                </th>
                <th scope="col" className="n">
                  Altitude
                </th>
                <th scope="col" className="n">
                  Section chord
                </th>
                <th scope="col" className="n engine">
                  Reynolds
                </th>
                <th scope="col" className="n engine">
                  Mach
                </th>
                <th scope="col" className="n engine">
                  Aircraft CL
                </th>
                <th scope="col" className="n engine">
                  Section cl
                </th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {phases.map((p, i) => {
                const r = fresh?.phases[i],
                  state = phaseState(r);
                return (
                  <tr key={i} aria-selected={i === at} onClick={() => setChosen(i)}>
                    <th scope="row">
                      <button type="button" onClick={() => setChosen(i)}>
                        {p.name || "Unnamed"}
                      </button>
                    </th>
                    <td className="n">{shown(p.true_airspeed_m_s, "speed", units, 1)}</td>
                    <td className="n">
                      {p.atmosphere.model === "standard_1976"
                        ? shown(p.atmosphere.geopotential_altitude_m, "altitude", units, 0)
                        : "Own air data"}
                    </td>
                    <td className="n">{shown(p.section_chord_m, "length", units, 3)}</td>
                    <td className="n engine">{r?.flight ? grouped(r.flight.reynolds) : "—"}</td>
                    <td className="n engine">{fixed(r?.flight?.mach, 3)}</td>
                    <td className="n engine">{fixed(r?.aircraft_lift?.aircraft_cl, 3)}</td>
                    <td className="n engine">
                      {fixed(r?.section_target?.section_cl, 3)}
                      {r?.section_target?.is_approximation && <abbr title="Approximated from aircraft CL">≈</abbr>}
                    </td>
                    <td>
                      <Status tone={state.tone}>{state.text}</Status>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="row pad">
          <Button onClick={add}>Add phase</Button>
          <Button
            disabled={phases.length === 1}
            onClick={() => {
              replace(phases.filter((_, i) => i !== at));
              setChosen(Math.max(0, at - 1));
            }}
          >
            Remove {phase.name}
          </Button>
          <p className="hint">Shaded columns come from the engine.</p>
        </div>
      </div>
      <div className="split">
        <section className="panel" aria-label={`Inputs for ${phase.name}`} key={at}>
          <h2>{phase.name || "Unnamed"} inputs</h2>
          <div className="grid3">
            <TextField
              label="Phase name"
              value={phase.name}
              error={!phase.name.trim() ? "Enter a name" : same(phase.name) > 1 ? "Names must be different" : undefined}
              onChange={(name) => change({ name })}
            />
            <NumberField
              label="True airspeed"
              quantity="speed"
              value={phase.true_airspeed_m_s}
              onChange={(v) => change({ true_airspeed_m_s: v })}
            />
            <NumberField
              label="Section chord"
              quantity="length"
              value={phase.section_chord_m}
              hint="Local chord, not the mean chord"
              onChange={(v) => change({ section_chord_m: v })}
            />
          </div>
          <h3>Atmosphere</h3>
          <div className="grid3">
            <SelectField
              label="Model"
              value={air.model}
              options={[
                ["standard_1976", "Standard atmosphere 1976"],
                ["specified", "Own air properties"],
              ]}
              onChange={(model) =>
                change({
                  atmosphere:
                    model === "standard_1976"
                      ? { model, geopotential_altitude_m: 0 }
                      : {
                          model,
                          density_kg_m3: 1.225,
                          dynamic_viscosity_pa_s: 1.789e-5,
                          speed_of_sound_m_s: 340.3,
                          source: "Entered by hand",
                        },
                })
              }
            />
            {air.model === "standard_1976" ? (
              <NumberField
                label="Geopotential altitude"
                quantity="altitude"
                value={air.geopotential_altitude_m}
                onChange={(v) => change({ atmosphere: { ...air, geopotential_altitude_m: v } })}
              />
            ) : (
              <>
                <NumberField
                  label="Density"
                  unit="kg/m³"
                  value={air.density_kg_m3}
                  onChange={(v) => change({ atmosphere: { ...air, density_kg_m3: v } })}
                />
                <NumberField
                  label="Dynamic viscosity"
                  unit="µPa·s"
                  factor={1e6}
                  value={air.dynamic_viscosity_pa_s}
                  onChange={(v) => change({ atmosphere: { ...air, dynamic_viscosity_pa_s: v } })}
                />
                <NumberField
                  label="Speed of sound"
                  quantity="speed"
                  value={air.speed_of_sound_m_s}
                  onChange={(v) => change({ atmosphere: { ...air, speed_of_sound_m_s: v } })}
                />
                <TextField
                  label="Source of these values"
                  value={air.source}
                  error={air.source.trim() ? undefined : "Say where the values come from"}
                  onChange={(source) => change({ atmosphere: { ...air, source } })}
                />
              </>
            )}
          </div>
          <h3>Aircraft lift</h3>
          <div className="grid3">
            <SelectField
              label="Given as"
              value={lift?.method ?? "none"}
              options={[
                ["none", "Not given"],
                ["mass_load_factor", "Mass and load factor"],
                ["specified_force", "Lift force"],
              ]}
              onChange={(method) =>
                change({
                  aircraft_lift:
                    method === "none"
                      ? null
                      : method === "mass_load_factor"
                        ? { method, mass_kg: 1, reference_area_m2: area, load_factor: 1 }
                        : { method, lift_n: 10, reference_area_m2: area },
                })
              }
            />
            {lift?.method === "mass_load_factor" && (
              <>
                <NumberField label="Mass" quantity="mass" value={lift.mass_kg} onChange={(v) => change({ aircraft_lift: { ...lift, mass_kg: v } })} />
                <NumberField
                  label="Load factor"
                  value={lift.load_factor}
                  hint="Lift divided by weight"
                  onChange={(v) => change({ aircraft_lift: { ...lift, load_factor: v } })}
                />
              </>
            )}
            {lift?.method === "specified_force" && (
              <NumberField label="Lift" quantity="force" value={lift.lift_n} onChange={(v) => change({ aircraft_lift: { ...lift, lift_n: v } })} />
            )}
            {lift && (
              <NumberField
                label="Reference wing area"
                quantity="area"
                value={lift.reference_area_m2}
                onChange={(v) => change({ aircraft_lift: { ...lift, reference_area_m2: v } })}
              />
            )}
          </div>
          <h3>Section lift target</h3>
          <div className="grid3">
            <SelectField
              label="Given as"
              value={target?.method ?? "none"}
              hint={target?.method === "aircraft_cl_approximation" ? "Assumes every slice of the wing carries the same cl" : undefined}
              options={[
                ["none", "Not given"],
                ["specified_cl", "Section cl"],
                ["specified_line_load", "Lift per span"],
                ["aircraft_cl_approximation", "Approximate from aircraft CL", !lift],
              ]}
              onChange={(method) =>
                change({
                  section_target:
                    method === "none"
                      ? null
                      : method === "specified_cl"
                        ? { method, cl: 0.5 }
                        : method === "specified_line_load"
                          ? { method, lift_per_span_n_m: 10 }
                          : { method },
                })
              }
            />
            {target?.method === "specified_cl" && (
              <NumberField label="Target section cl" value={target.cl} onChange={(v) => change({ section_target: { ...target, cl: v } })} />
            )}
            {target?.method === "specified_line_load" && (
              <NumberField
                label="Lift per span"
                quantity="lineLoad"
                value={target.lift_per_span_n_m}
                onChange={(v) => change({ section_target: { ...target, lift_per_span_n_m: v } })}
              />
            )}
          </div>
        </section>
        <PhaseResult name={phase.name} result={result} />
      </div>
    </>
  );
}

function PhaseResult({ name, result }: { name: string; result: MissionPhaseResult | undefined }) {
  const { units } = useApp();
  return (
    <aside className="panel engine-panel" aria-label={`Engine results for ${name}`}>
      <h2>Calculated by the engine</h2>
      {!result ? (
        <p className="hint">No current values for {name}.</p>
      ) : (
        <>
          {result.failure_reason && (
            <Notice tone="bad" title="This phase was refused">
              {result.failure_reason}
            </Notice>
          )}
          {result.solver_screen?.reasons.map((reason) => (
            <Notice key={reason} tone="bad" title="Outside the solver’s limits">
              {reason}
            </Notice>
          ))}
          {result.warnings
            .filter((w) => w.code !== "neuralfoil_outside_limits")
            .map((w) => (
              <Notice key={w.code} tone="warn">
                {w.message}
              </Notice>
            ))}
          {result.flight && (
            <Facts
              items={[
                ["Reynolds number", grouped(result.flight.reynolds)],
                ["Mach number", fixed(result.flight.mach, 4)],
                ["Dynamic pressure", shown(result.flight.dynamic_pressure_pa, "pressure", units)],
                ["Air density", shown(result.atmosphere?.density_kg_m3, "density", units)],
                ["Speed of sound", shown(result.atmosphere?.speed_of_sound_m_s, "speed", units, 1)],
                ["Required lift", shown(result.aircraft_lift?.lift_n, "force", units)],
                ["Aircraft CL", fixed(result.aircraft_lift?.aircraft_cl, 4)],
                ["Section cl", fixed(result.section_target?.section_cl, 4)],
                ["Lift per span", shown(result.section_target?.lift_per_span_n_m, "lineLoad", units)],
              ]}
            />
          )}
          <p className="hint">Aircraft CL describes the whole wing. Section cl describes one slice. They are not interchangeable.</p>
        </>
      )}
    </aside>
  );
}

const LIMITS: { key: keyof Constraints; name: string; text: string; unit?: string; factor?: number; start: number }[] = [
  { key: "min_thickness_ratio", name: "Minimum thickness", text: "Maximum thickness of the section, as a share of chord", unit: "% c", factor: 100, start: 0.1 },
  { key: "max_thickness_ratio", name: "Maximum thickness", text: "Checked before any prediction is made", unit: "% c", factor: 100, start: 0.18 },
  { key: "max_cd", name: "Maximum section cd", text: "At the target cl, in every phase", start: 0.02 },
  { key: "max_abs_cm", name: "Maximum |cm|", text: "About the quarter chord, in every phase", start: 0.1 },
  { key: "max_abs_alpha_deg", name: "Maximum |angle of attack|", text: "At the target cl, in every phase", unit: "°", start: 10 },
  { key: "min_confidence", name: "Minimum solver confidence", text: "How likely XFOIL is to converge. It does not measure accuracy", unit: "%", factor: 100, start: 0.9 },
];

function Requirements() {
  const app = useApp(),
    { project, update, catalog } = app,
    { policy } = project,
    constraints: Constraints = policy.constraints ?? {},
    set = (part: Partial<RankingPolicy>) => update({ policy: { ...policy, ...part } });
  return (
    <div className="split">
      <section className="panel" aria-label="Limits">
        <h2>Limits a section must meet</h2>
        <p className="hint">A section that fails one limit in one phase is rejected. A good score elsewhere cannot make up for it.</p>
        <div className="limits">
          {LIMITS.map((limit) => {
            const value = constraints[limit.key] ?? null;
            return (
              <div key={limit.key} className="limit">
                <Check
                  label={
                    <>
                      <strong>{limit.name}</strong>
                      <small>{limit.text}</small>
                    </>
                  }
                  checked={value !== null}
                  onChange={(on) => {
                    const { [limit.key]: _, ...rest } = constraints;
                    set({ constraints: on ? { ...constraints, [limit.key]: limit.start } : rest });
                  }}
                />
                {value !== null && (
                  <NumberField
                    label={<span className="sr">{limit.name}</span>}
                    value={value}
                    unit={limit.unit}
                    factor={limit.factor}
                    onChange={(v) => set({ constraints: { ...constraints, [limit.key]: v } })}
                  />
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div className="stack">
        <section className="panel" aria-label="Candidates">
          <h2>Candidate sections</h2>
          <p>
            {project.candidateIds.length} of {catalog.audit.geometry_count} library sections are candidates.{" "}
            {catalog.audit.review_required_count > 0 && `${catalog.audit.review_required_count} needs review and cannot be ranked.`}
          </p>
          <div className="row">
            <Button onClick={() => app.go("library")}>Choose in the library</Button>
          </div>
        </section>
        <section className="panel" aria-label="Solver conditions for ranking">
          <h2>Solver conditions</h2>
          <div className="grid2">
            <NumberField label="Lowest angle searched" unit="°" value={policy.alpha_min_deg} onChange={(v) => set({ alpha_min_deg: v })} />
            <NumberField label="Highest angle searched" unit="°" value={policy.alpha_max_deg} onChange={(v) => set({ alpha_max_deg: v })} />
            <NumberField label="Angle step" unit="°" value={policy.alpha_step_deg} onChange={(v) => set({ alpha_step_deg: v })} />
            <NumberField label="Largest cl mismatch" value={policy.cl_tolerance ?? 0.002} onChange={(v) => set({ cl_tolerance: v })} />
            <NumberField label="Ncrit" value={policy.n_crit ?? 9} hint="9 is average wind-tunnel air" onChange={(v) => set({ n_crit: v })} />
            <span />
            <NumberField label="Trip, upper surface" unit="x/c" value={policy.xtr_upper ?? 1} hint="1 leaves transition free" onChange={(v) => set({ xtr_upper: v })} />
            <NumberField label="Trip, lower surface" unit="x/c" value={policy.xtr_lower ?? 1} onChange={(v) => set({ xtr_lower: v })} />
          </div>
          <Check
            label="Accept low-confidence predictions"
            checked={policy.allow_low_confidence ?? false}
            onChange={(on) => set({ allow_low_confidence: on })}
          />
        </section>
      </div>
    </div>
  );
}

export const METRICS: Record<Metric, { name: string; better: string; factor?: number; unit?: string; digits: number; start: [number, number] }> = {
  cd: { name: "Section drag, cd", better: "lower", digits: 5, start: [0.006, 0.03] },
  cl_over_cd: { name: "Section L/D", better: "higher", digits: 1, start: [100, 40] },
  abs_cm: { name: "Pitching moment, |cm|", better: "lower", digits: 4, start: [0.01, 0.15] },
  abs_alpha_deg: { name: "Angle of attack, |α|", better: "lower", unit: "°", digits: 2, start: [2, 10] },
  thickness_ratio: { name: "Thickness", better: "either way", unit: "% c", factor: 100, digits: 1, start: [0.15, 0.08] },
};

function Scoring() {
  const app = useApp(),
    { project, update } = app,
    { policy } = project,
    share = app.rankingFresh ? app.results.ranking?.value : undefined,
    used = policy.preferences.map((p) => p.metric),
    free = (Object.keys(METRICS) as Metric[]).filter((m) => !used.includes(m)),
    clash = (m: Metric) => (m === "cd" && used.includes("cl_over_cd")) || (m === "cl_over_cd" && used.includes("cd")),
    offer = free.filter((m) => !clash(m)),
    setPreferences = (preferences: Preference[]) => update({ policy: { ...policy, preferences } }),
    file = useRef<HTMLInputElement>(null),
    [problems, setProblems] = useState<string[] | null>(null);
  async function load(chosen: File | undefined) {
    if (!chosen) return;
    try {
      const value: unknown = JSON.parse(await chosen.text()),
        found = policyProblems(value);
      setProblems(found.length ? found : null);
      if (!found.length) update({ policy: value as RankingPolicy });
    } catch {
      setProblems(["file: this is not valid JSON"]);
    }
  }
  return (
    <>
      {problems && (
        <Notice tone="bad" title="The scoring file was not imported">
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      <div className="split even">
        <section className="panel" aria-label="What counts">
          <h2>What counts</h2>
          <p className="hint">
            Each measure scores 100 at the good value and 0 at the poor value, in a straight line between them. These are your choices,
            not design standards.
          </p>
          <div className="prefs">
            {policy.preferences.map((p, i) => {
              const m = METRICS[p.metric],
                change = (part: Partial<Preference>) =>
                  setPreferences(policy.preferences.map((q, j) => (j === i ? { ...q, ...part } : q)));
              return (
                <fieldset key={p.metric}>
                  <legend>{m.name}</legend>
                  <NumberField label="Weight" value={p.weight} onChange={(weight) => change({ weight })} />
                  <NumberField label="Good" unit={m.unit} factor={m.factor} value={p.good} onChange={(good) => change({ good })} />
                  <NumberField label="Poor" unit={m.unit} factor={m.factor} value={p.bad} onChange={(bad) => change({ bad })} />
                  <div className="share">
                    <small>Share</small>
                    <span className="num">{percent(share?.normalized_metric_weights[p.metric])}</span>
                  </div>
                  <Button
                    kind="link"
                    aria-label={`Remove ${m.name}`}
                    disabled={policy.preferences.length === 1}
                    onClick={() => setPreferences(policy.preferences.filter((_, j) => j !== i))}
                  >
                    Remove
                  </Button>
                </fieldset>
              );
            })}
          </div>
          {offer.length > 0 && (
            <SelectField
              label="Add a measure"
              value=""
              options={[["", "Choose"], ...offer.map((m) => [m, METRICS[m].name] as const)]}
              hint={free.length > offer.length ? "Drag and L/D cannot both count: at a fixed cl they reward the same thing." : undefined}
              onChange={(m) => {
                if (!m) return;
                const metric = m as Metric,
                  [good, bad] = METRICS[metric].start;
                setPreferences([...policy.preferences, { metric, weight: 1, good, bad }]);
              }}
            />
          )}
        </section>
        <section className="panel" aria-label="Importance of each phase">
          <h2>Importance of each phase</h2>
          <p className="hint">A weight states your priority. It is not time, distance or fuel.</p>
          <div className="prefs">
            {project.mission.phases.map((phase) => (
              <fieldset key={phase.name}>
                <legend>{phase.name}</legend>
                <NumberField
                  label="Weight"
                  value={policy.phase_weights[phase.name] ?? 1}
                  onChange={(v) => update({ policy: { ...policy, phase_weights: { ...policy.phase_weights, [phase.name]: v } } })}
                />
                <div className="share">
                  <small>Share</small>
                  <span className="num">{percent(share?.normalized_phase_weights[phase.name])}</span>
                </div>
              </fieldset>
            ))}
          </div>
          {!share && <p className="hint">Shares appear after the engine has ranked these settings.</p>}
          <div className="row">
            <Button onClick={() => file.current!.click()}>Import scoring</Button>
            <Button onClick={() => download("ranking-policy.json", policy)}>Export scoring</Button>
          </div>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </section>
      </div>
    </>
  );
}
