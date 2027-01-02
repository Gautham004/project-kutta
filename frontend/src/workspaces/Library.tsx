import { useMemo, useState } from "react";
import type { CatalogRecord } from "../contracts/engine";
import { COMPARE_SLOTS, useApp } from "../state";
import { Mini, Outlines } from "../ui/figures";
import { Button, Check, Dialog, Facts, Field, Hash, Notice, PageHead, SelectField, Status, Tabs, TextField } from "../ui/kit";
import { percent } from "../units";

type Sort = "name" | "thickness" | "camber";
const ORIGINS: Record<string, string> = {
  "analytical-naca": "NACA equations",
  "local-directory": "Your files",
};
const originOf = (r: CatalogRecord) => [...new Set(r.source_records.map((s) => ORIGINS[s.provider_id] ?? s.provider_id))];
/* The name that reads best first: generated designations before file titles. */
export const nameOf = (r: CatalogRecord) => r.aliases[0] ?? r.geometry_id.slice(0, 12);

export function Library() {
  const app = useApp(),
    { catalog, project, update } = app,
    [search, setSearch] = useState(""),
    [least, setLeast] = useState(""),
    [most, setMost] = useState(""),
    [ready, setReady] = useState<"all" | "ready" | "review">("all"),
    [origin, setOrigin] = useState("all"),
    [sort, setSort] = useState<Sort>("name"),
    [importing, setImporting] = useState(false);
  const geometry = useMemo(() => new Map(catalog.sections.map((s) => [s.airfoil_id, s])), [catalog]);
  const limit = (text: string) => (text.trim() && Number.isFinite(Number(text)) ? Number(text) / 100 : null),
    low = limit(least),
    high = limit(most);
  const rows = catalog.audit.records
    .filter((r) => {
      const t = r.geometry_metrics.max_thickness ?? 0;
      return (
        r.aliases.some((a) => a.toLowerCase().includes(search.trim().toLowerCase())) &&
        (low === null || t >= low - 5e-4) &&
        (high === null || t <= high + 5e-4) &&
        (ready === "all" || r.local_geometry_ready === (ready === "ready")) &&
        (origin === "all" || r.source_records.some((s) => s.provider_id === origin))
      );
    })
    .sort((a, b) => {
      const by = (r: CatalogRecord) =>
        sort === "thickness" ? (r.geometry_metrics.max_thickness ?? 0) : sort === "camber" ? (r.geometry_metrics.max_camber ?? 0) : 0;
      return by(a) - by(b) || nameOf(a).localeCompare(nameOf(b), "en", { numeric: true });
    });
  const focused = rows.find((r) => r.airfoil_id === app.focus) ?? rows[0],
    chosen = new Set(project.candidateIds),
    usable = rows.filter((r) => r.local_geometry_ready).map((r) => r.airfoil_id),
    allIn = usable.length > 0 && usable.every((id) => chosen.has(id));
  const setCandidates = (ids: Iterable<number>) => update({ candidateIds: [...new Set(ids)].sort((a, b) => a - b) });
  return (
    <>
      <PageHead
        title="Airfoil Library"
        actions={
          <>
            <Button onClick={() => app.go("datasets")}>Check the catalog</Button>
            <Button kind="primary" onClick={() => setImporting(true)}>
              Import airfoils
            </Button>
          </>
        }
      >
        {catalog.audit.geometry_count} sections stored on this computer. {project.candidateIds.length} are candidates in this project.
      </PageHead>
      <div className="filters">
        <TextField label="Search by name" value={search} onChange={setSearch} />
        <Field label="Maximum thickness, % of chord">
          {({ id }) => (
            <div className="range">
              <input id={id} inputMode="decimal" placeholder="from" value={least} onChange={(e) => setLeast(e.target.value)} />
              <input aria-label="Maximum thickness, upper end" inputMode="decimal" placeholder="to" value={most} onChange={(e) => setMost(e.target.value)} />
            </div>
          )}
        </Field>
        <SelectField
          label="Geometry check"
          value={ready}
          onChange={setReady}
          options={[
            ["all", "Any"],
            ["ready", "Ready"],
            ["review", "Needs review"],
          ]}
        />
        <SelectField
          label="Origin"
          value={origin}
          onChange={setOrigin}
          options={[["all", "Any"], ...Object.keys(catalog.audit.provider_source_counts).map((p) => [p, ORIGINS[p] ?? p] as const)]}
        />
        <SelectField
          label="Sort by"
          value={sort}
          onChange={setSort}
          options={[
            ["name", "Name"],
            ["thickness", "Thickness"],
            ["camber", "Camber"],
          ]}
        />
      </div>
      <div className="split list-first">
        <div className="panel flush">
          <div className="scroll-y" tabIndex={0} role="region" aria-label="Sections">
            <table className="table pick">
              <thead>
                <tr>
                  <th scope="col">
                    <Check
                      hideLabel
                      label="Use all shown sections as candidates"
                      checked={allIn}
                      disabled={!usable.length}
                      onChange={(on) =>
                        setCandidates(on ? [...project.candidateIds, ...usable] : project.candidateIds.filter((id) => !usable.includes(id)))
                      }
                    />
                  </th>
                  <th scope="col">Section</th>
                  <th scope="col" className="n">
                    Thickness
                  </th>
                  <th scope="col" className="n">
                    Camber
                  </th>
                  <th scope="col">Origin</th>
                  <th scope="col">Geometry</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.airfoil_id} aria-selected={r === focused} onClick={() => app.setFocus(r.airfoil_id)}>
                    <td onClick={(e) => e.stopPropagation()}>
                      <Check
                        hideLabel
                        label={`Use ${nameOf(r)} as a candidate`}
                        checked={chosen.has(r.airfoil_id)}
                        disabled={!r.local_geometry_ready}
                        onChange={(on) =>
                          setCandidates(on ? [...project.candidateIds, r.airfoil_id] : project.candidateIds.filter((id) => id !== r.airfoil_id))
                        }
                      />
                    </td>
                    <th scope="row">
                      <button type="button" className="with-mini" onClick={() => app.setFocus(r.airfoil_id)}>
                        <Mini section={geometry.get(r.airfoil_id)} width={74} />
                        {nameOf(r)}
                      </button>
                    </th>
                    <td className="n">{percent(r.geometry_metrics.max_thickness)}</td>
                    <td className="n">{percent(r.geometry_metrics.max_camber)}</td>
                    <td>{originOf(r).join(", ")}</td>
                    <td>
                      <Status tone={r.local_geometry_ready ? "good" : "bad"}>{r.local_geometry_ready ? "Ready" : "Review"}</Status>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="empty">No section matches these filters.</p>}
          </div>
          <p className="hint pad">
            {rows.length} shown. Ticked sections are ranked. Ready means the outline and its source file agree. It says nothing about
            aerodynamic accuracy.
          </p>
        </div>
        {focused && <Inspector record={focused} />}
      </div>
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

function Inspector({ record }: { record: CatalogRecord }) {
  const app = useApp(),
    section = app.catalog.sections.find((s) => s.airfoil_id === record.airfoil_id)!,
    m = record.geometry_metrics,
    compared = app.project.compare.includes(record.airfoil_id),
    full = !compared && !app.project.compare.includes(null);
  return (
    <section className="panel" aria-label={`Details of ${nameOf(record)}`}>
      <div className="title-row">
        <div>
          <h2>{nameOf(record)}</h2>
          {record.aliases.length > 1 && <p className="hint">Also stored as {record.aliases.slice(1).join(", ")}</p>}
        </div>
        <div className="row">
          <Button disabled={full} onClick={() => app.toggleCompare(record.airfoil_id)}>
            {compared ? "Remove from comparison" : full ? `Comparison is full (${COMPARE_SLOTS})` : "Compare"}
          </Button>
          <Button disabled={!record.local_geometry_ready} onClick={() => app.go("workbench", { airfoil: record.airfoil_id })}>
            Open in Workbench
          </Button>
        </div>
      </div>
      {!record.local_geometry_ready && (
        <Notice tone="bad" title="Needs review before it can be analyzed">
          <ul>
            {record.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Outlines sections={[{ section, slot: 0 }]} filled height={190} label={`Outline of ${nameOf(record)}`} />
      <Facts
        wide
        items={[
          ["Maximum thickness", `${percent(m.max_thickness, 2)} at ${percent(m.max_thickness_x, 0)} c`],
          ["Maximum camber", m.max_camber ? `${percent(m.max_camber, 2)} at ${percent(m.max_camber_x, 0)} c` : "None, symmetric"],
          ["Points", `${section.points_per_side.join(" upper, ")} lower`],
          ["Contour check", record.contour_status === "validated" ? "Passed" : record.contour_status],
          ["Geometry ID", <Hash key="g" value={record.geometry_id} />],
          ["Contour SHA-256", <Hash key="c" value={record.contour_sha256} />],
        ]}
      />
      <h3>Where it comes from</h3>
      <div className="sources">
        {record.source_records.map((s) => (
          <div key={s.source_id}>
            <div className="title-row">
              <strong>{s.filename ?? "No file name"}</strong>
              <Status tone={s.status === "VERIFIED" ? "good" : s.status === "MISMATCH" ? "bad" : "warn"}>
                {s.status === "VERIFIED" ? "Source verified" : s.status === "MISMATCH" ? "Does not match" : "Cannot be verified"}
              </Status>
            </div>
            {s.reason && <p className="wrong">{s.reason}</p>}
            <Facts
              items={[
                ["Provider", ORIGINS[s.provider_id] ?? s.provider_id],
                ["Attribution", s.attribution ?? "Not stated"],
                ["License", s.license ?? "Not stated"],
                ["Reference", s.reference ?? "Not stated"],
                ["File SHA-256", <Hash key="f" value={s.file_sha256} />],
              ]}
            />
          </div>
        ))}
      </div>
      <p className="hint">Permission to redistribute has not been determined for any record.</p>
    </section>
  );
}

type Way = "folder" | "file" | "zip" | "uiuc" | "naca";
const WAYS: Record<Way, { name: string; text: string }> = {
  folder: { name: "Folder", text: "Every .dat file in a folder on this computer." },
  file: { name: "DAT file", text: "One Selig or Lednicer coordinate file." },
  zip: { name: "ZIP archive", text: "Files are read in memory and never unpacked to disk." },
  uiuc: { name: "UIUC archive", text: "The coordinate archive you downloaded yourself. Its redistribution terms are unverified, so it stays on this computer." },
  naca: { name: "NACA 4-digit", text: "Generated from the published equations. No file is needed." },
};

function ImportDialog({ onClose }: { onClose: () => void }) {
  const { catalog } = useApp(),
    [way, setWay] = useState<Way>("folder"),
    [checked, setChecked] = useState(false),
    [designation, setDesignation] = useState("2412"),
    [attribution, setAttribution] = useState("Example user, sample data"),
    [license, setLicense] = useState(""),
    report = checked ? catalog.importPreview : null;
  return (
    <Dialog title="Import airfoils" onClose={onClose}>
      <Tabs
        label="Import from"
        value={way}
        onChange={(next) => {
          setWay(next);
          setChecked(false);
        }}
        options={(Object.keys(WAYS) as Way[]).map((k) => [k, WAYS[k].name] as const)}
      />
      <p>{WAYS[way].text}</p>
      {way === "naca" ? (
        <TextField label="Designation" value={designation} hint="Four digits, for example 2412" onChange={setDesignation} />
      ) : (
        <>
          <div className="grid2">
            <TextField label="Attribution" value={attribution} hint="Who made the coordinates" onChange={setAttribution} />
            <TextField label="License" value={license} hint="Leave empty if you do not know. It is stored as not stated." onChange={setLicense} />
          </div>
          <div className="row">
            <Button disabled={way !== "folder"} onClick={() => setChecked(true)}>
              {way === "folder" ? "Check the sample folder" : "Choose a file"}
            </Button>
            {way !== "folder" && <p className="hint">Only the folder import was recorded for this prototype.</p>}
          </div>
        </>
      )}
      {report && (
        <>
          <Notice tone="warn" title={`${report.accepted} of ${report.files_processed} files can be imported`}>
            {report.duplicates} matches a section you already have and only adds its name and source. {report.rejected} are refused. Nothing
            has been stored yet.
          </Notice>
          <div className="scroll-y short" tabIndex={0} role="region" aria-label="Import check">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col">Result</th>
                  <th scope="col">Reason</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item) => (
                  <tr key={item.item_index}>
                    <th scope="row">{item.original_filename}</th>
                    <td>
                      <Status tone={item.status === "rejected" ? "bad" : "good"}>
                        {item.status === "rejected" ? "Refused" : item.duplicate ? "Known section" : "New section"}
                      </Status>
                    </td>
                    <td>{item.reason ?? item.name ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <footer className="row end">
        <Button onClick={onClose}>Cancel</Button>
        <Button kind="primary" disabled title="The sample catalog already contains these files">
          Import {report ? `${report.accepted} files` : ""}
        </Button>
      </footer>
      <p className="hint">Prototype: the sample folder is already part of the recorded catalog, so importing is switched off.</p>
    </Dialog>
  );
}
