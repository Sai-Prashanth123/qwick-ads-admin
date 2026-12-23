import { demoData } from "./demo";
import { readArea, readCampaign, readTablet, type AppData, type Area, type Campaign } from "./domain";

export interface Report { campaign: Campaign; areas: Area[]; tablets: number | null }
/**
 * Every write names only the fields it changes. Tablets update their own play
 * counts at any moment, so saving a whole record could erase new plays.
 */
export interface Source {
  kind: "demo" | "firestore";
  load(): Promise<AppData>;
  report(id: string): Promise<Report | null>;
  addCampaign(c: Campaign): Promise<void>;
  patchCampaign(id: string, p: Partial<Campaign>): Promise<void>;
  deleteCampaign(id: string): Promise<void>;
  addArea(a: Area): Promise<void>;
  patchArea(id: string, p: Partial<Area>): Promise<void>;
  addToArea(id: string, tablets: string[]): Promise<void>;
  deleteArea(id: string): Promise<void>;
  setAdmin(id: string, isAdmin: boolean): Promise<void>;
  deleteTablet(id: string, areaIds: string[]): Promise<void>;
  watchUser(cb: (email: string | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  openDemo?(): void;
  reset?(): void;
}

function demoSource(): Source {
  const KEY = "qwick-demo-v1", USER = "qwick-demo-user";
  let listener: (e: string | null) => void = () => {};
  const read = (): AppData => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? "") as AppData;
      if (Array.isArray(d.tablets) && Array.isArray(d.areas) && Array.isArray(d.campaigns)) return d;
    } catch { /* first visit, or unreadable: start again */ }
    return write(demoData());
  };
  const write = (d: AppData) => { localStorage.setItem(KEY, JSON.stringify(d)); return d; };
  const edit = async (fn: (d: AppData) => void) => { const d = read(); fn(d); write(d); };
  const must = <T,>(v: T | undefined): T => { if (!v) throw new Error("It no longer exists. Refresh to see the latest list."); return v; };
  return {
    kind: "demo",
    load: async () => read(),
    report: async (id) => {
      const d = read(), campaign = d.campaigns.find((c) => c.id === id);
      return campaign ? { campaign, areas: d.areas, tablets: d.tablets.length } : null;
    },
    addCampaign: (c) => edit((d) => { d.campaigns.unshift(c); }),
    patchCampaign: (id, p) => edit((d) => { Object.assign(must(d.campaigns.find((c) => c.id === id)), p); }),
    deleteCampaign: (id) => edit((d) => { d.campaigns = d.campaigns.filter((c) => c.id !== id); }),
    addArea: (a) => edit((d) => { d.areas.push(a); }),
    patchArea: (id, p) => edit((d) => { Object.assign(must(d.areas.find((a) => a.id === id)), p); }),
    addToArea: (id, ids) => edit((d) => { const a = must(d.areas.find((x) => x.id === id)); a.devices = [...new Set([...a.devices, ...ids])]; }),
    deleteArea: (id) => edit((d) => { d.areas = d.areas.filter((a) => a.id !== id); }),
    setAdmin: (id, isAdmin) => edit((d) => { must(d.tablets.find((t) => t.id === id)).isAdmin = isAdmin; }),
    deleteTablet: (id) => edit((d) => {
      d.tablets = d.tablets.filter((t) => t.id !== id);
      d.areas.forEach((a) => { a.devices = a.devices.filter((x) => x !== id); });
    }),
    watchUser: (cb) => { listener = cb; cb(localStorage.getItem(USER)); return () => { listener = () => {}; }; },
    signIn: async () => { throw new Error("Sign-in starts working once the live database is connected. Open the demo for now."); },
    signOut: async () => { localStorage.removeItem(USER); listener(null); },
    openDemo: () => { localStorage.setItem(USER, "Demo user"); listener("Demo user"); },
    reset: () => { write(demoData()); },
  };
}

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string, appId: env.VITE_FIREBASE_APP_ID as string,
};

function firestoreSource(): Source {
  const sdk = (async () => {
    const [app, fs, auth] = await Promise.all([import("firebase/app"), import("firebase/firestore"), import("firebase/auth")]);
    const a = app.initializeApp(config);
    return { fs, auth, db: fs.getFirestore(a), au: auth.getAuth(a) };
  })();
  const patch = async (col: string, id: string, p: object) => { const { fs, db } = await sdk; await fs.updateDoc(fs.doc(db, col, id), { ...p }); };
  const add = async (col: string, r: { id: string }) => { const { fs, db } = await sdk; await fs.setDoc(fs.doc(db, col, r.id), r); };
  const remove = async (col: string, id: string) => { const { fs, db } = await sdk; await fs.deleteDoc(fs.doc(db, col, id)); };
  return {
    kind: "firestore",
    load: async () => {
      const { fs, db } = await sdk;
      const [u, a, c] = await Promise.all(["users", "areas", "campaigns"].map((n) => fs.getDocs(fs.collection(db, n))));
      return {
        tablets: u.docs.map((d) => readTablet(d.id, d.data())), areas: a.docs.map((d) => readArea(d.id, d.data())),
        campaigns: c.docs.map((d) => readCampaign(d.id, d.data())),
      };
    },
    report: async (id) => {
      const { fs, db } = await sdk;
      const s = await fs.getDoc(fs.doc(db, "campaigns", id));
      if (!s.exists()) return null;
      const campaign = readCampaign(s.id, s.data());
      const found = await Promise.all(campaign.areaIds.filter((x) => x !== "all").map((x) => fs.getDoc(fs.doc(db, "areas", x))));
      return { campaign, tablets: null, areas: found.flatMap((x) => (x.exists() ? [readArea(x.id, x.data())] : [])) };
    },
    addCampaign: (c) => add("campaigns", c),
    patchCampaign: (id, p) => patch("campaigns", id, p),
    deleteCampaign: (id) => remove("campaigns", id),
    addArea: (a) => add("areas", a),
    patchArea: (id, p) => patch("areas", id, p),
    addToArea: async (id, ids) => { const { fs } = await sdk; await patch("areas", id, { devices: fs.arrayUnion(...ids) }); },
    deleteArea: (id) => remove("areas", id),
    setAdmin: (id, isAdmin) => patch("users", id, { isAdmin }),
    deleteTablet: async (id, areaIds) => {
      const { fs, db } = await sdk, batch = fs.writeBatch(db);
      areaIds.forEach((a) => batch.update(fs.doc(db, "areas", a), { devices: fs.arrayRemove(id) }));
      batch.delete(fs.doc(db, "users", id));
      await batch.commit();
    },
    watchUser: (cb) => {
      let stop = () => {}, off = false;
      sdk.then(({ auth, au }) => {
        if (off) return;
        stop = auth.onAuthStateChanged(au, async (u) => {
          try { cb(u && (await u.getIdTokenResult()).claims.admin === true ? (u.email ?? "Admin") : null); } catch { cb(null); }
        });
      }).catch(() => cb(null));
      return () => { off = true; stop(); };
    },
    signIn: async (email, password) => {
      const { auth, au } = await sdk;
      let u;
      try { u = (await auth.signInWithEmailAndPassword(au, email, password)).user; }
      catch (e) {
        const code = (e as { code?: string }).code ?? "";
        if (code.includes("network")) throw new Error("No connection. Check your internet and try again.");
        if (code.includes("too-many")) throw new Error("Too many attempts. Wait a few minutes and try again.");
        throw new Error("Email or password is incorrect.");
      }
      if ((await u.getIdTokenResult()).claims.admin !== true) {
        await auth.signOut(au);
        throw new Error("This account does not have admin access.");
      }
    },
    signOut: async () => { const { auth, au } = await sdk; await auth.signOut(au); },
  };
}

const wantsLive = env.VITE_DATA_SOURCE === "firestore";
/** Set when live data was asked for but cannot be used, so the panel never quietly shows demo data instead. */
export const configError = wantsLive && Object.values(config).some((v) => !v)
  ? "VITE_DATA_SOURCE is set to firestore, but some VITE_FIREBASE_ values are missing." : null;
export const source: Source = wantsLive && !configError ? firestoreSource() : demoSource();
