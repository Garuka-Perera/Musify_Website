// Friends, private messages, community chat, Charts, profile pictures and Jams: the same Firestore
// layout as the Android, iPhone and Windows apps, so everyone meets in the same place.
import { fs, runQuery, batchGet, fields, idOf, F, uid, profile, events, FS } from "./cloud.js";
import { store, weekKey, dayKey, shrinkImage, Emitter } from "./util.js";

export const bus = new Emitter();
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const me = () => { const u = uid(); if (!u) throw new Error("Sign in to your Tunvy account first."); return u; };
const rand = (n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => LETTERS[x % LETTERS.length]).join("");
const textDoc = (text) => ({ fields: { text: F.s(text), updatedAt: F.i(Date.now()) } });
const textOf = (doc) => { try { return JSON.parse(fields(doc).text || "null"); } catch { return null; } };
export const pretty = (code) => (code?.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code || "");

// ---------- Friends: users/{uid}/public/card, users/{uid}/friends/{fid}, users/{uid}/requests/{from}, codes/{CODE} ----------
let myCard = null;
async function readCard(id) {
  const { status, data } = await fs("GET", `users/${id}/public/card`);
  if (status !== 200) return null;
  const c = textOf(data); return c ? { ...c, uid: id } : null;
}
async function newCode(id) {
  for (let i = 0; i < 6; i++) {
    const code = rand(8);
    const { status } = await fs("PATCH", `codes/${code}?currentDocument.exists=false`, { fields: { uid: F.s(id) } });
    if (status >= 200 && status < 300) return code;
    if (![400, 409, 412].includes(status)) throw new Error(status === 403 ? "Friends need the latest Firebase rules." : `Couldn't make a friend code (${status}).`);
  }
  throw new Error("Couldn't make a friend code. Try again.");
}
/** Saves your card (name, colour, picture, what you're playing). Makes your friend code the first time. */
export async function publishCard(np) {
  const id = me(), p = profile(); if (!p) return null;
  if (!myCard) myCard = await readCard(id);
  // Same card as the apps (the picture is the profile's 256 px copy).
  const card = { uid: id, name: p.name, color: p.color, photo: p.photo || null, code: myCard?.code || (await newCode(id)), np: np || null, updatedAt: Date.now() };
  const { status } = await fs("PATCH", `users/${id}/public/card`, textDoc(JSON.stringify(card)));
  if (status < 200 || status > 299) throw new Error(status === 403 ? "Friends need the latest Firebase rules." : `Couldn't save your card (${status}).`);
  myCard = card; return card;
}
export async function myCode() { if (!myCard) myCard = await readCard(me()); if (!myCard?.code) await publishCard(null); return myCard.code; }

export async function addFriend(input) {
  const id = me();
  const code = String(input).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 6) throw new Error("Type your friend's code, like ABCD-2345.");
  const { status, data } = await fs("GET", `codes/${code}`);
  if (status === 404) throw new Error("No one has that code. Check it and try again.");
  if (status !== 200) throw new Error(`Couldn't look up that code (${status}).`);
  const friend = fields(data).uid;
  if (!friend) throw new Error("That code isn't linked to an account.");
  if (friend === id) throw new Error("That's your own code.");
  let r = await fs("PATCH", `users/${id}/friends/${friend}`, { fields: { at: F.i(Date.now()) } });
  if (r.status < 200 || r.status > 299) throw new Error(`Couldn't add them (${r.status}).`);
  const p = profile();
  r = await fs("PATCH", `users/${friend}/requests/${id}`, textDoc(JSON.stringify({ name: p?.name || "Friend", color: p?.color || "#B591FF", photo: p?.photo?.startsWith("https://") ? p.photo : null })));
  if (r.status < 200 || r.status > 299) throw new Error(`Couldn't send the request (${r.status}).`);
}
export async function requests() {
  const { status, data } = await fs("GET", `users/${me()}/requests?pageSize=100`);
  if (status !== 200) return [];
  return (data?.documents || []).map((d) => ({ uid: idOf(d), ...(textOf(d) || {}) })).filter((r) => r.name);
}
export async function answer(from, accept) {
  const id = me();
  if (accept) await fs("PATCH", `users/${id}/friends/${from}`, { fields: { at: F.i(Date.now()) } });
  await fs("DELETE", `users/${id}/requests/${from}`);
}
export async function removeFriend(friend) {
  const id = me();
  await fs("DELETE", `users/${id}/friends/${friend}`);
  fs("DELETE", `users/${friend}/friends/${id}`).catch(() => {});
}
export async function friends() {
  const { status, data } = await fs("GET", `users/${me()}/friends?pageSize=300`);
  if (status !== 200) return [];
  const ids = (data?.documents || []).map(idOf);
  return Promise.all(ids.map(async (id) => ({ uid: id, card: await readCard(id).catch(() => null) })));
}
export function activityText(np) {
  if (!np?.song) return null;
  const age = Date.now() - (np.at || 0);
  if (np.playing && age < 3 * 60_000) return { live: true, text: `${np.song.title} · ${np.song.artist}` };
  const ago = age < 3_600_000 ? `${Math.max(1, Math.floor(age / 60_000))}m` : age < 86_400_000 ? `${Math.floor(age / 3_600_000)}h` : `${Math.floor(age / 86_400_000)}d`;
  return { live: false, text: `${np.song.title} · ${ago} ago` };
}

// ---------- Profile pictures everyone can see: avatars/{uid} (96 px) ----------
const photos = new Map(); const fetched = new Map();
export const photoOf = (id) => photos.get(id) || null;
export async function wantPhotos(ids) {
  if (!uid()) return;
  const now = Date.now();
  const need = [...new Set(ids)].filter((id) => id && now - (fetched.get(id) || 0) > 86_400_000).slice(0, 100);
  if (!need.length) return;
  need.forEach((id) => fetched.set(id, now));
  const docs = await batchGet(need.map((id) => `avatars/${id}`)).catch(() => []);
  for (const d of docs) photos.set(idOf(d), fields(d).photo || null);
  bus.emit("photos");
}
export async function publishMyPhoto(photo) {
  const id = me(), p = profile();
  if (!photo) { await fs("DELETE", `avatars/${id}`); photos.delete(id); return; }
  const small = photo.startsWith("http") ? photo : await shrinkImage(photo, 96, 0.8);
  await fs("PATCH", `avatars/${id}`, { fields: { photo: F.s(small), name: F.s(p?.name || ""), at: F.i(Date.now()) } });
  photos.set(id, small); bus.emit("photos");
}

// ---------- Private messages: dms/{a_b} + dms/{a_b}/messages, inbox/{uid} doorbell ----------
export const pairOf = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
const DM_HINT = "Private messages need the latest Firebase rules.";
export async function conversations() {
  const id = me();
  const docs = await runQuery("", { from: [{ collectionId: "dms" }], where: { fieldFilter: { field: { fieldPath: "members" }, op: "ARRAY_CONTAINS", value: F.s(id) } }, limit: 60 })
    .catch((e) => { throw e.status === 403 ? new Error(DM_HINT) : e; });
  return docs.map((d) => {
    const f = fields(d), other = (f.members || []).find((m) => m !== id) || "";
    return { pair: idOf(d), other, otherName: f.names?.[other] || "Friend", otherColor: f.colors?.[other] || "#B591FF", lastText: f.lastText || "", lastFrom: f.lastFrom || "", lastAt: Number(f.lastAt) || 0 };
  }).sort((a, b) => b.lastAt - a.lastAt);
}
export async function messages(other, since = 0) {
  const pair = pairOf(me(), other);
  const q = { from: [{ collectionId: "messages" }], orderBy: [{ field: { fieldPath: "at" }, direction: "DESCENDING" }], limit: 80 };
  if (since > 0) q.where = { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN", value: F.i(since) } };
  const docs = await runQuery(`dms/${pair}`, q).catch((e) => { throw e.status === 403 ? new Error(DM_HINT) : e; });
  return docs.map((d) => { const f = fields(d); return { id: idOf(d), from: f.from || "", text: f.text || "", at: Number(f.at) || 0 }; }).reverse();
}
export async function sendMessage(other, otherName, otherColor, text) {
  const id = me(), p = profile();
  const clean = String(text).trim().slice(0, 1000);
  if (!clean) throw new Error("Type a message.");
  const pair = pairOf(id, other), now = Date.now();
  const r = await fs("POST", `dms/${pair}/messages`, { fields: { from: F.s(id), text: F.s(clean), at: F.i(now) } });
  if (r.status === 403) throw new Error("You can message friends who added you back.");
  if (r.status < 200 || r.status > 299) throw new Error(`Couldn't send (${r.status}).`);
  const members = [id, other].sort();
  activeUntil = Date.now() + 10 * 60_000;
  await Promise.all([
    fs("PATCH", `inbox/${other}`, { fields: { at: F.i(now), from: F.s(id) } }).catch(() => {}),
    fs("PATCH", `dms/${pair}`, { fields: {
      members: F.arr(members.map(F.s)),
      names: F.map({ [id]: F.s(p?.name || "Me"), [other]: F.s(otherName || "Friend") }),
      colors: F.map({ [id]: F.s(p?.color || "#B591FF"), [other]: F.s(otherColor || "#B591FF") }),
      lastText: F.s(clean.slice(0, 120)), lastFrom: F.s(id), lastAt: F.i(now),
    } }).catch(() => {}),
  ]);
}
// Doorbell: one tiny read, checked every 2.5 s with Messages open, 6 s after chatting, else 20 s.
export let watching = 0, activeUntil = 0, lastRing = 0;
export const watch = (on) => { watching = Math.max(0, watching + (on ? 1 : -1)); };
export async function checkInbox() {
  if (!uid()) return;
  const { status, data } = await fs("GET", `inbox/${uid()}`).catch(() => ({}));
  if (status !== 200) return;
  const f = fields(data), at = Number(f.at) || 0;
  const seen = store.get("inboxSeen", 0);
  // The first check only notes where things stand; a ring is a message that arrives after that.
  if (at > lastRing) { const first = !lastRing; if (!first) activeUntil = Date.now() + 10 * 60_000; lastRing = at; if (!first) bus.emit("ring", { at, from: f.from }); }
  if (at > seen) { bus.emit("unread", true); }
}
export const markRead = () => { store.set("inboxSeen", lastRing || Date.now()); bus.emit("unread", false); };
export function doorbellEvery() {
  if (watching > 0) return 2500;
  if (Date.now() < activeUntil) return 6000;
  return document.hidden ? 60_000 : 20_000;
}

// ---------- Community chat: community/{id}, roles/{uid} ----------
let roles = {}, rolesAt = 0;
export async function loadRoles() {
  if (Date.now() - rolesAt < 5 * 60_000) return roles;
  const { status, data } = await fs("GET", "roles?pageSize=300").catch(() => ({}));
  if (status === 200) { roles = Object.fromEntries((data?.documents || []).map((d) => [idOf(d), fields(d).role || ""])); rolesAt = Date.now(); }
  return roles;
}
export const roleOf = (id) => roles[id] || "";
export async function community(since = 0) {
  await loadRoles();
  const q = { from: [{ collectionId: "community" }], orderBy: [{ field: { fieldPath: "at" }, direction: "DESCENDING" }], limit: since > 0 ? 40 : 80 };
  if (since > 0) q.where = { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN", value: F.i(since) } };
  const docs = await runQuery("", q).catch((e) => { throw e.status === 403 ? new Error("You can't read the community chat right now.") : e; });
  return docs.map((d) => { const f = fields(d); return { id: idOf(d), uid: f.uid || "", name: f.name || "?", color: f.color || "#B591FF", photo: f.photo || null, text: f.text || "", image: f.image || null, at: Number(f.at) || 0, role: roles[f.uid] || "" }; }).reverse();
}
export async function postCommunity(text) {
  const id = me(), p = profile();
  const clean = String(text).trim().slice(0, 500);
  if (!clean) throw new Error("Type a message.");
  const flds = { uid: F.s(id), name: F.s(p?.name || "Me"), color: F.s(p?.color || "#B591FF"), text: F.s(clean), at: F.i(Date.now()) };
  if (p?.photo?.startsWith("https://")) flds.photo = F.s(p.photo);
  const { status } = await fs("POST", "community", { fields: flds });
  if (status === 403) throw new Error("You can't post right now (you may be muted).");
  if (status < 200 || status > 299) throw new Error(`Couldn't post (${status}).`);
}
export async function deleteCommunity(id) { const { status } = await fs("DELETE", `community/${id}`); if (status >= 300) throw new Error("Couldn't delete."); }

// ---------- Listening time + Charts: users/{uid}/data/listening, boards/{dKEY|wKEY|all}/people/{uid} ----------
const L = () => store.get("listening", {});
export function countSecond() {
  const l = L(), d = dayKey(), w = weekKey();
  l[d] = Math.min(18 * 3600, (l[d] || 0) + 1); l[w] = (l[w] || 0) + 1; l.all = (l.all || 0) + 1;
  for (const k of Object.keys(l)) if (/^[dw]\d/.test(k) && k !== d && k !== w) delete l[k];
  store.set("listening", l);
}
export function minutes() { const l = L(); return { day: Math.floor((l[dayKey()] || 0) / 60), week: Math.floor((l[weekKey()] || 0) / 60), all: Math.floor((l.all || 0) / 60) }; }
export const hidden = () => !!store.get("boardsHidden", false);
export function setHidden(v) { store.set("boardsHidden", !!v); publishMinutes(true); }

let restored = false;
async function restoreListening() {
  const id = uid(); if (!id) return;
  const d = dayKey(), w = weekKey();
  let day = 0, week = 0, all = 0, reached = false;
  try {
    const { status, data } = await fs("GET", `users/${id}/data/listening`);
    if (status === 200) {
      const f = fields(data);
      if (f.dayKey === d) day = Number(f.day) || 0;
      if (f.weekKey === w) week = Number(f.week) || 0;
      all = Number(f.all) || 0;
      if (f.hidden) store.set("boardsHidden", true);
    }
    reached = status === 200 || status === 404;
  } catch {}
  const docs = await batchGet([`boards/${d}/people/${id}`, `boards/${w}/people/${id}`, `boards/all/people/${id}`]).catch(() => []);
  for (const doc of docs) {
    const key = doc.name.split("/").slice(-3)[0], sec = (Number(fields(doc).minutes) || 0) * 60;
    if (key === d) day = Math.max(day, sec); else if (key === w) week = Math.max(week, sec); else all = Math.max(all, sec);
  }
  const l = L();
  l[d] = Math.max(l[d] || 0, day); l[w] = Math.max(l[w] || 0, week); l.all = Math.max(l.all || 0, all);
  store.set("listening", l);
  if (reached) restored = true;
}
export async function publishMinutes(force = false) {
  const id = uid(), p = profile(); if (!id || !p) return;
  if (!restored) await restoreListening();
  if (!restored) return; // never overwrite the account's minutes with this browser's alone
  const l = L(), hide = hidden();
  await fs("PATCH", `users/${id}/data/listening`, { fields: {
    day: F.i(l[dayKey()] || 0), dayKey: F.s(dayKey()), week: F.i(l[weekKey()] || 0), weekKey: F.s(weekKey()),
    all: F.i(l.all || 0), hidden: F.b(hide), updatedAt: F.i(Date.now()),
  } }).catch(() => {});
  if (hide) return;
  const m = minutes();
  for (const [key, value] of [[dayKey(), m.day], [weekKey(), m.week], ["all", m.all]]) {
    if (value <= 0 && !force) continue;
    const flds = { name: F.s(p.name), color: F.s(p.color), minutes: F.i(value), updatedAt: F.i(Date.now()) };
    if (p.photo?.startsWith("https://")) flds.photo = F.s(p.photo);
    fs("PATCH", `boards/${key}/people/${id}`, { fields: flds }).catch(() => {});
  }
}
export async function board(period) {
  const key = period === "day" ? dayKey() : period === "week" ? weekKey() : "all";
  const { status, data } = await fs("POST", `${FS}/boards/${key}:runQuery`, { structuredQuery: { from: [{ collectionId: "people" }], orderBy: [{ field: { fieldPath: "minutes" }, direction: "DESCENDING" }], limit: 50 } });
  if (status === 403) throw new Error("Firebase refused to show the leaderboard (403).");
  if (status !== 200) throw new Error(`Couldn't load the leaderboard (${status}).`);
  return (data || []).map((x) => x.document).filter(Boolean).map((d) => { const f = fields(d); return { uid: idOf(d), name: f.name || "?", color: f.color || "#B591FF", photo: f.photo || null, minutes: Number(f.minutes) || 0 }; });
}

// ---------- Jams: jams/{CODE} {host, hostName, song (JSON), position, playing, at} ----------
export async function startJam(song, position, playing) { me(); const code = rand(6); await updateJam(code, song, position, playing); return code; }
export async function updateJam(code, song, position, playing) {
  const id = me(), p = profile();
  const flds = { host: F.s(id), hostName: F.s(p?.name || "Host"), position: F.d(position || 0), playing: F.b(playing), at: F.i(Date.now()) };
  if (song) flds.song = F.s(JSON.stringify(song));
  const { status } = await fs("PATCH", `jams/${code}`, { fields: flds });
  if (status < 200 || status > 299) throw new Error(`Couldn't update the Jam (${status}).`);
}
export async function readJam(code) {
  me();
  const c = String(code).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const { status, data } = await fs("GET", `jams/${c}`);
  if (status !== 200) return null;
  const f = fields(data);
  let song = null; try { song = f.song ? JSON.parse(f.song) : null; } catch {}
  return { code: c, host: f.host || "", hostName: f.hostName || "", song, position: Number(f.position) || 0, playing: !!f.playing, at: Number(f.at) || 0 };
}
export const endJam = (code) => fs("DELETE", `jams/${code}`).catch(() => {});

events.on("auth", (on) => { if (!on) { myCard = null; restored = false; photos.clear(); fetched.clear(); } });
