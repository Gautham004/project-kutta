import type { Metric } from "./contracts/engine";

/* Engine messages are shown in full. Only field names are replaced with the words used on screen. */
const WORDS: [RegExp, string][] = [
  [/thickness_ratio/g, "thickness"],
  [/cl_over_cd/g, "L/D"],
  [/abs_cm/g, "|cm|"],
  [/abs_alpha_deg/g, "|α|"],
  [/LOW_CONFIDENCE/g, "low-confidence"],
  [/UNSUPPORTED_CONDITION/g, "unsupported"],
  [/=(\d+\.\d{5})\d+/g, "=$1"],
];
export function readable(message: string): string {
  const text = WORDS.reduce((t, [find, word]) => t.replace(find, word), message);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
export const METRIC_ORDER: Metric[] = ["cd", "cl_over_cd", "abs_cm", "abs_alpha_deg", "thickness_ratio"];
