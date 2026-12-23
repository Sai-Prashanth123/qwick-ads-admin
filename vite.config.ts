import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** On the live site the first request leaves with the page itself, not after all the code has arrived. */
const early: Plugin = {
  name: "qwick-early",
  transformIndexHtml: { order: "pre", handler: () => (live ? [{ tag: "script", injectTo: "head", children: `try{if(localStorage.getItem("qwick-mode")!=="demo"&&!/^\\/(q|qr|report)(\\/|$)/.test(location.pathname))window.qwickStart=fetch("/api/session?data=1",{cache:"no-store",credentials:"same-origin",headers:{"X-Qwick":"1"}}),window.qwickStart.catch(function(){})}catch(e){}` }] : []) },
};
let live = false;
export default defineConfig(({ mode }) => { live = mode === "live"; return { plugins: [react(), early] }; });
