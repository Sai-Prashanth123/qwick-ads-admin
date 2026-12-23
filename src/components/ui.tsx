import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Ellipsis, Film, Search, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { fmt, fmtDate, hasTarget, leftInWords, progress, statusOf, type Campaign, type Status } from "../lib/domain";

export function Dialog({ title, onClose, children, footer, sheet, wide }: {
  title: string; onClose(): void; children: ReactNode; footer?: ReactNode; sheet?: boolean; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), downOutside = useRef(false);
  useEffect(() => {
    const el = ref.current!, before = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    return () => { el.close(); before?.focus?.(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} className={sheet ? "sheet" : wide ? "box wide" : "box"}
      onCancel={(e) => { e.preventDefault(); if (e.target === ref.current) onClose(); }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}
      onPointerDown={(e) => { downOutside.current = e.target === ref.current; }}
      onClick={(e) => { if (e.target === ref.current && downOutside.current) onClose(); }}>
      <div className="dialog-in">
        <header className="dialog-head"><h2 id={id}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X /></button></header>
        <div className="dialog-body">{children}</div>
        {footer && <footer className="dialog-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

export interface MenuItem { label: string; icon: LucideIcon; onClick(): void; danger?: boolean; disabled?: string | null }
export function Menu({ label, items, trigger }: { label: string; items: MenuItem[]; trigger?: ReactNode }) {
  const pop = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = pop.current!;
    const t = (e: Event) => setOpen((e as ToggleEvent).newState === "open");
    const hide = () => { if (el.matches(":popover-open")) el.hidePopover(); };
    el.addEventListener("toggle", t); window.addEventListener("scroll", hide, true);
    return () => { el.removeEventListener("toggle", t); window.removeEventListener("scroll", hide, true); };
  }, []);
  const show = () => {
    const el = pop.current!, r = btn.current!.getBoundingClientRect();
    if (el.matches(":popover-open")) return el.hidePopover();
    el.showPopover();
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 4) : r.bottom + 4}px`;
    el.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  };
  return (
    <>
      <button ref={btn} type="button" className={trigger ? "menu-trigger" : "icon-btn"} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={show}>{trigger ?? <Ellipsis />}</button>
      <div ref={pop} popover="auto" role="menu" className="menu" onKeyDown={(e) => {
        const b = [...pop.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")], i = b.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown") { e.preventDefault(); b[(i + 1) % b.length].focus(); }
        if (e.key === "ArrowUp") { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); }
      }}>
        {items.map(({ label: l, icon: Icon, onClick, danger, disabled }) => (
          <button key={l} role="menuitem" type="button" disabled={!!disabled} className={danger ? "danger" : ""}
            onClick={() => { pop.current!.hidePopover(); btn.current?.focus(); onClick(); }}>
            <Icon /><span>{l}{disabled && <small>{disabled}</small>}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export const StatusTag = ({ status }: { status: Status }) => <span className={`status s-${status.split(" ")[0].toLowerCase()}`}>{status}</span>;
export const CampaignStatus = ({ c, now }: { c: Campaign; now: number }) => <StatusTag status={statusOf(c, now)} />;

export function Plays({ c }: { c: Campaign }) {
  const p = progress(c);
  return (
    <div className="plays"><span><b>{fmt(c.totalViews)}</b>{hasTarget(c.targetViews) && <> of {fmt(c.targetViews)}</>}</span>
      {p !== null && <div className="bar" role="img" aria-label={`${Math.floor(p)}% of target`}><i style={{ width: `${p}%` }} /></div>}
    </div>
  );
}

/** How much of the campaign's time has passed, with what is left in words. */
export function TimeBar({ c, now }: { c: Campaign; now: number }) {
  const span = c.endDate - c.startDate, used = c.endDate && span > 0 ? Math.min(100, Math.max(0, ((now - c.startDate) / span) * 100)) : 0;
  return <div className={`rail time t-${statusOf(c, now).split(" ")[0].toLowerCase()}`} role="img" aria-label={c.endDate ? `${Math.floor(used)}% of the time has passed` : "No end date"}><i style={{ width: `${used}%` }} /></div>;
}
export function TimeText({ c, now }: { c: Campaign; now: number }) {
  const s = statusOf(c, now);
  return <><b>{s === "Running" || s === "Expired" ? leftInWords(c.endDate, now) : s}</b>{c.endDate > 0 && <small>{s === "Expired" ? "Ended" : "Ends"} {fmtDate(c.endDate)}</small>}</>;
}

export function VideoThumb({ url, controls }: { url: string; controls?: boolean }) {
  const [fails, setFails] = useState(0), started = useRef(false), retry = useRef(0);
  useEffect(() => { setFails(0); started.current = false; return () => clearTimeout(retry.current); }, [url]);
  if (!url || fails > 1) return <div className={controls ? "thumb large" : "thumb"}><Film aria-hidden /><span className={controls ? "" : "sr"}>This video cannot be played</span></div>;
  return <video key={fails} className={controls ? "thumb large" : "thumb"} src={`${url}#t=1`} preload="metadata" muted={!controls} playsInline controls={controls}
    tabIndex={controls ? 0 : -1} aria-hidden={!controls || undefined} onError={() => { retry.current = window.setTimeout(() => setFails((n) => n + 1), 500); }} // a clip that fails once gets a second try
    onPlay={(e) => { if (!started.current) { started.current = true; e.currentTarget.currentTime = 0; } }} />; // shows a frame from 1s, plays from the start
}

export function SearchBox({ value, onChange, label }: { value: string; onChange(v: string): void; label: string }) {
  return <label className="search"><Search aria-hidden /><input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} /></label>;
}
export function Pick({ label, value, onChange, options }: { label: string; value: string; onChange(v: string): void; options: [string, string][] }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}
export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3><p>{children}</p>{action}</div>;
}
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return <div className="field"><label><span className="label">{label}</span>{children}</label>{error ? <p className="err" role="alert">{error}</p> : hint && <p className="hint">{hint}</p>}</div>;
}

/** Filters live in the address bar, so Back works and a view can be shared. */
export function useFilters() {
  const [params, set] = useSearchParams();
  return {
    get: (k: string, or = "") => params.get(k) ?? or,
    set: (next: Record<string, string>) => set((p) => {
      const n = new URLSearchParams(p);
      if (!("page" in next)) n.delete("page");
      Object.entries(next).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)));
      return n;
    }, { replace: true }),
    clear: () => set({}, { replace: true }),
  };
}
type Filters = ReturnType<typeof useFilters>;
export function sortBy<T>(rows: T[], f: Filters, keys: Record<string, (r: T) => string | number>, or: string): T[] {
  const s = f.get("sort", or), desc = s.startsWith("-"), key = keys[s.replace("-", "")] ?? keys[or.replace("-", "")];
  return [...rows].sort((a, b) => {
    const x = key(a), y = key(b);
    const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-IN", { numeric: true });
    return desc ? -r : r;
  });
}
export function Th({ id, f, or, children, num }: { id: string; f: Filters; or: string; children: ReactNode; num?: boolean }) {
  const s = f.get("sort", or), on = s.replace("-", "") === id, desc = s.startsWith("-");
  const first = num ? `-${id}` : id, second = num ? id : `-${id}`;
  return (
    <th className={num ? "num" : ""} aria-sort={on ? (desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => f.set({ sort: s === first ? second : first })}>{children}{on && (desc ? <ArrowDown /> : <ArrowUp />)}</button>
    </th>
  );
}
export function paged<T>(rows: T[], f: Filters, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size)), page = Math.min(pages, Math.max(1, parseInt(f.get("page", "1")) || 1));
  const from = (page - 1) * size;
  return {
    rows: rows.slice(from, from + size),
    pager: rows.length > size && (
      <nav className="pager" aria-label="Pages"><span>{from + 1} to {Math.min(rows.length, from + size)} of {rows.length}</span>
        <button className="icon-btn" aria-label="Previous page" disabled={page === 1} onClick={() => f.set({ page: String(page - 1) })}><ChevronLeft /></button>
        <button className="icon-btn" aria-label="Next page" disabled={page === pages} onClick={() => f.set({ page: String(page + 1) })}><ChevronRight /></button>
      </nav>
    ),
  };
}
