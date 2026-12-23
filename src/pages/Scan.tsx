import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Brand } from "../components/Shell";
import { source } from "../lib/source";

const running = new Map<string, Promise<string | null>>();
/** One count per opening of the page, even if the page draws itself twice. */
const scanOnce = (id: string) => { let p = running.get(id); if (!p) { p = source.scan(id); running.set(id, p); } return p; };

/** Where a campaign's QR code lands: it counts the scan and moves straight on to the link. */
export function Scan() {
  const { id = "" } = useParams(), [state, setState] = useState<"wait" | "none" | "failed">("wait");
  const go = () => { setState("wait"); scanOnce(id).then((url) => (url ? location.replace(url) : setState("none")), () => { running.delete(id); setState("failed"); }); };
  useEffect(() => { document.title = "Qwick Ads"; go(); }, [id]);
  return <main className="landing-scan"><Brand />
    {state === "wait" ? <p role="status">Opening the page</p>
      : state === "none" ? <div role="alert"><h1>This code is no longer in use</h1><p className="muted">The offer it belonged to has ended or moved.</p></div>
      : <div role="alert"><h1>The page could not be opened</h1><p className="muted">Check your internet connection.</p><button className="btn btn-primary" onClick={go}>Try again</button></div>}
  </main>;
}
