/* Drawings: section outlines and line charts. They place given points on the screen and nothing more. */
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { SectionGeometry } from "../contracts/engine";
import { fixed } from "../units";

/* Checked for color-blind separation on white. Line styles repeat the distinction. */
export const SERIES = [
  { color: "#0086B8", dash: undefined, word: "solid" },
  { color: "#D61B78", dash: "9 4", word: "dashed" },
  { color: "#7A56E0", dash: "2 4", word: "dotted" },
  { color: "#B26B00", dash: "12 4 2 4", word: "dash-dotted" },
] as const;

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null),
    [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

const contour = (s: SectionGeometry) => [...[...s.outline.upper].reverse(), ...s.outline.lower];
const path = (points: readonly (readonly [number, number])[], close = false) =>
  points.length ? `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}${close ? "Z" : ""}` : "";

/* Small outline for lists. Chord and thickness share one scale. */
export function Mini({ section, width = 84 }: { section: SectionGeometry | undefined; width?: number }) {
  if (!section) return null;
  const k = width - 4;
  return (
    <svg className="mini" width={width} height={width * 0.3} viewBox={`0 0 ${width} ${width * 0.3}`} aria-hidden="true">
      <path d={path(contour(section).map(([x, y]) => [2 + x * k, width * 0.17 - y * k]), true)} />
    </svg>
  );
}

export function Outlines({
  sections,
  height = 220,
  alpha = 0,
  filled,
  label,
}: {
  sections: { section: SectionGeometry; slot: number }[];
  height?: number;
  alpha?: number;
  filled?: boolean;
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(),
    left = 34,
    k = Math.min(width - left - 20, height * 3.2),
    x0 = left + (width - left - 20 - k) / 2,
    y0 = (height - 26) * 0.56,
    a = (alpha * Math.PI) / 180,
    at = ([x, y]: readonly [number, number]): [number, number] => {
      const dx = x - 0.25;
      return [x0 + (0.25 + dx * Math.cos(a) + y * Math.sin(a)) * k, y0 - (y * Math.cos(a) - dx * Math.sin(a)) * k];
    },
    reach = Math.floor(((height - 26) / 2 / k) * 20) / 20;
  return (
    <div ref={ref} className="plot">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {[0, 0.25, 0.5, 0.75, 1].map((x) => (
            <g key={x}>
              <line className="grid" x1={x0 + x * k} x2={x0 + x * k} y1={4} y2={height - 24} />
              <text x={x0 + x * k} y={height - 7} textAnchor="middle">
                {x}
              </text>
            </g>
          ))}
          {[-0.1, 0, 0.1].filter((y) => Math.abs(y) <= reach).map((y) => (
            <g key={y}>
              <line className={y ? "grid" : "axis"} x1={x0} x2={x0 + k} y1={y0 - y * k} y2={y0 - y * k} />
              <text x={x0 - 8} y={y0 - y * k + 4} textAnchor="end">
                {fixed(y, 1)}
              </text>
            </g>
          ))}
          {sections.map(({ section, slot }) => (
            <path
              key={section.airfoil_id}
              d={path(contour(section).map(at), true)}
              fill={filled ? "var(--section)" : "none"}
              stroke={SERIES[slot]!.color}
              strokeDasharray={SERIES[slot]!.dash}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ))}
        </svg>
      )}
      <p className="axis-name">Position along the chord, x/c. Height uses the same scale.</p>
    </div>
  );
}

export interface ChartPoint {
  x: number | null;
  y: number | null;
  /* false marks a low-confidence point */
  sure: boolean;
}
export interface ChartSeries {
  name: string;
  slot: number;
  points: ChartPoint[];
  /* A result matched by the engine, drawn as a ring. */
  ring?: { x: number; y: number } | null;
}

function ticks(low: number, high: number, count: number): number[] {
  const raw = (high - low) / count,
    power = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!,
    out: number[] = [];
  for (let v = Math.ceil(low / step - 1e-9) * step; v <= high + step * 1e-9; v += step) out.push(Number(v.toPrecision(10)));
  return out;
}

export function LineChart({
  title,
  xName,
  yName,
  series,
  xRange,
  yRange,
  xDigits = 0,
  yDigits = 1,
  height = 250,
  cursor,
  onCursor,
  level,
}: {
  title: string;
  xName: string;
  yName: string;
  series: ChartSeries[];
  xRange?: [number, number];
  yRange?: [number, number];
  xDigits?: number;
  yDigits?: number;
  height?: number;
  /* Index of the highlighted point, shared by every chart on the page. */
  cursor: number | null;
  onCursor: (index: number | null) => void;
  level?: { y: number; name: string } | null;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(),
    clip = useId();
  const all = series.flatMap((s) => s.points).filter((p) => p.x !== null && p.y !== null) as { x: number; y: number }[];
  const span = (values: number[], given?: [number, number]): [number, number] => {
    if (given) return given;
    const low = Math.min(...values),
      high = Math.max(...values),
      room = (high - low || 1) * 0.06;
    return [low - room, high + room];
  };
  const empty = all.length === 0,
    [x0, x1] = empty ? [0, 1] : span(all.map((p) => p.x), xRange),
    [y0, y1] = empty ? [0, 1] : span(all.map((p) => p.y), yRange),
    box = { left: 50, right: 24, top: 10, bottom: 26 },
    w = Math.max(10, width - box.left - box.right),
    h = height - box.top - box.bottom,
    X = (v: number) => box.left + ((v - x0) / (x1 - x0)) * w,
    Y = (v: number) => box.top + (1 - (v - y0) / (y1 - y0)) * h,
    count = series[0]?.points.length ?? 0;

  function track(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect(),
      px = e.clientX - rect.left,
      py = e.clientY - rect.top;
    let best = null as number | null,
      near = Infinity;
    const oneWay = series.every((s) => s.points.every((p, i) => !i || (p.x ?? 0) >= (s.points[i - 1]!.x ?? 0)));
    for (const s of series)
      s.points.forEach((p, i) => {
        if (p.x === null || p.y === null) return;
        const d = oneWay ? Math.abs(X(p.x) - px) : Math.hypot(X(p.x) - px, Y(p.y) - py);
        if (d < near) [near, best] = [d, i];
      });
    onCursor(best);
  }
  function keys(e: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1, PageUp: 10, PageDown: -10 }[e.key];
    if (e.key === "Escape") onCursor(null);
    if (!move) return;
    e.preventDefault();
    onCursor(Math.max(0, Math.min(count - 1, (cursor ?? Math.floor(count / 2)) + move)));
  }
  return (
    <figure className="chart">
      <figcaption>
        <strong>{title}</strong> <span>{yName}</span>
      </figcaption>
      <div ref={ref} className="plot">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={`${title}. ${yName} against ${xName} for ${series.map((s) => s.name).join(", ")}. Left and right arrows move the reading line; the values are in the table.`}
            onPointerMove={track}
            onKeyDown={keys}
          >
            <clipPath id={clip}>
              <rect x={box.left} y={box.top} width={w} height={h} />
            </clipPath>
            {ticks(y0, y1, Math.max(3, Math.round(h / 44))).map((v) => (
              <g key={v}>
                <line className={v === 0 ? "axis" : "grid"} x1={box.left} x2={box.left + w} y1={Y(v)} y2={Y(v)} />
                <text x={box.left - 7} y={Y(v) + 4} textAnchor="end">
                  {fixed(v, yDigits)}
                </text>
              </g>
            ))}
            {ticks(x0, x1, Math.max(3, Math.round(w / 64))).map((v) => (
              <text key={v} x={X(v)} y={height - 8} textAnchor="middle">
                {fixed(v, xDigits)}
              </text>
            ))}
            {level && level.y > y0 && level.y < y1 && (
              <g className="level">
                <line x1={box.left} x2={box.left + w} y1={Y(level.y)} y2={Y(level.y)} />
                <text x={box.left + w - 4} y={Y(level.y) - 5} textAnchor="end">
                  {level.name}
                </text>
              </g>
            )}
            <g clipPath={`url(#${clip})`}>
              {series.map((s) => {
                const style = SERIES[s.slot]!,
                  runs: [number, number][][] = [[]];
                s.points.forEach((p) => {
                  if (p.x === null || p.y === null) runs.push([]);
                  else runs[runs.length - 1]!.push([X(p.x), Y(p.y)]);
                });
                return (
                  <g key={s.slot} stroke={style.color} fill="none">
                    {runs.map((run, i) => (
                      <path key={i} d={path(run)} strokeWidth={2} strokeDasharray={style.dash} strokeLinejoin="round" />
                    ))}
                    {s.points.map(
                      (p, i) =>
                        !p.sure &&
                        p.x !== null &&
                        p.y !== null && <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={3} fill="#fff" strokeWidth={1.3} />,
                    )}
                  </g>
                );
              })}
              {cursor !== null &&
                series.map((s) => {
                  const p = s.points[cursor];
                  if (!p || p.x === null || p.y === null) return null;
                  return <circle key={s.slot} cx={X(p.x)} cy={Y(p.y)} r={4.5} fill={SERIES[s.slot]!.color} stroke="#fff" strokeWidth={2} />;
                })}
              {series.map(
                (s) =>
                  s.ring && (
                    <circle key={s.slot} cx={X(s.ring.x)} cy={Y(s.ring.y)} r={6} fill="none" stroke="var(--ink)" strokeWidth={1.6} />
                  ),
              )}
            </g>
            {empty && (
              <text x={box.left + w / 2} y={box.top + h / 2} textAnchor="middle">
                No usable points
              </text>
            )}
          </svg>
        )}
        <p className="axis-name">{xName}</p>
      </div>
    </figure>
  );
}

export function Key({ slot }: { slot: number }) {
  const style = SERIES[slot]!;
  return (
    <svg className="key" width="26" height="8" role="img" aria-label={`${style.word} line`}>
      <line x1="0" x2="26" y1="4" y2="4" stroke={style.color} strokeWidth="2.5" strokeDasharray={style.dash} />
    </svg>
  );
}
