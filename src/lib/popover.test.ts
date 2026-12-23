import { expect, it } from "vitest";
import { addPopover } from "./popover";

/** A browser without popover, with just the parts the fallback touches. */
function oldBrowser() {
  const heard: Record<string, (e: unknown) => void> = {}, all: Element[] = [];
  class Element {
    on = new Set<string>(); attrs: Record<string, string> = {}; events: string[] = []; previousElementSibling = null; textContent = "";
    classList = { add: (c: string) => this.on.add(c), remove: (c: string) => this.on.delete(c), contains: (c: string) => this.on.has(c) };
    matches(q: string) { if (q.startsWith(":popover")) throw new Error("not a valid selector"); return q === "div"; }
    getAttribute(n: string) { return this.attrs[n] ?? null; }
    contains(x: unknown) { return x === this; }
    append() {} dispatchEvent(e: { newState: string }) { this.events.push(e.newState); return true; }
  }
  class HTMLElement extends Element { showPopover?(): void; hidePopover?(): void }
  const document = { createElement: () => new Element(), head: new Element(), addEventListener: (n: string, f: (e: unknown) => void) => { heard[n] = f; }, querySelectorAll: (q: string) => q.startsWith("dialog") ? [] : all.filter((e) => e.attrs.popover === "auto" && e.on.size) };
  const win = { Element, HTMLElement, document, Event: class { constructor(public type: string) {} } };
  const make = (kind: string) => { const e = new HTMLElement(); e.attrs.popover = kind; all.push(e); return e; };
  return { win: win as unknown as Window & typeof globalThis, make, heard };
}

it("gives an older browser menus that open, close and answer questions", () => {
  const { win, make, heard } = oldBrowser(); addPopover(win);
  const menu = make("auto"), note = make("manual");
  expect(menu.matches(":popover-open")).toBe(false); expect(menu.matches("div")).toBe(true);
  menu.showPopover!(); note.showPopover!();
  expect(menu.matches(":popover-open")).toBe(true);
  heard.pointerdown({ target: {} });
  expect(menu.matches(":popover-open")).toBe(false); expect(note.matches(":popover-open")).toBe(true);
  note.hidePopover!(); note.hidePopover!();
  expect(menu.events).toEqual(["open", "closed"]); expect(note.events).toEqual(["open", "closed"]);
});
