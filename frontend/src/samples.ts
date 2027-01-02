/* The sample projects. Each one is a mission, a scoring policy and a candidate list whose real engine
 * output is in src/fixtures. */
import type { RecordedEngine, StudyId } from "./engine/recorded";
import { STUDY_IDS } from "./engine/recorded";
import { COMPARE_SLOTS, type Project } from "./state";

const SAMPLES: Record<StudyId, [name: string, about: string]> = {
  uav: ["12 kg UAV", "The repository’s own example mission and scoring policy, from verification/fixtures."],
  ga: ["Light aircraft, clean phases", "The general aviation example from the project website."],
  strict: ["12 kg UAV, strict limits", "The same mission with limits that no section meets."],
  problem: ["Input problems", "Flight phases that the engine refuses, to show how errors look."],
};

export async function initialProjects(engine: RecordedEngine): Promise<Project[]> {
  const { sections } = await engine.catalog();
  return Promise.all(
    STUDY_IDS.map(async (id) => {
      const study = await engine.study(id),
        best = study.ranking_result.candidates.filter((c) => c.rank).slice(0, COMPARE_SLOTS),
        idOf = (name: string) => sections.find((s) => s.aliases.includes(name))?.airfoil_id ?? null;
      return {
        id,
        sample: id,
        name: SAMPLES[id][0],
        about: SAMPLES[id][1],
        mission: study.mission_input,
        policy: study.policy_input,
        candidateIds: study.candidate_airfoil_ids,
        compare: Array.from({ length: COMPARE_SLOTS }, (_, k) => (best[k] ? idOf(String(best[k].geometry.name)) : null)),
      };
    }),
  );
}
