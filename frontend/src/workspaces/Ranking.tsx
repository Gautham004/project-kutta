import { useState } from "react";
import type { Candidate, Metric, RankingResult } from "../contracts/engine";
import { useApp } from "../state";
import { METRIC_ORDER, readable } from "../text";
import { Mini, Outlines } from "../ui/figures";
import { Button, download, Facts, Notice, PageHead, Status, Tabs, TextField } from "../ui/kit";
import { fixed, percent } from "../units";
import { METRICS } from "./Mission";

const idOf = (c: Candidate) => c.geometry.airfoil_id ?? -1;
const surest = (c: Candidate) => {
  const all = c.phases.map((p) => p.prediction?.outputs.confidence).filter((v): v is number => v != null);
  return all.length ? Math.min(...all) : null;
};

export function Ranking() {
  const app = useApp(),
    stored = app.results.ranking?.value,
    running = app.pending === "ranking";
  const again = (
    <Button kind="primary" disabled={running || app.invalid > 0 || !app.project.candidateIds.length} onClick={() => void app.rank()}>
      {running ? "Ranking sections" : stored ? "Rank again" : "Rank airfoils"}
    </Button>
  );
  if (!stored || !app.rankingFresh)
    return (
      <>
        <PageHead title="Ranking" actions={again} />
        <Notice
          tone="warn"
          title={stored ? "This ranking is out of date" : "Nothing has been ranked yet"}
          actions={<Button onClick={() => app.go("mission")}>Go to Mission</Button>}
        >
          {stored
            ? "The mission, scoring or candidates have changed. Old scores are hidden, because they answer a different question."
            : "Set the flight phases, limits and scoring, then rank the candidate sections."}
        </Notice>
      </>
    );
  return <Result result={stored} again={again} />;
}

function Result({ result, again }: { result: RankingResult; again: React.ReactNode }) {
  const app = useApp(),
    candidates = result.candidates as unknown as Candidate[],
    eligible = candidates.filter((c) => c.status === "ELIGIBLE"),
    rejected = candidates.filter((c) => c.status === "REJECTED"),
    focused = candidates.find((c) => idOf(c) === app.focus),
    [view, setView] = useState<"eligible" | "rejected">(
      focused?.status === "REJECTED" || !eligible.length ? "rejected" : "eligible",
    ),
    [search, setSearch] = useState(""),
    group = view === "eligible" ? eligible : rejected,
    list = group.filter((c) => c.geometry.name.toLowerCase().includes(search.trim().toLowerCase())),
    shown = list.find((c) => c === focused) ?? list[0],
    sections = new Map(app.catalog.sections.map((s) => [s.airfoil_id, s]));
  return (
    <>
      <PageHead
        title="Ranking"
        actions={
          <>
            <Button onClick={() => download("ranking-result.json", result)}>Export result</Button>
            {again}
          </>
        }
      >
        Predicted two-dimensional sections, scored for this mission and these preferences only.
      </PageHead>
      {result.status === "INVALID_MISSION" && (
        <Notice
          tone="bad"
          title="The engine refused to rank this mission"
          actions={<Button onClick={() => app.go("mission")}>Fix the flight phases</Button>}
        >
          <ul>
            {result.mission_issues.map((issue) => (
              <li key={issue.phase + issue.code}>
                <strong>{issue.phase}:</strong> {issue.reason && readable(issue.reason)}
              </li>
            ))}
          </ul>
          A phase is never left out without telling you, so no section was compared.
        </Notice>
      )}
      {result.status === "NO_ELIGIBLE_CANDIDATES" && (
        <Notice tone="warn" title="No section meets every limit" actions={<Button onClick={() => app.go("mission")}>Change the limits</Button>}>
          The reasons below show which limits remove the most sections.
        </Notice>
      )}
      <dl className="summary">
        <div>
          <dt>Candidates</dt>
          <dd>{result.candidate_count}</dd>
        </div>
        <div>
          <dt>Eligible</dt>
          <dd>{result.eligible_count}</dd>
        </div>
        <div>
          <dt>Rejected</dt>
          <dd>{rejected.length}</dd>
        </div>
        <div>
          <dt>Predictions from</dt>
          <dd>{result.cached_dataset ? "Local dataset (experimental)" : `${result.solver.name}, ${result.solver.model}`}</dd>
        </div>
        <div>
          <dt>Phase weights</dt>
          <dd>
            {Object.entries(result.normalized_phase_weights)
              .map(([name, w]) => `${name} ${percent(w, 0)}`)
              .join(", ")}
          </dd>
        </div>
      </dl>
      {candidates.length > 0 && (
        <div className="split master">
          <div className="panel flush">
            <div className="pad stack" style={{ gap: 10 }}>
              <Tabs
                label="Which sections"
                value={view}
                onChange={setView}
                options={[
                  ["eligible", `Eligible ${eligible.length}`],
                  ["rejected", `Rejected ${rejected.length}`],
                ]}
              />
              <TextField label="Search by name" value={search} onChange={setSearch} />
            </div>
            <ol className="ranks scroll-y">
              {list.map((c) => (
                <li key={c.geometry.geometry_id}>
                  <button type="button" aria-current={c === shown || undefined} onClick={() => app.setFocus(idOf(c))}>
                    <span className="num">{c.rank ?? "–"}</span>
                    <Mini section={sections.get(idOf(c))} width={62} />
                    <strong>{c.geometry.name}</strong>
                    {c.score !== null && <span className="num">{fixed(c.score, 1)}</span>}
                    {c.score !== null ? (
                      <span className="meter" aria-hidden="true">
                        <i style={{ width: `${c.score}%` }} />
                      </span>
                    ) : (
                      <span className="why">
                        {readable(c.reasons[0] ?? "")}
                        {c.reasons.length > 1 && `, and ${c.reasons.length - 1} more`}
                      </span>
                    )}
                  </button>
                </li>
              ))}
              {!list.length && <li className="empty">{search ? "No section matches." : "None."}</li>}
            </ol>
          </div>
          {shown && <Detail key={shown.geometry.geometry_id} candidate={shown} eligible={eligible.length} result={result} />}
        </div>
      )}
      <details className="panel">
        <summary>What this ranking does not tell you</summary>
        <ul className="stack" style={{ gap: 6 }}>
          {result.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

function Detail({ candidate: c, eligible, result }: { candidate: Candidate; eligible: number; result: RankingResult }) {
  const app = useApp(),
    [tab, setTab] = useState<"scores" | "predictions" | "search">(c.score !== null ? "scores" : "predictions"),
    id = idOf(c),
    section = app.catalog.sections.find((s) => s.airfoil_id === id),
    compared = app.project.compare.includes(id),
    full = !compared && !app.project.compare.includes(null),
    low = surest(c),
    threshold = app.solver.capabilities.low_confidence_threshold;
  return (
    <section className="panel" aria-label={c.geometry.name}>
      <div className="title-row">
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 500 }}>{c.geometry.name}</h2>
          <p className="hint">{c.rank ? `Rank ${c.rank} of ${eligible}, score ${fixed(c.score, 1)} of 100` : "Rejected, so it has no score"}</p>
        </div>
        <div className="row">
          <Button disabled={full} onClick={() => app.toggleCompare(id)}>
            {compared ? "Remove from comparison" : full ? "Comparison is full" : "Compare"}
          </Button>
          <Button onClick={() => app.go("workbench", { airfoil: id })}>Open in Workbench</Button>
          <Button onClick={() => app.go("library", { airfoil: id })}>Show in library</Button>
        </div>
      </div>
      {c.reasons.length > 0 && (
        <Notice tone="bad" title="Why it was rejected">
          <ul>
            {c.reasons.map((r) => (
              <li key={r}>{readable(r)}</li>
            ))}
          </ul>
        </Notice>
      )}
      {section && <Outlines sections={[{ section, slot: 0 }]} filled height={170} label={`Outline of ${c.geometry.name}`} />}
      <Facts
        wide
        items={[
          ["Phases that reach the target cl", percent(c.target_coverage, 0)],
          ["Phases that meet every limit", percent(c.constraint_coverage, 0)],
          ["Thickness", percent(c.thickness_ratio)],
          [
            "Lowest solver confidence",
            low === null ? "No prediction" : <Confidence key="c" value={low} threshold={threshold} />,
          ],
        ]}
      />
      {c.phases.length === 0 ? (
        <p>Its thickness is outside the limits, so the engine made no aerodynamic prediction.</p>
      ) : (
        <>
          <Tabs
            label="Details"
            value={tab}
            onChange={setTab}
            options={[
              ...(c.score !== null ? [["scores", "Score by phase"] as const] : []),
              ["predictions", "Predictions"],
              ["search", "Lift search"],
            ]}
          />
          {tab === "scores" && <Scores candidate={c} result={result} />}
          {tab === "predictions" && <Predictions candidate={c} threshold={threshold} />}
          {tab === "search" && <Search candidate={c} />}
        </>
      )}
    </section>
  );
}

export function Confidence({ value, threshold }: { value: number | null | undefined; threshold: number }) {
  if (value == null) return <>—</>;
  return <Status tone={value >= threshold ? "good" : "warn"}>{percent(value)}</Status>;
}

function Scores({ candidate: c, result }: { candidate: Candidate; result: RankingResult }) {
  const metrics = METRIC_ORDER.filter((m) => m in result.normalized_metric_weights);
  return (
    <>
      <div className="scroll-x">
        <table className="table score">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              {c.phases.map((p) => (
                <th key={p.name} scope="col" className="n">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map((m: Metric) => (
              <tr key={m}>
                <th scope="row">
                  {METRICS[m].name}
                  <small style={{ display: "block", fontWeight: 400 }} className="hint">
                    {percent(result.normalized_metric_weights[m])} of each phase
                  </small>
                </th>
                {c.phases.map((p) => {
                  const part = p.preferences.find((q) => q.metric === m);
                  return (
                    <td key={p.name} className="n">
                      {fixed(part?.contribution, 1)}
                      <small>
                        {part && fixed(part.value * (METRICS[m].factor ?? 1), METRICS[m].digits)}
                        {METRICS[m].unit}
                      </small>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Phase score, of 100</th>
              {c.phases.map((p) => (
                <td key={p.name} className="n">
                  {fixed(p.score, 1)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Adds to the mission score</th>
              {c.phases.map((p) => (
                <td key={p.name} className="n">
                  {fixed(p.weighted_contribution, 1)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="hint">Large numbers are points. Small numbers are the predicted or measured value behind them. All come from the engine.</p>
    </>
  );
}

function Predictions({ candidate: c, threshold }: { candidate: Candidate; threshold: number }) {
  const rows: [string, (p: Candidate["phases"][number]) => React.ReactNode][] = [
    ["Target cl", (p) => fixed(p.target_cl, 4)],
    ["Predicted cl", (p) => fixed(p.prediction?.outputs.cl, 4)],
    ["Angle of attack", (p) => (p.prediction ? `${fixed(p.prediction.conditions.alpha_deg, 2)}°` : "—")],
    ["cd", (p) => fixed(p.prediction?.outputs.cd, 5)],
    ["L/D", (p) => fixed(p.prediction?.outputs.cl_over_cd, 1)],
    ["cm, quarter chord", (p) => fixed(p.prediction?.outputs.cm, 4)],
    ["Transition, upper", (p) => (p.prediction ? `${fixed(p.prediction.outputs.transition_upper, 2)} c` : "—")],
    ["Transition, lower", (p) => (p.prediction ? `${fixed(p.prediction.outputs.transition_lower, 2)} c` : "—")],
    ["Solver confidence", (p) => <Confidence value={p.prediction?.outputs.confidence} threshold={threshold} />],
  ];
  const warnings = new Map(c.phases.flatMap((p) => p.prediction?.warnings ?? []).map((w) => [w.code, w.message]));
  const words = { TARGET_MET: ["good", "Meets all limits"], MISSING_COVERAGE: ["bad", "No usable point"], REJECTED_CONSTRAINTS: ["bad", "Breaks a limit"] } as const;
  return (
    <>
      <div className="scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">At the target cl</th>
              {c.phases.map((p) => (
                <th key={p.name} scope="col" className="n">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, show]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {c.phases.map((p) => (
                  <td key={p.name} className="n">
                    {show(p)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Result</th>
              {c.phases.map((p) => (
                <td key={p.name} className="n">
                  <Status tone={words[p.status][0]}>{words[p.status][1]}</Status>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {[...warnings.values()].map((text) => (
        <Notice key={text} tone="warn">
          {readable(text)}.
        </Notice>
      ))}
      <p className="hint">
        Confidence says how likely XFOIL would be to converge here. It is not accuracy: 98% does not mean within 2% of a wind tunnel.
      </p>
    </>
  );
}

function Search({ candidate: c }: { candidate: Candidate }) {
  return (
    <>
      <div className="scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Phase</th>
              <th scope="col" className="n">
                Angles tried
              </th>
              <th scope="col">Outcomes</th>
              <th scope="col" className="n">
                Extra solver calls
              </th>
              <th scope="col" className="n">
                cl mismatch
              </th>
              <th scope="col">Stopped because</th>
            </tr>
          </thead>
          <tbody>
            {c.phases.map((p) => (
              <tr key={p.name}>
                <th scope="row">{p.name}</th>
                <td className="n">{p.evidence.requested_grid_points ?? "—"}</td>
                <td className="wrap-cell">
                  {Object.entries(p.evidence.status_counts ?? {})
                    .map(([status, n]) => `${n} ${status === "SUCCESS" ? "usable" : readable(status).toLowerCase()}`)
                    .join(", ")}
                </td>
                <td className="n">{p.evidence.refinement_calls ?? "—"}</td>
                <td className="n">{fixed(p.cl_error, 5)}</td>
                <td className="wrap-cell">
                  {p.evidence.reason
                    ? `${readable(p.evidence.reason)}${p.evidence.stopped_at ? `, at α ${fixed(p.evidence.stopped_at.alpha_deg, 1)}°` : ""}`
                    : "Target reached"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        The engine raises the angle step by step, stays on the first rising part of the lift curve and then asks the solver for the exact
        target. It never interpolates coefficients. This is a screening rule and not a stall margin.
      </p>
    </>
  );
}
