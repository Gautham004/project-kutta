import { ROUTES, useApp } from "../state";
import { Facts, Notice, PageHead, SelectField, Status } from "../ui/kit";
import { grouped, shown } from "../units";

const LIMIT_NAMES: Record<string, string> = { alpha_deg: "Angle of attack, °", reynolds: "Reynolds number", mach: "Mach number", n_crit: "Ncrit" };
const value = (v: number) => (Math.abs(v) >= 1000 ? grouped(v) : String(v).replace("-", "−"));

export function Settings() {
  const { solver, model, setModel, units, setUnits } = useApp(),
    { capabilities } = solver;
  return (
    <>
      <PageHead title="Settings">Applies to every project on this computer.</PageHead>
      <div className="split">
        <div className="stack">
          <section className="panel" aria-label="Solver">
            <div className="title-row">
              <h2>Solver</h2>
              <Status tone={solver.available ? "good" : "bad"}>{solver.available ? "Installed" : (solver.message ?? "Not installed")}</Status>
            </div>
            <div className="split even">
              <Facts
                items={[
                  ["Name", solver.name],
                  ["Version", solver.version ?? "Unknown"],
                  ["Adapter", solver.adapter_version],
                  ["Uses", Object.entries(solver.dependencies).map(([n, v]) => `${n} ${v}`).join(", ")],
                ]}
              />
              <SelectField
                label="Model size for new analyses"
                value={model}
                options={solver.models.map((m) => [m, m === solver.default_model ? `${m} (default)` : m] as const)}
                hint="Rankings from different models must not be compared with each other."
                onChange={setModel}
              />
            </div>
            <h3>Limits the engine enforces</h3>
            <div className="scroll-x">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Condition</th>
                    <th scope="col" className="n">
                      Lowest
                    </th>
                    <th scope="col" className="n">
                      Highest
                    </th>
                    <th scope="col">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(capabilities.limits).map(([key, l]) => (
                    <tr key={key}>
                      <th scope="row">{LIMIT_NAMES[key] ?? key}</th>
                      <td className="n">{value(l.minimum)}</td>
                      <td className="n">{value(l.maximum)}</td>
                      <td className="wrap-cell">{l.basis}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">{capabilities.mach_treatment}. XFOIL is planned and not available yet.</p>
          </section>
          <section className="panel" aria-label="How far to trust the predictions">
            <h2>How far to trust the predictions</h2>
            <Notice tone="warn" title="Physical validity is not established">
              The project compared this solver with wind-tunnel data twice. Neither test as a whole met the error limits set in advance.
              The reports are in docs/PHASE_6_VERIFICATION.md and docs/PHASE_6B_VERIFICATION.md.
            </Notice>
            <ul className="stack" style={{ gap: 6 }}>
              {capabilities.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </section>
        </div>
        <div className="stack">
          <section className="panel" aria-label="Units">
            <h2>Units</h2>
            <SelectField
              label="Show values in"
              value={units}
              options={[
                ["si", "SI units"],
                ["us", "US customary units"],
              ]}
              onChange={setUnits}
            />
            <Facts
              items={[
                ["Speed", shown(19, "speed", units, 1)],
                ["Altitude", shown(500, "altitude", units, 0)],
                ["Chord", shown(0.3, "length", units, 3)],
                ["Mass", shown(12, "mass", units, 1)],
                ["Wing area", shown(0.95, "area", units, 2)],
              ]}
            />
            <p className="hint">Projects and engine requests always use SI. Changing this does not change your inputs.</p>
          </section>
          <section className="panel" aria-label="Files">
            <h2>Files</h2>
            <p>Folders for projects, the catalog and datasets will be set here once the desktop shell exists.</p>
          </section>
          <section className="panel" aria-label="Keyboard">
            <h2>Keyboard</h2>
            <Facts
              items={[
                ...ROUTES.map(([, name], i) => [name, `Ctrl ${i + 1}`] as [string, string]),
                ["Move the reading line on a chart", "← →"],
              ]}
            />
          </section>
        </div>
      </div>
    </>
  );
}
