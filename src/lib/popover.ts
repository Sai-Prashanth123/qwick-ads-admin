/**
 * Menus and messages use the browser's own "popover". Browsers from before 2023 do not have it, and old tablets and
 * phones still run them, also inside the tablet app. This gives those browsers the few parts of it the panel uses.
 */
export function addPopover(win: Window & typeof globalThis = window) {
  const P = win.HTMLElement.prototype, doc = win.document;
  if (Reflect.has(P, "popover")) return;
  const ON = "popover-on", isOpen = (el: Element) => el.classList.contains(ON);
  const copies = new WeakMap<HTMLElement, Element>();
  const css = doc.createElement("style");
  css.textContent = `[popover]:not(.${ON}){display:none!important}[popover]{z-index:9999}`;
  doc.head.append(css);

  const matches = win.Element.prototype.matches;
  win.Element.prototype.matches = function (this: Element, q: string) { return q === ":popover-open" ? isOpen(this) : matches.call(this, q); } as typeof matches;
  const told = (el: HTMLElement, newState: "open" | "closed") => el.dispatchEvent(Object.assign(new win.Event("toggle"), { newState }));
  P.showPopover = function () {
    if (isOpen(this)) return;
    this.classList.add(ON); told(this, "open");
    // An open dialog covers the whole page, so a message is shown inside it too.
    const dialog = [...doc.querySelectorAll("dialog[open]")].pop();
    if (this.getAttribute("popover") === "manual" && dialog && !dialog.contains(this)) {
      const copy = this.cloneNode(true) as Element; dialog.append(copy); copies.set(this, copy);
    }
  };
  P.hidePopover = function () {
    if (!isOpen(this)) return;
    this.classList.remove(ON); copies.get(this)?.remove(); copies.delete(this); told(this, "closed");
  };

  const openMenus = () => [...doc.querySelectorAll<HTMLElement>(`[popover=auto].${ON}`)];
  doc.addEventListener("pointerdown", (e) => {
    const at = e.target as Element;
    // The button of an open menu closes it by itself.
    for (const m of openMenus()) if (!m.contains(at) && !m.previousElementSibling?.contains(at)) m.hidePopover();
  }, true);
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = openMenus(); if (!open.length) return;
    e.preventDefault(); e.stopPropagation();
    for (const m of open) { m.hidePopover(); (m.previousElementSibling as HTMLElement | null)?.focus(); }
  }, true);
}
