// End-to-end checks of the API against a real PHP and MariaDB server. Run with: npm run test:api
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const BASE = process.env.API ?? "http://127.0.0.1:5280";
let cookie = "", passed = 0;
async function call(method, path, body, { headers = {}, raw, jar = true } = {}) {
  const r = await fetch(`${BASE}${path.startsWith("/") ? path : `/api/${path}`}`, { method, redirect: "manual", headers: { "X-Qwick": "1", "Content-Type": "application/json", ...(jar && cookie ? { Cookie: cookie } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
const test = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}\n     ${e.message.split("\n").slice(0, 6).join("\n     ")}`); process.exitCode = 1; } };
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
const refused = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r; };
const pw = randomUUID(), HOUR = 3600e3, DAY = 24 * HOUR;
const camp = (o = {}) => ({ id: randomUUID(), name: "Test", videoUrls: ["https://x.in/a.mp4", "https://x.in/b.mp4"], areaIds: ["all"], checkoutUrl: "https://brand.in/menu?a=1&b=2", durationValue: 1, durationUnit: "weeks", targetViews: 999999999, endDate: Date.now() + 7 * DAY, isActive: true, ...o });
const signIn = async (email, password) => { const r = await call("POST", "login", { email, password }, { jar: false }); if (r.status === 200) cookie = r.headers.get("set-cookie").split(";")[0]; return r; };

await test("everything private is closed before signing in", async () => {
  for (const [m, p] of [["GET", "data"], ["GET", "tablets"], ["GET", "admins"], ["POST", "campaigns"], ["PATCH", "campaigns/x"], ["DELETE", "campaigns/x"], ["POST", "codes"], ["PATCH", "codes/x"], ["DELETE", "codes/x"], ["POST", "areas"], ["DELETE", "areas/x"], ["POST", "tablets"], ["POST", "tablets/x/code"], ["DELETE", "tablets/x"], ["POST", "password"], ["POST", "admins"], ["DELETE", "admins/1"]]) await refused(401, m, p, m === "GET" ? undefined : {});
});
await test("setup needs the code, a strong password, and works once", async () => {
  assert.equal((await ok("GET", "session")).needsSetup, true);
  await refused(403, "POST", "setup", { code: "wrong", email: "a@test.in", password: pw });
  await refused(422, "POST", "setup", { code: "LOCAL-TEST", email: "a@test.in", password: "short" });
  await refused(422, "POST", "setup", { code: "LOCAL-TEST", email: "nope", password: pw });
  const r = await call("POST", "setup", { code: "local-test", email: "A@Test.in", password: pw }); assert.equal(r.status, 200);
  const c = r.headers.get("set-cookie"); assert.match(c, /HttpOnly/i); assert.match(c, /SameSite=Strict/i); cookie = c.split(";")[0];
  await refused(409, "POST", "setup", { code: "LOCAL-TEST", email: "b@test.in", password: pw });
  assert.deepEqual(await ok("GET", "session"), { email: "a@test.in", needsSetup: false, data: null });
  assert.deepEqual(Object.keys((await ok("GET", "session?data=1")).data), ["tablets", "areas", "campaigns", "days", "codes", "recent", "lastScans", "adScans", "mapsKey"]);
  assert.equal((await ok("GET", "session?data=1", undefined, { jar: false })).data, null);
});
await test("requests from other websites are refused", async () => { await refused(403, "POST", "areas", { id: "x", name: "X" }, { headers: { "X-Qwick": "" } }); });
await test("bad input gives a clear answer, never a crash", async () => {
  await refused(400, "POST", "campaigns", undefined, { raw: "{oops" });
  for (const o of [{ name: "" }, { name: "x".repeat(81) }, { videoUrls: [] }, { videoUrls: ["javascript:alert(1)"] }, { videoUrls: "x" }, { areaIds: ["gone"] }, { areaIds: [] }, { checkoutUrl: "javascript:alert(1)" }, { checkoutUrl: "https://a b.in" }, { durationValue: 0 }, { durationValue: "5" }, { durationUnit: "years" }, { targetViews: -1 }, { endDate: 5 }, { id: "../x" }, { id: "" }]) await refused(422, "POST", "campaigns", camp(o));
  await refused(404, "GET", "nothing"); await refused(404, "GET", "data/x/y/z"); await refused(404, "PATCH", "campaigns/none", { name: "x" });
});
let key = "", c1, area = "a-1";
await test("tablet: add, pair once, wrong codes refused", async () => {
  await refused(422, "POST", "tablets", { id: "has space" });
  const p = await ok("POST", "tablets", { id: "hyd-cab-1" }); assert.match(p.code, /^[A-HJ-NP-Z2-9]{8}$/);
  await refused(409, "POST", "tablets", { id: "hyd-cab-1" });
  await refused(403, "POST", "tablet/pair", { id: "hyd-cab-1", code: "WRONGONE" }, { jar: false });
  const r = await ok("POST", "tablet/pair", { id: "hyd-cab-1", code: `${p.code.slice(0, 4)} ${p.code.slice(4).toLowerCase()}`, status: { model: "Lenovo Tab M8" } }, { jar: false }); key = r.key; assert.equal(key.length, 64);
  await refused(403, "POST", "tablet/pair", { id: "hyd-cab-1", code: p.code }, { jar: false });
  await refused(401, "POST", "tablet/sync", {}, { jar: false }); await refused(401, "POST", "tablet/sync", {}, { jar: false, headers: { "X-Tablet-Key": "x".repeat(64) } });
  await ok("POST", "tablets", { id: "blr-cab-2" });
});
const sync = (b = {}, k = key) => ok("POST", "tablet/sync", b, { jar: false, headers: { "X-Tablet-Key": k } });
await test("a tablet key cannot open the panel", async () => { await refused(401, "GET", "data", undefined, { jar: false, headers: { "X-Tablet-Key": key } }); });
await test("areas: create, rename, no duplicates, unknown tablets ignored", async () => {
  await ok("POST", "areas", { id: area, name: "HITEC City", devices: ["hyd-cab-1", "ghost"] }); await refused(409, "POST", "areas", { id: "a-2", name: "hitec city" });
  await ok("PATCH", `areas/${area}`, { name: "Gachibowli" }); await ok("POST", "areas", { id: "a-2", name: "Kora", devices: [] }); await ok("POST", "areas/a-2/tablets", { ids: ["blr-cab-2", "blr-cab-2"] });
  assert.deepEqual((await ok("GET", "data")).areas, [{ id: area, name: "Gachibowli", devices: ["hyd-cab-1"] }, { id: "a-2", name: "Kora", devices: ["blr-cab-2"] }]);
});
await test("a new tablet gets its area, and its areas can be changed", async () => {
  const of = async (t) => (await ok("GET", "data")).areas.filter((a) => a.devices.includes(t)).map((a) => a.id);
  await refused(404, "POST", "tablets", { id: "new-1", areaIds: ["gone"] }); assert.ok(!(await ok("GET", "tablets")).some((t) => t.id === "new-1")); // all or nothing
  await ok("POST", "tablets", { id: "new-1", areaIds: [area] }); assert.deepEqual(await of("new-1"), [area]);
  await ok("POST", "tablets/new-1/areas", { areaIds: ["a-2", "a-2"] }); assert.deepEqual(await of("new-1"), ["a-2"]);
  await refused(404, "POST", "tablets/new-1/areas", { areaIds: [area, "gone"] }); assert.deepEqual(await of("new-1"), ["a-2"]);
  await refused(422, "POST", "tablets/new-1/areas", {}); await refused(404, "POST", "tablets/none/areas", { areaIds: [] }); await refused(401, "POST", "tablets/new-1/areas", { areaIds: [] }, { jar: false });
  await ok("POST", "tablets/new-1/areas", { areaIds: [] }); assert.deepEqual(await of("new-1"), []); assert.deepEqual(await of("blr-cab-2"), ["a-2"]);
  await ok("DELETE", "tablets/new-1");
});
await test("campaign link is saved, kept on other edits, changed and cleared", async () => {
  c1 = camp({ areaIds: [area], name: "दिवाली <b>offer</b>" }); await ok("POST", "campaigns", c1); const read = async () => (await ok("GET", "data")).campaigns.find((c) => c.id === c1.id);
  assert.equal((await read()).checkoutUrl, c1.checkoutUrl); assert.equal((await read()).name, c1.name);
  await ok("PATCH", `campaigns/${c1.id}`, { name: "New name" }); assert.equal((await read()).checkoutUrl, c1.checkoutUrl);
  await ok("PATCH", `campaigns/${c1.id}`, { checkoutUrl: "" }); assert.equal((await read()).checkoutUrl, "");
  await ok("PATCH", `campaigns/${c1.id}`, { checkoutUrl: c1.checkoutUrl }); await ok("PATCH", `campaigns/${c1.id}`, { checkoutUrl: c1.checkoutUrl });
  await refused(409, "DELETE", `areas/${area}`);
});
let list;
await test("heartbeat: status, position and playlist", async () => {
  list = await sync({ status: { model: "Lenovo Tab M8", androidVersion: "11", appVersion: "2.0.1", network: "4G", battery: 81.4, charging: true, lat: 17.44831, lng: 78.37414, locationAt: Date.now() } });
  assert.equal(list.playlist.length, 1); assert.deepEqual(list.playlist[0].videos[0], { id: list.playlist[0].videos[0].id, url: "https://x.in/a.mp4", scanUrl: list.playlist[0].scanUrl }); assert.match(list.playlist[0].scanUrl, /\/q\//);
  const t = (await ok("GET", "tablets")).find((x) => x.id === "hyd-cab-1"); assert.equal(t.battery, 81); assert.equal(t.charging, true); assert.equal(t.lat, 17.44831); assert.ok(Date.now() - t.lastSeenAt < 5000);
  assert.equal((await sync({ version: list.version })).playlist, null); assert.equal(list.playsSeconds, 20);
  await sync({ status: { battery: 900, lat: 500, lng: 1, model: 5 } }); const u = (await ok("GET", "tablets")).find((x) => x.id === "hyd-cab-1"); assert.equal(u.battery, 81); assert.equal(u.lat, 17.44831);
});
await test("a tablet says why it has no exact position", async () => {
  const see = async () => (await ok("GET", "tablets")).find((x) => x.id === "hyd-cab-1");
  await sync({ status: { locationState: "off" } }); let u = await see(); assert.equal(u.locationState, "off"); assert.equal(u.lat, 17.44831); // the last position stays
  await sync({ status: { locationState: "<b>" } }); assert.equal((await see()).locationState, "");
  await sync({ status: { locationState: "ok", lat: 17.44831, lng: 78.37414, locationAt: Date.now(), accuracy: 12.3 } }); u = await see(); assert.equal(u.locationState, "ok"); assert.equal(u.accuracy, 13);
});
await test("a forgotten PIN can be looked up in the panel, and nowhere else", async () => {
  const see = async () => (await ok("GET", "tablets")).find((x) => x.id === "hyd-cab-1").pin;
  await sync({ status: { pin: "4821" } }); assert.equal(await see(), "4821");
  for (const bad of ["12345", "12a4", 4821, "", "1234\n"]) await sync({ status: { pin: bad } }); await sync({}); assert.equal(await see(), "4821");
  await refused(401, "GET", "tablets", undefined, { jar: false, headers: { "X-Tablet-Key": key } });
  for (const r of [await ok("GET", `report/${c1.id}`, undefined, { jar: false }), await sync({})]) assert.ok(!JSON.stringify(r).includes('"pin"'));
});
await test("video ids match the panel's", () => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode("https://x.in/a.mp4")) h = Math.imul(h ^ b, 0x01000193) >>> 0; assert.equal(list.playlist[0].videos[0].id, `v${h.toString(16).padStart(8, "0")}`); });
const mine = async () => { const d = await ok("GET", "data"); return { c: d.campaigns.find((c) => c.id === c1.id), days: d.days.filter((x) => x.campaignId === c1.id), t: d.tablets.find((t) => t.id === "hyd-cab-1") }; };
await test("plays: counted by video and hour, and never twice", async () => {
  const [a, b] = list.playlist[0].videos.map((v) => v.id), at = Date.now(), batch = { batchId: "b1", plays: [{ campaignId: c1.id, videoId: a, at, count: 3 }, { campaignId: c1.id, videoId: b, at }, { campaignId: c1.id, videoId: "junk", at }, { campaignId: "gone", videoId: a, at }, { campaignId: c1.id, videoId: a, at: at - DAY, count: 2 }, { campaignId: c1.id, videoId: a, at, count: -5 }, null] };
  assert.equal((await sync(batch)).counted, 7); assert.equal((await sync(batch)).counted, 0);
  const { c, days, t } = await mine(); assert.equal(c.totalViews, 7); assert.equal(days.length, 2); assert.deepEqual(days[1].videos, { [a]: 3, [b]: 1 }); assert.equal(days[1].plays, 5); assert.equal(days[1].hours.reduce((x, y) => x + y), 5); assert.equal(t.todayViews, 5);
  await refused(422, "POST", "tablet/sync", { plays: [{ campaignId: c1.id }] }, { jar: false, headers: { "X-Tablet-Key": key } });
});
await test("twenty tablets reporting at once lose nothing", async () => {
  const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => sync({ batchId: `p${i}`, plays: [{ campaignId: c1.id, videoId: list.playlist[0].videos[i % 2].id, at: Date.now(), count: 5 }] }))); assert.equal(rs.reduce((n, r) => n + r.counted, 0), 100);
  const { c, days } = await mine(); assert.equal(c.totalViews, 107); assert.equal(days.reduce((n, d) => n + d.plays, 0), 107);
});
await test("editing a campaign never erases plays", async () => { await Promise.all([ok("PATCH", `campaigns/${c1.id}`, { name: "Edited", totalViews: 0, createdAt: 1 }), sync({ batchId: "e1", plays: [{ campaignId: c1.id, at: Date.now() }] })]); assert.equal((await mine()).c.totalViews, 108); });
await test("QR codes made in the panel: every scan is counted, for links, calls and text", async () => {
  const scan = (id, ua, o = {}) => call("GET", `/q/${id}`, undefined, { jar: false, headers: { "User-Agent": ua, ...o } }), read = async (id) => { const d = await ok("GET", "data"); return { c: d.codes.find((x) => x.id === id), last: d.lastScans[id], log: d.recent.filter((x) => x.codeId === id) }; };
  for (const o of [{ name: "" }, { kind: "upi" }, { target: "javascript:alert(1)" }, { kind: "call", target: "tel:12" }, { kind: "text", target: "" }]) await refused(422, "POST", "codes", { name: "Menu", kind: "link", target: "https://a.in", fields: {}, ...o });
  const id = await ok("POST", "codes", { name: "Menu card", kind: "link", target: "https://a.in/menu", fields: { url: "a.in/menu" } }); assert.match(id, /^[a-z2-9]{8}$/);
  const r = await scan(id, "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)"); assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "https://a.in/menu");
  await scan(id, "Mozilla/5.0 (Linux; Android 14)"); await scan(id, "Googlebot/2.1"); await scan(id, "Mozilla/5.0 (Linux; Android 14)", { "Sec-Purpose": "prefetch" });
  let n = await read(id); assert.equal(n.c.scans, 2); assert.deepEqual(n.c.fields, { url: "a.in/menu" }); assert.deepEqual(n.log.map((x) => x.device), ["Android", "iPhone"]); assert.ok(Date.now() - n.last < 5000);
  await ok("PATCH", `codes/${id}`, { name: "Menu card", kind: "link", target: "https://b.in", fields: {} }); assert.equal((await scan(id, "Mozilla/5.0")).headers.get("location"), "https://b.in"); assert.equal((await read(id)).c.scans, 3);
  const tel = await ok("POST", "codes", { name: "Desk", kind: "call", target: "tel:+919876543210", fields: { phone: "98765 43210" } });
  const p = await scan(tel, "Mozilla/5.0"); assert.equal(p.status, 200); assert.match(p.headers.get("content-type"), /html/); assert.equal((await read(tel)).c.scans, 0);
  assert.deepEqual(await ok("POST", `scan/${tel}`, {}, { jar: false, headers: { "User-Agent": "Mozilla/5.0" } }), { url: "tel:+919876543210", kind: "call", name: "Desk" }); assert.equal((await read(tel)).c.scans, 1);
  await Promise.all(Array.from({ length: 15 }, () => scan(id, "Mozilla/5.0 (Linux; Android 14)"))); assert.equal((await read(id)).c.scans, 18);
  await ok("DELETE", `codes/${id}`); await ok("DELETE", `codes/${tel}`); assert.equal((await scan(id, "Mozilla/5.0")).status, 404); assert.equal((await read(id)).log.length, 0); await refused(404, "DELETE", `codes/${id}`);
});
await test("QR scan opens the link and is counted; previews are not", async () => {
  const go = (ua, method = "GET") => call(method, `/q/${c1.id}`, undefined, { jar: false, headers: { "User-Agent": ua } });
  const r = await go("Mozilla/5.0 (Linux; Android 14)"); assert.equal(r.status, 302); assert.equal(r.headers.get("location"), c1.checkoutUrl); assert.match(r.headers.get("cache-control"), /no-store/);
  assert.equal((await go("WhatsApp/2.23")).status, 302); await go("Googlebot/2.1"); await go("Mozilla/5.0", "HEAD");
  const { days } = await mine(); assert.equal(days.reduce((n, d) => n + d.scans, 0), 1); assert.equal(days.at(-1).scanHours.reduce((a, b) => a + b), 1);
  const [a] = list.playlist[0].videos.map((v) => v.id), from = (qs) => call("GET", `/q/${c1.id}?${qs}`, undefined, { jar: false, headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14)" } });
  assert.equal((await from(`a=${a}&t=hyd-cab-1`)).headers.get("location"), c1.checkoutUrl); await from(`a=${a}&t=ghost`); await from("a[]=1&t[]=2"); await from("a='--&t=%00");
  const d = await ok("GET", "data"); assert.equal(d.adScans[c1.id][a], 2); assert.deepEqual(d.recent.slice(0, 4).map((x) => [x.videoId, x.tabletId]), [["", ""], ["", ""], [a, ""], [a, "hyd-cab-1"]]); assert.equal((await ok("GET", `report/${c1.id}`, undefined, { jar: false })).adScans[a], 2);
  const none = await call("GET", "/q/nope", undefined, { jar: false }); assert.equal(none.status, 404); assert.match(none.data, /<div id="root">/);
});
await test("each ad has its own QR code, and the campaign adds them up: 120 + 80 + 50 = 250", async () => {
  const c = camp({ videoUrls: ["https://x.in/1.mp4", "https://x.in/2.mp4", "https://x.in/3.mp4"], checkoutUrl: "" }), ids = c.videoUrls.map((u) => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(u)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return `v${h.toString(16).padStart(8, "0")}`; });
  const to = ["https://one.in/menu?x=1&y=2", "https://two.in/", "https://three.in/shop"], scan = (a, q = "&t=hyd-cab-1") => call("GET", `/q/${c.id}${a ? `?a=${a}${q}` : ""}`, undefined, { jar: false, headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14)" } });
  for (const l of ["javascript:alert(1)", "upi://pay?pa=x@y", `${BASE}/q/${c.id}?a=${ids[0]}`, "two.in"]) await refused(422, "POST", "campaigns", { ...c, adLinks: { [ids[0]]: l } });
  await ok("POST", "campaigns", { ...c, adLinks: { [ids[0]]: to[0], [ids[1]]: to[1], junk: "https://no.in", v00000000: "https://not-in-campaign.in" } });
  const read = async () => { const d = await ok("GET", "data"); return { c: d.campaigns.find((x) => x.id === c.id), by: d.adScans[c.id] ?? {}, days: d.days.filter((x) => x.campaignId === c.id), last: d.lastScans }; }, mine = async () => (await sync()).playlist.find((x) => x.campaignId === c.id);
  assert.deepEqual((await read()).c.adLinks, { [ids[0]]: to[0], [ids[1]]: to[1] });
  let p = await mine(); assert.equal(p.scanUrl, null); assert.equal(p.videos[2].scanUrl, null); assert.match(p.videos[0].scanUrl, /\/q\//); assert.equal((await scan(ids[2])).status, 404); assert.equal((await scan("")).status, 404);
  await ok("PATCH", `campaigns/${c.id}`, { adLinks: { [ids[0]]: to[0], [ids[1]]: to[1], [ids[2]]: to[2] } }); p = await mine(); assert.ok(p.scanUrl); // the older app shows every ad's code too
  for (let i = 0; i < 3; i++) assert.equal((await scan(ids[i])).headers.get("location"), to[i]);
  const more = [119, 79, 49].flatMap((n, i) => Array(n).fill(ids[i])); while (more.length) await Promise.all(more.splice(0, 25).map((a) => scan(a)));
  const r = await read(); assert.deepEqual(ids.map((i) => r.by[i]), [120, 80, 50]); assert.equal(r.days.reduce((n, d) => n + d.scans, 0), 250); assert.deepEqual(ids.map((i) => r.days.reduce((n, d) => n + (d.adScans[i] ?? 0), 0)), [120, 80, 50]); assert.ok(Date.now() - r.last[`${c.id}/${ids[1]}`] < 60000);
  const pub = await ok("GET", `report/${c.id}`, undefined, { jar: false }); assert.deepEqual(ids.map((i) => pub.adScans[i]), [120, 80, 50]);
  await ok("PATCH", `campaigns/${c.id}`, { checkoutUrl: "https://all.in", adLinks: { [ids[0]]: to[0] } }); assert.equal((await scan(ids[1])).headers.get("location"), "https://all.in"); assert.equal((await scan(ids[0])).headers.get("location"), to[0]); assert.equal((await scan("")).headers.get("location"), "https://all.in");
  await ok("PATCH", `campaigns/${c.id}`, { videoUrls: [c.videoUrls[1]] }); assert.deepEqual((await read()).c.adLinks, {}); assert.equal((await scan(ids[0])).headers.get("location"), to[0]); // a tablet may still show the removed ad for a moment
  await ok("DELETE", `campaigns/${c.id}`); assert.equal((await scan(ids[0])).status, 404); assert.deepEqual((await read()).by, {});
});
await test("tablets are told about a change at once, and only about changes that matter to them", async () => {
  const look = async () => { const r = await call("GET", "/pulse.txt", undefined, { jar: false }); assert.equal(r.status, 200); assert.match(r.data, /^[0-9a-f]{16}$/); assert.match(r.headers.get("cache-control"), /no-store/); return r.data; }, c = camp();
  const changes = async (yes, what, f) => { const a = await look(); await f(); assert.equal((await look()) !== a, yes, what); }; await ok("POST", "campaigns", c);
  await changes(true, "edit", () => ok("PATCH", `campaigns/${c.id}`, { name: "Again" })); await changes(true, "area", () => ok("PATCH", `areas/${area}`, { name: "Gachibowli" })); await changes(true, "delete", () => ok("DELETE", `campaigns/${c.id}`));
  await changes(false, "refused", () => refused(404, "PATCH", "campaigns/none", { name: "x" })); await changes(false, "sync", () => sync()); await changes(false, "read", () => ok("GET", "data"));
  await changes(false, "stranger", () => refused(401, "DELETE", "campaigns/x", {}, { jar: false }));
});
await test("Google Maps key: only admins set it, reports carry it", async () => {
  const k = `AIza${"x".repeat(35)}`; await refused(401, "POST", "settings", { mapsKey: k }, { jar: false }); await refused(422, "POST", "settings", { mapsKey: "<script>" });
  await ok("POST", "settings", { mapsKey: k }); await ok("POST", "settings", { mapsKey: k }); assert.equal((await ok("GET", "data")).mapsKey, k); assert.equal((await ok("GET", `report/${c1.id}`, undefined, { jar: false })).mapsKey, k);
  await ok("POST", "settings", { mapsKey: "" }); assert.equal((await ok("GET", "data")).mapsKey, "");
});
await test("client report: right tablets, rounded position, nothing private", async () => {
  const r = await ok("GET", `report/${c1.id}`, undefined, { jar: false }); assert.deepEqual(r.devices.map((d) => d.id), ["hyd-cab-1"]); assert.deepEqual(Object.keys(r.devices[0]).sort(), ["id", "lastSeenAt", "lat", "lng", "locationAt", "model"]); assert.equal(r.devices[0].lat, 17.45); assert.equal(r.campaign.totalViews, 108);
  await refused(404, "GET", "report/none", undefined, { jar: false });
});
await test("a save brings the new data back, with only the last two days of history", async () => {
  const c = camp(), made = await ok("POST", "campaigns?fresh=1", c), day = (d) => d.days.filter((x) => x.campaignId === c.id).map((x) => x.plays);
  assert.ok(made.data.campaigns.some((x) => x.id === c.id));
  for (const [ago, count] of [[30, 4], [1, 5], [0, 6]]) await sync({ batchId: `h${ago}`, plays: [{ campaignId: c.id, videoId: list.playlist[0].videos[0].id, at: Date.now() - ago * DAY, count }] });
  assert.deepEqual(day(await ok("GET", "data")), [4, 5, 6]); assert.deepEqual(day(await ok("GET", "data?recent=1")), [5, 6]);
  assert.ok(!(await ok("DELETE", `campaigns/${c.id}?fresh=1`)).data.campaigns.some((x) => x.id === c.id));
  const no = await call("POST", "scan/none?fresh=1", undefined, { jar: false }); assert.equal(no.data.data, undefined); // nothing extra for visitors
});
await test("paused, finished, moved and deleted ads leave the tablet", async () => {
  const n = async () => (await sync()).playlist.length; assert.equal(await n(), 1);
  await ok("PATCH", `campaigns/${c1.id}`, { isActive: false }); assert.equal(await n(), 0); await ok("PATCH", `campaigns/${c1.id}`, { isActive: true, targetViews: 50 }); assert.equal(await n(), 0);
  await ok("PATCH", `campaigns/${c1.id}`, { targetViews: 999999999, areaIds: ["a-2"] }); assert.equal(await n(), 0); await ok("PATCH", `campaigns/${c1.id}`, { areaIds: ["all"], endDate: Date.now() - 1 }); assert.equal(await n(), 0);
  await ok("PATCH", `campaigns/${c1.id}`, { endDate: Date.now() + DAY, videoUrls: ["https://x.in/b.mp4"] }); assert.deepEqual((await sync()).playlist[0].videos.map((v) => v.url), ["https://x.in/b.mp4"]);
  await ok("DELETE", `campaigns/${c1.id}`); assert.equal(await n(), 0); await refused(404, "DELETE", `campaigns/${c1.id}`); assert.equal((await ok("GET", "data")).days.length, 0); await ok("DELETE", `areas/${area}`);
});
await test("tablet roles: user1 and the last admin are protected", async () => {
  await ok("PATCH", "tablets/hyd-cab-1", { isAdmin: true }); await refused(409, "PATCH", "tablets/hyd-cab-1", { isAdmin: false }); await refused(409, "DELETE", "tablets/hyd-cab-1");
  await ok("POST", "tablets", { id: "user1" }); await refused(409, "DELETE", "tablets/user1"); await ok("DELETE", "tablets/hyd-cab-1"); await refused(401, "POST", "tablet/sync", {}, { jar: false, headers: { "X-Tablet-Key": key } });
});
await test("admins: add, change password, other sessions end, remove", async () => {
  await ok("POST", "admins", { email: "b@test.in", password: pw }); await refused(409, "POST", "admins", { email: "B@test.in", password: pw }); const first = cookie;
  await signIn("a@test.in", pw); const second = cookie; const next = `${pw}-new`; await refused(403, "POST", "password", { current: "nope", next }); await refused(422, "POST", "password", { current: pw, next: "short" }); await ok("POST", "password", { current: pw, next }); await ok("GET", "data");
  cookie = first; await refused(401, "GET", "data"); cookie = second; const all = await ok("GET", "admins"); await refused(409, "DELETE", `admins/${all.find((x) => x.email === "a@test.in").id}`); await ok("DELETE", `admins/${all.find((x) => x.email === "b@test.in").id}`); assert.equal((await signIn("b@test.in", pw)).status, 401);
  cookie = second; await ok("POST", "logout"); await refused(401, "GET", "data");
});
await test("password guessing is stopped", async () => { let last; for (let i = 0; i < 6; i++) last = await signIn("a@test.in", "wrong-password"); assert.equal(last.status, 429); });
await test("server files are not readable, panel pages open", async () => {
  for (const p of ["/api/schema.sql", "/api/install.php", "/qwick-config.php", "/../qwick-config.php"]) { const r = await call("GET", p, undefined, { jar: false }); assert.ok(!/CREATE TABLE|db_password|<\?php/.test(String(r.data)), p); }
  for (const p of ["/", "/campaigns/x", "/report/x", "/qr"]) { const r = await call("GET", p, undefined, { jar: false }); assert.equal(r.status, 200, p); assert.match(r.data, /<div id="root">/); }
});
console.log(`${passed} passed`);
