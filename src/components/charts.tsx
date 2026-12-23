import { ArrowDownRight, ArrowUpRight, ChartColumn, Table2 } from "lucide-react";
import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { fmt } from "../lib/domain";

/** A round number at or above the largest value, with evenly spaced lines below it. */
function scale(max: number): number[] {
  const raw = Math.max(1, max) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!);
  const whole = Number.isInteger(step) ? step : Math.ceil(step);
  return Array.from({ length: Math.ceil(Math.max(1, max) / whole) + 1 }, (_, i) => i * whole);
}
const tickText = (n: number, top: number) => (top >= 10_000 && n ? `${+(n / 1000).toFixed(1)}K` : fmt(n));

export interface Point { label: string; tick?: string; value: number; note?: string; soft?: boolean }
/** One measure over time. Point, tap or use the arrow keys to read a column, or switch to the table. */
export function Columns({ title, unit, points, height = 220, aside, hint }: { title: string; unit: string; points: Point[]; height?: number; aside?: ReactNode; hint?: ReactNode }) {
  const [at, setAt] = useState<number | null>(null), [table, setTable] = useState(false), id = useId();
  const max = Math.max(0, ...points.map((p) => p.value)), ticks = scale(max), top = ticks[ticks.length - 1], p = at === null ? null : points[at];
  const move = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length)))); };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowRight: (at ?? -1) + 1, ArrowLeft: (at ?? points.length) - 1, Home: 0, End: points.length - 1 }[e.key];
    if (to === undefined) return; e.preventDefault(); setAt(Math.min(points.length - 1, Math.max(0, to)));
  };
  const best = points.reduce((a, b) => (b.value > a.value ? b : a), points[0]);
  return <figure className="chart" aria-labelledby={id}>
    <div className="sec-head"><h2 id={id}>{title}</h2><span className="chart-end">{aside}<button type="button" className="icon-btn no-print" aria-label={table ? `Show ${title} as a chart` : `Show ${title} as a table`} title={table ? "Chart" : "Table"} onClick={() => setTable(!table)}>{table ? <ChartColumn /> : <Table2 />}</button></span></div>
    {table ? <div className="chart-table" style={{ maxHeight: height + 30 }} tabIndex={0} role="region" aria-label={`${title} table`}><table><thead><tr><th>{unit === "hour" ? "Hour" : "When"}</th><th className="num">{title}</th></tr></thead><tbody>{points.map((x) => <tr key={x.label}><td>{x.label}</td><td className="num">{fmt(x.value)}</td></tr>)}</tbody></table></div>
      : <div className="plot" style={{ height }}>
        <div className="grid" aria-hidden>{ticks.map((t) => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}><b>{tickText(t, top)}</b></span>)}</div>
        <div className="cols" tabIndex={0} role="img" aria-label={max ? `${title}. Highest: ${best.label}, ${fmt(best.value)}. Use the arrow keys to read each one.` : `${title}. Nothing recorded.`} style={{ gap: points.length > 45 ? 1 : points.length > 16 ? 2 : 6 }}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
          {points.map((x, i) => <i key={x.label} className={`${x.soft ? "soft" : ""}${i === at ? " on" : ""}`}><b style={{ height: `${(x.value / top) * 100}%` }} /></i>)}
        </div>
        <div className="xticks" aria-hidden>{points.map((x, i) => x.tick && <span key={x.label} style={{ left: `${((i + 0.5) / points.length) * 100}%` }}>{x.tick}</span>)}</div>
        {p && at !== null && <div className="tip" style={{ left: `calc(46px + (100% - 46px) * ${(at + 0.5) / points.length})`, translate: `${-((at + 0.5) / points.length) * 100}% 0` }}><b>{fmt(p.value)} {p.value === 1 ? unit.replace(/s$/, "") : unit}</b><span>{p.label}{p.note && `, ${p.note}`}</span></div>}
        <p className="sr" aria-live="polite">{p && `${p.label}: ${fmt(p.value)}`}</p>
        {!max && <p className="plot-none">Nothing recorded in this period</p>}
      </div>}
    {hint && <figcaption className="hint">{hint}</figcaption>}
  </figure>;
}

/** Tick labels that stay apart whatever the number of days. */
export function dayPoints(keys: string[], values: number[], today: string): Point[] {
  const gap = Math.max(1, Math.ceil(keys.length / 6)), date = (k: string) => new Date(`${k}T00:00:00`), n = keys.length;
  return keys.map((k, i) => ({
    label: date(k).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }),
    tick: n <= 7 ? date(k).toLocaleDateString("en-IN", { weekday: "short" }) : (n - 1 - i) % gap === Math.floor(gap / 2) ? date(k).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : undefined,
    value: values[i], ...(k === today ? { note: "so far", soft: true } : {}),
  }));
}
export const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
export const hourPoints = (values: number[]): Point[] => values.map((value, h) => ({ label: `${hourName(h)} to ${hourName((h + 1) % 24)}`, tick: h % 6 === 0 || h === 23 ? (h === 23 ? undefined : hourName(h)) : undefined, value }));

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** Average plays by weekday and time. Darker violet in white theme, brighter in black, means more plays. */
export function WeekMap({ grid }: { grid: number[][] }) {
  const [at, setAt] = useState<[number, number] | null>(null), max = Math.max(1, ...grid.flat());
  const level = (n: number) => (n <= 0 ? 0 : Math.max(1, Math.ceil((n / max) * 5)));
  const slot = (s: number) => `${hourName(s * 2)} to ${hourName((s * 2 + 2) % 24)}`, best = grid.flatMap((r, d) => r.map((n, s) => ({ n, d, s }))).reduce((a, b) => (b.n > a.n ? b : a));
  const shown = at ?? (best.n ? [best.d, best.s] as const : null);
  return <div className="week">
    <div className="week-grid" role="img" aria-label={best.n ? `Busiest time: ${WEEK[best.d]}, ${slot(best.s)}, about ${fmt(Math.round(best.n))} plays` : "Nothing recorded"} onPointerLeave={() => setAt(null)}>
      {grid.map((r, d) => <div key={d}><span>{WEEK[d].slice(0, 3)}</span>{r.map((n, s) => <i key={s} data-n={level(n)} className={shown && shown[0] === d && shown[1] === s ? "on" : ""} onPointerEnter={() => setAt([d, s])} onPointerDown={() => setAt([d, s])} />)}</div>)}
      <div className="week-x" aria-hidden><span />{grid[0].map((_, s) => <span key={s}>{s % 3 === 0 ? hourName(s * 2) : ""}</span>)}</div>
    </div>
    <div className="week-foot"><p>{shown ? <><b>{WEEK[shown[0]]}, {slot(shown[1])}</b> {at ? "averages" : "is busiest, averaging"} {fmt(Math.round(grid[shown[0]][shown[1]]))} plays</> : "Nothing recorded in this period"}</p>
      <span className="week-key" aria-hidden>Fewer{[1, 2, 3, 4, 5].map((n) => <i key={n} data-n={n} />)}More</span></div>
  </div>;
}

export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values), x = (i: number) => 2 + (i / (values.length - 1)) * 92, y = (v: number) => 22 - (v / max) * 19;
  return <svg className="spark" viewBox="0 0 96 25" aria-hidden><polyline points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} /></svg>;
}
export function Delta({ pct, than }: { pct: number | null; than: string }) {
  if (pct === null) return <p className="delta muted">No earlier period to compare yet</p>;
  const flat = Math.abs(pct) < 0.5, Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return <p className="delta">{flat ? <b>About the same</b> : <b className={pct > 0 ? "up" : "down"}><Icon aria-hidden />{fmt(Math.round(Math.abs(pct)))}% {pct > 0 ? "more" : "fewer"}</b>} <span className="muted">than {than}</span></p>;
}
