import "@fontsource-variable/instrument-sans";
import "./styles.css";
import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Brand, Shell } from "./components/Shell";
import { addPopover } from "./lib/popover";
import { StoreProvider } from "./lib/store";
import { Analytics } from "./pages/Analytics";
import { Areas } from "./pages/Areas";
import { Campaigns } from "./pages/Campaigns";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { QrCodes } from "./pages/QrCodes";
import { QrMaker } from "./pages/QrMaker";
import { CampaignReport, PublicReport } from "./pages/Report";
import { Scan } from "./pages/Scan";
import { Settings } from "./pages/Settings";
import { Tablets } from "./pages/Tablets";

addPopover();
// When the on-screen keyboard opens it takes half of the page. The field being typed in stays in view.
addEventListener("resize", () => { const el = document.activeElement; if (el?.matches("input, textarea")) setTimeout(() => el.scrollIntoView({ block: "center" }), 350); });

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <div className="public"><Brand /><div className="empty" style={{ marginTop: 28 }} role="alert"><h3>This page stopped working</h3><p>Reload to carry on. Anything you had already saved is safe.</p><button className="btn btn-primary" onClick={() => location.reload()}>Reload</button></div></div>
      : this.props.children;
  }
}
const NotFound = () => <div className="empty"><h3>There is no page here</h3><p>The link may be old or mistyped.</p><Link className="btn btn-primary" to="/">Go to dashboard</Link></div>;

createRoot(document.getElementById("root")!).render(
  <StrictMode><Boundary>
      <BrowserRouter><StoreProvider><Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/report/:id" element={<PublicReport />} />
        <Route path="/q/:id" element={<Scan />} />
        <Route path="/qr" element={<QrMaker />} />
        <Route element={<Shell />}>
          <Route index element={<Dashboard />} />
          <Route path="campaigns" element={<Campaigns />} />
          <Route path="campaigns/:id" element={<CampaignReport />} />
          <Route path="tablets" element={<Tablets />} />
          <Route path="areas" element={<Areas />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="qr-codes" element={<QrCodes />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes></StoreProvider></BrowserRouter>
  </Boundary></StrictMode>,
);
