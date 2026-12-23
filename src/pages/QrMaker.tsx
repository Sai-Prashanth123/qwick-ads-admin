import { Download, Globe, IndianRupee, MapPin, MessageCircle, Phone, TextQuote, Wifi, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { QrImage, saveBlob, slug } from "../components/qr";
import { Brand, ThemeSwitch } from "../components/Shell";
import { Field } from "../components/ui";
import { cleanLink, linkError } from "../lib/domain";
import { onWhite, qrPng, qrSvg, qrText, type Kind } from "../lib/qr";

interface Input { key: string; label: string; type?: string; placeholder?: string; hint?: string }
export const KINDS: { id: Kind; name: string; use: string; icon: LucideIcon; label: string; inputs: Input[] }[] = [
  { id: "link", name: "Website", use: "Open a shop, menu, booking or offer page", icon: Globe, label: "Scan to visit", inputs: [{ key: "url", label: "Web address", type: "url", placeholder: "yourbrand.com" }] },
  { id: "whatsapp", name: "WhatsApp", use: "Start a chat with your business", icon: MessageCircle, label: "Chat on WhatsApp", inputs: [{ key: "phone", label: "WhatsApp number", type: "tel", placeholder: "98765 43210" }, { key: "message", label: "First message (optional)", placeholder: "Hi, I saw your ad in a cab", hint: "Filled in for the customer, ready to send." }] },
  { id: "call", name: "Phone call", use: "Ring your shop or booking desk", icon: Phone, label: "Scan to call", inputs: [{ key: "phone", label: "Phone number", type: "tel", placeholder: "98765 43210" }] },
  { id: "upi", name: "UPI payment", use: "Take a payment in any UPI app", icon: IndianRupee, label: "Scan and pay", inputs: [{ key: "vpa", label: "UPI ID", placeholder: "shop@bank", hint: "Check this carefully. Payments go to this ID." }, { key: "payee", label: "Business name", placeholder: "Shown to the customer" }, { key: "amount", label: "Amount in rupees (optional)", type: "decimal", placeholder: "Customer enters it" }, { key: "note", label: "Note (optional)", placeholder: "Advance booking" }] },
  { id: "map", name: "Location", use: "Give directions to your shop", icon: MapPin, label: "Find us", inputs: [{ key: "place", label: "Shop name and address", placeholder: "Shop, street, area, city" }] },
  { id: "wifi", name: "Wi-Fi", use: "Let guests join without typing", icon: Wifi, label: "Join our Wi-Fi", inputs: [{ key: "ssid", label: "Network name" }, { key: "password", label: "Password", hint: "Leave empty for an open network. Anyone who scans the code can read it." }] },
  { id: "text", name: "Offer text", use: "Show a coupon code or short message", icon: TextQuote, label: "Scan for the offer", inputs: [{ key: "text", label: "Text", placeholder: "Show CAB20 at the counter for 20% off" }] },
];
const COLORS: [string, string][] = [["#000000", "Black"], ["#5b18c9", "Violet"], ["#14532d", "Green"], ["#1e3a8a", "Blue"], ["#7f1d1d", "Maroon"]];
const SAMPLE = "https://qwickads.com";

/** A public page where any brand can make a QR code. Nothing typed here leaves the browser. */
export function QrMaker() {
  const [kind, setKind] = useState<Kind>("link"), [fields, setFields] = useState<Partial<Record<Kind, Record<string, string>>>>({}), [color, setColor] = useState("#000000"), [label, setLabel] = useState<string | null>(null);
  const [tried, setTried] = useState(false), [saved, setSaved] = useState(""), k = KINDS.find((x) => x.id === kind)!, mine = fields[kind] ?? {}, form = useRef<HTMLFormElement>(null);
  useEffect(() => { document.title = "Free QR code maker for brands | Qwick Ads"; }, []);
  const made = useMemo(() => qrText(kind, mine, linkError, cleanLink), [kind, mine]), text = "text" in made ? made.text : null, pale = onWhite(color) < 4.5, words = label ?? k.label;
  const set = (key: string, v: string) => { setFields((f) => ({ ...f, [kind]: { ...f[kind], [key]: v } })); setSaved(""); };
  const pick = (id: Kind) => { setKind(id); setLabel(null); setTried(false); setSaved(""); };
  const save = async (as: "png" | "svg") => {
    setTried(true);
    if (!text || pale) { setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()); return; }
    const name = `qr-${slug(kind === "link" ? cleanLink(mine.url).replace(/^https?:\/\/(www\.)?/, "") : kind === "upi" ? mine.payee : k.name)}.${as}`;
    try { saveBlob(name, as === "png" ? await qrPng(text, color, words.trim()) : new Blob([qrSvg(text, color, words.trim())], { type: "image/svg+xml" })); setSaved(`Saved as ${name}. Scan it once with your phone before printing.`); }
    catch (e) { setSaved(e instanceof Error ? e.message : "The code could not be saved. Try again."); }
  };
  return <div className="maker"><header className="maker-top"><a href="https://qwickads.com" aria-label="Qwick Ads website"><Brand /></a><ThemeSwitch /></header>
    <main>
      <div className="maker-head"><h1>Make a QR code for your brand</h1><p>Put it on a cab ad, a counter card or a bill. Free, no sign-up, and it never expires.</p></div>
      <div className="maker-in">
        <form ref={form} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void save("png"); }}>
          <fieldset><legend>What should happen when someone scans it?</legend>
            <div className="uses">{KINDS.map(({ id, name, use, icon: Icon }) => <label key={id}><input type="radio" name="use" className="sr" checked={kind === id} onChange={() => pick(id)} /><Icon aria-hidden /><span><b>{name}</b><small>{use}</small></span></label>)}</div></fieldset>
          <fieldset className="stack"><legend className="sr">{k.name} details</legend>{k.inputs.map((i) => { const err = !text && "field" in made && made.field === i.key && (tried || (mine[i.key] ?? "").trim().length > 3) ? made.error : null;
            return <Field key={`${kind}-${i.key}`} label={i.label} hint={i.hint} error={err}><input type={i.type === "decimal" ? "text" : i.type ?? "text"} inputMode={i.type === "decimal" ? "decimal" : undefined} autoCapitalize={i.type === "url" || i.key === "vpa" ? "none" : undefined} autoComplete="off" value={mine[i.key] ?? ""} placeholder={i.placeholder} aria-invalid={!!err} onChange={(e) => set(i.key, e.target.value)} /></Field>; })}</fieldset>
          <div className="look"><Field label="Words under the code" hint="Printed with the download."><input value={words} maxLength={32} onChange={(e) => { setLabel(e.target.value); setSaved(""); }} /></Field>
            <fieldset><legend>Colour</legend><div className="swatches">{COLORS.map(([c, n]) => <label key={c} title={n}><input type="radio" name="color" className="sr" checked={color === c} onChange={() => setColor(c)} aria-label={n} /><i style={{ background: c }} /></label>)}<label className="own" title="Your own colour"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Your own colour" /></label></div></fieldset></div>
          {pale && <p className="err" role="alert">This colour is too pale for phones to scan. Choose a darker one.</p>}
        </form>
        <aside aria-label="Preview">
          <div className="device cab"><video src="/demo/coffee.mp4" autoPlay muted loop playsInline tabIndex={-1} aria-hidden /><div className="corner"><QrImage text={text ?? SAMPLE} color={pale ? "#000000" : color} label={text ? "Your QR code" : "Example QR code"} />{words.trim() && <span>{words}</span>}</div></div>
          <p className="hint">{text ? "How your code could look on a tablet in a cab." : "An example. Fill in the details to see your own code."}</p>
          <div className="maker-save"><button className="btn btn-primary" onClick={() => void save("png")}><Download />Download PNG</button><button className="btn" onClick={() => void save("svg")}><Download />SVG for print</button></div>
          <p className="hint" role="status">{saved || "PNG suits screens and WhatsApp. SVG stays sharp at any print size."}</p>
        </aside>
      </div>
      <section className="maker-notes"><div><h2>Before you print</h2><p>Keep the white border, make the code at least 2 cm wide, and scan it with two different phones.</p></div><div><h2>Want to count scans?</h2><p>Codes made here open directly and are not counted. When you advertise with Qwick Ads, your campaign gets its own code and a report of every scan.</p></div><div><h2>Advertise in cabs</h2><p>Your video plays on tablets in front of passengers. Write to <a href="mailto:support@cabspromo.com">support@cabspromo.com</a>.</p></div></section>
    </main></div>;
}
