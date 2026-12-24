import { Phone } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Brand } from "../components/Shell";
import { source, type Scanned } from "../lib/source";

const running = new Map<string, Promise<Scanned | null>>();
/** One count per opening of the page, even if the page draws itself twice. */
const scanOnce = (id: string, ad: string) => { let p = running.get(id); if (!p) { p = source.scan(id, ad); running.set(id, p); } return p; };

/** Where a QR code lands: it counts the scan, then moves straight on to the link, or shows the number or text. */
export function Scan() {
  const { id = "" } = useParams(), [q] = useSearchParams(), [state, setState] = useState<"wait" | "none" | "failed" | Scanned>("wait");
  const go = () => { setState("wait"); scanOnce(id, q.get("a") ?? "").then((s) => { if (!s) setState("none"); else if (s.kind === "call" || s.kind === "text") { setState(s); if (s.kind === "call") location.href = s.url; } else location.replace(s.url); }, () => { running.delete(id); setState("failed"); }); };
  useEffect(() => { document.title = "Qwick Ads"; go(); }, [id]);
  return <main className="landing-scan"><Brand />
    {state === "wait" ? <p role="status">Opening the page</p>
      : state === "none" ? <div role="alert"><h1>This code is no longer in use</h1><p className="muted">The offer it belonged to has ended or moved.</p></div>
      : state === "failed" ? <div role="alert"><h1>The page could not be opened</h1><p className="muted">Check your internet connection.</p><button className="btn btn-primary" onClick={go}>Try again</button></div>
      : state.kind === "call" ? <div><h1>{state.url.slice(4)}</h1><a className="btn btn-primary" href={state.url}><Phone />Call now</a></div>
      : <div><h1 className="scan-text">{state.url}</h1></div>}
  </main>;
}
