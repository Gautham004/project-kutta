/* Checks files against the shared schemas in /schemas before they enter a project. Physical ranges and
 * cross-field rules stay with the engine. */
import Ajv2020, { type ErrorObject } from "ajv/dist/2020";
import missionSchema from "../../../schemas/mission-v1.schema.json";
import policySchema from "../../../schemas/ranking-policy-v1.schema.json";
import type { MissionInput, RankingPolicy } from "../contracts/engine";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const mission = ajv.compile<MissionInput>(missionSchema);
const policy = ajv.compile<RankingPolicy>(policySchema);

const words = (errors: ErrorObject[] | null | undefined): string[] => {
  const all = (errors ?? []).filter((e) => e.keyword !== "oneOf" && e.keyword !== "const");
  const text = (all.length ? all : (errors ?? [])).map((e) => {
    const extra = e.params as Record<string, string>;
    const at = e.instancePath.slice(1).replaceAll("/", ".") || "file";
    if (e.keyword === "additionalProperties") return `${at}: unknown field ${extra.additionalProperty}`;
    return `${at}: ${e.message}`;
  });
  return [...new Set(text)].slice(0, 6);
};
export const missionProblems = (value: unknown) => (mission(value) ? [] : words(mission.errors));
export const policyProblems = (value: unknown) => (policy(value) ? [] : words(policy.errors));
