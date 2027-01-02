import { useRef, useState } from "react";
import { fromFile, toFile } from "../project-file";
import { missionKey, rankingKey, useApp } from "../state";
import { Button, Dialog, download, Facts, Notice, PageHead, SelectField, Status, TextField } from "../ui/kit";
import { METRICS } from "./Mission";

export function Projects() {
  const app = useApp(),
    { project, projects, catalog } = app,
    file = useRef<HTMLInputElement>(null),
    [problems, setProblems] = useState<string[] | null>(null),
    [missing, setMissing] = useState(0),
    [creating, setCreating] = useState(false);
  async function load(chosen: File | undefined) {
    if (!chosen) return;
    setProblems(null);
    setMissing(0);
    let value: unknown;
    try {
      value = JSON.parse(await chosen.text());
    } catch {
      return setProblems(["This is not valid JSON."]);
    }
    const opened = fromFile(value, catalog.audit.records);
    if ("problems" in opened) return setProblems(opened.problems);
    app.addProject(opened.project);
    setMissing(opened.missing);
  }
  const { mission, ranking } = app.results,
    fresh = (has: boolean, same: boolean, yes: string) =>
      !has ? <Status tone="plain">Not run</Status> : same ? <Status tone="good">{yes}</Status> : <Status tone="warn">Out of date</Status>;
  return (
    <>
      <PageHead
        title="Projects"
        actions={
          <>
            <Button onClick={() => file.current!.click()}>Open a file</Button>
            <Button kind="primary" onClick={() => setCreating(true)}>
              New project
            </Button>
          </>
        }
      >
        A project keeps your mission, limits, scoring and chosen sections together. It stays on this computer.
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
      {problems && (
        <Notice
          tone="bad"
          title="The project was not opened"
          actions={
            <Button kind="link" onClick={() => setProblems(null)}>
              Dismiss
            </Button>
          }
        >
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      {missing > 0 && (
        <Notice tone="warn" title={`${missing} sections are missing from your library`}>
          They were left out of the candidates. Import them, then add them again.
        </Notice>
      )}
      <div className="split">
        <section className="panel flush" aria-label="All projects">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col" className="n">
                  Phases
                </th>
                <th scope="col" className="n">
                  Candidates
                </th>
                <th scope="col">State</th>
                <th scope="col">
                  <span className="sr">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => {
                const open = p.id === project.id;
                return (
                  <tr key={p.id}>
                    <th scope="row">
                      {p.name}
                      <p className="hint" style={{ fontWeight: 400 }}>
                        {p.about}
                      </p>
                    </th>
                    <td className="n">{(open ? project : p).mission.phases.length}</td>
                    <td className="n">{(open ? project : p).candidateIds.length}</td>
                    <td>{open ? app.dirty ? <Status tone="warn">Open, unsaved</Status> : <Status tone="good">Open</Status> : p.sample ? "Sample" : "This session"}</td>
                    <td>
                      <Button disabled={open} onClick={() => app.openProject(p.id)}>
                        Open
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="hint pad">
            Prototype: projects last until you close the window. Export a file to keep one. The connected app would store them through the
            engine.
          </p>
        </section>
        <section className="panel" aria-label="Open project">
          <h2>{project.name}</h2>
          <TextField
            label="Project name"
            value={project.name}
            error={project.name.trim() ? undefined : "Enter a name"}
            onChange={(name) => app.update({ name })}
          />
          <Facts
            items={[
              ["Mission", project.mission.phases.map((p) => p.name).join(", ")],
              ["Scored on", project.policy.preferences.map((p) => METRICS[p.metric].name.toLowerCase()).join("; ")],
              ["Candidates", `${project.candidateIds.length} sections`],
              ["Conditions", fresh(!!mission, mission?.key === missionKey(project), "Calculated")],
              ["Ranking", fresh(!!ranking, ranking?.key === rankingKey(project), "Up to date")],
            ]}
          />
          <div className="row">
            <Button disabled={!app.dirty || !project.name.trim()} onClick={app.saveProject}>
              Save
            </Button>
            <Button
              disabled={!project.name.trim()}
              onClick={() =>
                download(
                  `${project.name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}.kutta.json`,
                  toFile(project, catalog.audit.records),
                )
              }
            >
              Export project
            </Button>
          </div>
          <p className="hint">The file holds your inputs and choices. Results are left out, because the engine can produce them again.</p>
        </section>
      </div>
      {creating && <NewProject onClose={() => setCreating(false)} />}
    </>
  );
}

function NewProject({ onClose }: { onClose: () => void }) {
  const app = useApp(),
    [name, setName] = useState(""),
    [from, setFrom] = useState(app.project.id);
  return (
    <Dialog title="New project" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const source = from === app.project.id ? app.project : app.projects.find((p) => p.id === from)!,
            { id: _, sample: __, ...copy } = structuredClone(source);
          app.addProject({ ...copy, name: name.trim(), about: `Started from ${source.name}` });
          onClose();
        }}
      >
        <TextField label="Name" value={name} onChange={setName} />
        <SelectField
          label="Start from"
          value={from}
          hint="Copies the mission, limits, scoring and candidates"
          options={app.projects.map((p) => [p.id, p.name] as const)}
          onChange={setFrom}
        />
        <footer className="row end">
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" type="submit" disabled={!name.trim()}>
            Create project
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
