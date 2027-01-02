/* Display units. Projects and engine requests always hold SI values; only what is shown changes. */
export type UnitSystem = "si" | "us";
export type Quantity = "speed" | "altitude" | "length" | "mass" | "area" | "force" | "lineLoad" | "pressure" | "density";

interface Unit {
  label: string;
  /* SI value = shown value × factor */
  factor: number;
  digits: number;
}
const METRE_PER_FOOT = 0.3048,
  KG_PER_POUND = 0.45359237,
  NEWTON_PER_LBF = 4.4482216152605;
const UNITS: Record<Quantity, Record<UnitSystem, Unit>> = {
  speed: { si: { label: "m/s", factor: 1, digits: 2 }, us: { label: "kt", factor: 1852 / 3600, digits: 2 } },
  altitude: { si: { label: "m", factor: 1, digits: 1 }, us: { label: "ft", factor: METRE_PER_FOOT, digits: 0 } },
  length: { si: { label: "m", factor: 1, digits: 4 }, us: { label: "ft", factor: METRE_PER_FOOT, digits: 4 } },
  mass: { si: { label: "kg", factor: 1, digits: 2 }, us: { label: "lb", factor: KG_PER_POUND, digits: 2 } },
  area: { si: { label: "m²", factor: 1, digits: 3 }, us: { label: "ft²", factor: METRE_PER_FOOT ** 2, digits: 3 } },
  force: { si: { label: "N", factor: 1, digits: 1 }, us: { label: "lbf", factor: NEWTON_PER_LBF, digits: 2 } },
  lineLoad: {
    si: { label: "N/m", factor: 1, digits: 2 },
    us: { label: "lbf/ft", factor: NEWTON_PER_LBF / METRE_PER_FOOT, digits: 3 },
  },
  pressure: {
    si: { label: "Pa", factor: 1, digits: 1 },
    us: { label: "lbf/ft²", factor: NEWTON_PER_LBF / METRE_PER_FOOT ** 2, digits: 2 },
  },
  density: {
    si: { label: "kg/m³", factor: 1, digits: 4 },
    us: { label: "lb/ft³", factor: KG_PER_POUND / METRE_PER_FOOT ** 3, digits: 5 },
  },
};
export const unitOf = (quantity: Quantity, system: UnitSystem) => UNITS[quantity][system];
export const toShown = (si: number, quantity: Quantity, system: UnitSystem) => si / UNITS[quantity][system].factor;
export const toSI = (shown: number, quantity: Quantity, system: UnitSystem) => shown * UNITS[quantity][system].factor;

const minus = (text: string) => text.replace("-", "−");
export function fixed(value: number | null | undefined, digits: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = value.toFixed(digits);
  return minus(Number(text) === 0 ? text.replace("-", "") : text);
}
/* Trims zeros that carry no information in an input field. */
export const plain = (value: number, digits: number) => String(Number(value.toFixed(digits)));
export const grouped = (value: number) => Math.round(value).toLocaleString("en-US");
export const percent = (fraction: number | null | undefined, digits = 1) =>
  fraction == null ? "—" : `${fixed(fraction * 100, digits)}%`;
export function bytes(value: number): string {
  if (value < 1e6) return `${Math.round(value / 1e3)} kB`;
  return `${(value / 1e6).toFixed(1)} MB`;
}
export const shown = (si: number | null | undefined, quantity: Quantity, system: UnitSystem, digits?: number) => {
  if (si == null) return "—";
  const unit = UNITS[quantity][system];
  return `${fixed(toShown(si, quantity, system), digits ?? unit.digits)} ${unit.label}`;
};
