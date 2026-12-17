// Tunvy accounts on the web: the same Firebase project, documents and sync rules as the Android,
// iPhone and Windows apps, so one account works everywhere.
//   users/{uid}/data/profile          {text: JSON {name,color,createdAt,photo}, updatedAt, parts}
//   users/{uid}/data/library + -N     the library JSON split into parts
import { FIREBASE } from "./config.js";
import { Emitter, store } from "./util.js";

export const FS = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents`;
const FS_DOCS = `projects/${FIREBASE.projectId}/databases/(default)/documents`;
const COLORS = ["#B591FF", "#1ED760", "#FF8A65", "#4FC3F7", "#F06292", "#FFD54F", "#81C784", "#BA68C8"];

const FRIENDLY = {
  EMAIL_EXISTS: "An account with this email already exists. Sign in instead.",
  EMAIL_NOT_FOUND: "No account uses this email.",
  INVALID_PASSWORD: "Wrong email or password.",
  INVALID_LOGIN_CREDENTIALS: "Wrong email or password.",
  INVALID_EMAIL: "That email address doesn't look right.",
  WEAK_PASSWORD: "Use a password of at least 6 characters.",
  USER_DISABLED: "This account has been disabled.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Too many tries. Wait a few minutes and try again.",
  TOKEN_EXPIRED: "Please sign in again.",
  USER_NOT_FOUND: "This account no longer exists. Please sign in again.",
  INVALID_IDP_RESPONSE: "Google sign-in didn't go through. Try again.",
};

export const events = new Emitter();

// ---------- Library (kept in this browser, synced with the account) ----------
const emptyLibrary = () => ({ likes: [], playlists: [], history: [], excluded: [], wrapped: {}, wrappedSeen: {}, followed: [] });
/** Drops anything malformed so one bad entry from an old device can't break a screen. */
function tidyLibrary(l) {
  const ok = (s) => s && typeof s.url === "string" && typeof s.title === "string";
  const fix = (s) => ({ ...s, artist: String(s.artist ?? ""), title: String(s.title) });
  const out = { ...emptyLibrary(), ...(l || {}) };
  out.likes = (Array.isArray(out.likes) ? out.likes : []).filter(ok).map(fix);
  out.history = (Array.isArray(out.history) ? out.history : []).filter((x) => ok(x?.song)).map((x) => ({ ...x, song: fix(x.song) }));
  out.playlists = (Array.isArray(out.playlists) ? out.playlists : []).filter((p) => p && p.id != null).map((p) => ({ ...p, id: String(p.id), name: String(p.name ?? "Playlist"), songs: (Array.isArray(p.songs) ? p.songs : []).filter(ok).map(fix) }));
  out.followed = (Array.isArray(out.followed) ? out.followed : []).map((a) => (typeof a === "string" ? { name: a, artwork: null, at: 0 } : a)).filter((a) => a && typeof a.name === "string" && a.name);
  return out;
}
let lib = tidyLibrary(store.get("library", {}));
let link = store.get("cloud", null); // {uid,email,name,color,photo,lastSyncedAt,pushedHash}
let auth = store.get("auth", null);  // {uid,email,refresh}
let token = null;

export const library = () => lib;
export const profile = () => link;
export const uid = () => auth?.uid || null;
export const signedIn = () => !!auth;

export function updateLibrary(change) {
  lib = change(structuredClone(lib));
  store.set("library", lib);
  events.emit("library", lib);
  scheduleSync();
}
function setLink(next) { link = next; store.set("cloud", next); events.emit("profile", next); }

// ---------- HTTP ----------
async function post(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const obj = await r.json().catch(() => ({}));
  if (!r.ok) {
    const key = String(obj?.error?.message || r.status).split(/[ :]/)[0];
    throw new Error(FRIENDLY[key] || `Account error: ${key}`);
  }
  return obj;
}
const identity = (m) => `https://identitytoolkit.googleapis.com/v1/accounts:${m}?key=${FIREBASE.apiKey}`;

async function idToken() {
  if (!auth) throw new Error("Sign in first.");
  if (token && token.until > Date.now() + 60_000) return token.value;
  const r = await post(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE.apiKey}`, { grant_type: "refresh_token", refresh_token: auth.refresh })
    .catch((e) => { if (/sign in again|no longer exists/i.test(e.message)) signOut(); throw e; });
  token = { value: r.id_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
  if (r.refresh_token && r.refresh_token !== auth.refresh) { auth = { ...auth, refresh: r.refresh_token }; store.set("auth", auth); }
  return token.value;
}

/** An authorised Firestore call. Returns {status, data}. */
export async function fs(method, path, body) {
  const url = path.startsWith("http") ? path : `${FS}/${path}`;
  const r = await fetch(url, {
    method, headers: { Authorization: `Bearer ${await idToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  return { status: r.status, data };
}
export async function runQuery(parentPath, structuredQuery) {
  const parent = parentPath ? `${FS}/${parentPath}` : FS;
  const { status, data } = await fs("POST", `${parent}:runQuery`, { structuredQuery });
  if (status !== 200) { const e = new Error(status === 403 ? "Firebase refused (403)." : `Couldn't load (${status}).`); e.status = status; throw e; }
  return (data || []).map((x) => x.document).filter(Boolean);
}
export async function batchGet(paths) {
  if (!paths.length) return [];
  const { status, data } = await fs("POST", `${FS}:batchGet`, { documents: paths.map((p) => `${FS_DOCS}/${p}`) });
  if (status !== 200) return [];
  return (data || []).map((x) => x.found).filter(Boolean);
}

// Firestore value helpers
export const F = {
  s: (v) => ({ stringValue: String(v) }),
  i: (v) => ({ integerValue: String(Math.round(v)) }),
  d: (v) => ({ doubleValue: Number(v) }),
  b: (v) => ({ booleanValue: !!v }),
  arr: (list) => ({ arrayValue: { values: list } }),
  map: (obj) => ({ mapValue: { fields: obj } }),
};
export function read(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(read);
  if ("mapValue" in v) return fields(v.mapValue);
  return undefined;
}
export function fields(doc) { const out = {}; for (const [k, v] of Object.entries(doc?.fields || {})) out[k] = read(v); return out; }
export const idOf = (doc) => String(doc?.name || "").split("/").pop();

// ---------- users/{uid}/data/{name} = {text, updatedAt, parts} ----------
async function readDoc(name) {
  const { status, data } = await fs("GET", `users/${auth.uid}/data/${name}`);
  if (status === 404) return null;
  if (status < 200 || status > 299) throw new Error(`Cloud read failed (${status}).`);
  const f = fields(data);
  return { text: f.text || "", updatedAt: Number(f.updatedAt) || 0, parts: Number(f.parts) || 0 };
}
async function writeDoc(name, text, updatedAt, parts = 0) {
  const { status } = await fs("PATCH", `users/${auth.uid}/data/${name}`, { fields: { text: F.s(text), updatedAt: F.i(updatedAt), parts: F.i(parts) } });
  if (status < 200 || status > 299) throw new Error(`Cloud save failed (${status}).`);
}
async function readLibraryDoc() {
  const meta = await readDoc("library");
  if (!meta || meta.parts <= 0) return null;
  const parts = await Promise.all([...Array(meta.parts).keys()].map((i) => readDoc(`library-${i}`)));
  if (parts.some((p) => !p || p.updatedAt !== meta.updatedAt)) return null;
  const data = JSON.parse(parts.map((p) => p.text).join(""));
  return data.v === 1 ? data : null;
}
async function writeLibraryDoc(data) {
  const text = JSON.stringify(data);
  const parts = text.match(/[\s\S]{1,250000}/g) || [""];
  for (let i = 0; i < parts.length; i++) await writeDoc(`library-${i}`, parts[i], data.updatedAt);
  await writeDoc("library", "", data.updatedAt, parts.length);
}
async function readProfile() {
  const d = await readDoc("profile");
  try { return d?.text ? JSON.parse(d.text) : null; } catch { return null; }
}
const saveProfile = (p) => writeDoc("profile", JSON.stringify(p), Date.now());

// ---------- Sync rules (same as the apps) ----------
const online = (s) => !String(s?.url || "").startsWith("local:");
const byUrl = (list) => { const seen = new Set(); return list.filter((s) => s?.url && !seen.has(s.url) && seen.add(s.url)); };
const DEVICE = "Web · " + (navigator.userAgentData?.platform || (/(Android|iPhone|iPad|Mac|Windows|Linux)/.exec(navigator.userAgent)?.[1] ?? "Browser"));

function payloadOf(d, updatedAt = Date.now()) {
  return {
    v: 1, updatedAt, device: DEVICE,
    likes: d.likes.filter(online),
    playlists: d.playlists.map((p) => ({ ...p, cover: p.cover && !String(p.cover).startsWith("file:") ? p.cover : null, songs: p.songs.filter(online) })),
    history: d.history.filter((h) => online(h.song)).slice(0, 500),
    excluded: d.excluded, wrapped: d.wrapped, wrappedSeen: d.wrappedSeen,
    followed: (d.followed || []).map((a) => ({ ...a, artwork: a.artwork?.startsWith("https://") ? a.artwork : null })),
  };
}
function hashOf(d) {
  const p = payloadOf(d, 0);
  const text = JSON.stringify({ ...p, device: "", history: p.history.slice(0, 50) });
  let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return `${text.length}-${(h >>> 0).toString(36)}`;
}
function mergeWrapped(a = {}, b = {}) {
  const out = { ...a };
  for (const [y, s] of Object.entries(b)) if (!out[y] || (s?.plays || 0) > (out[y]?.plays || 0)) out[y] = s;
  return out;
}
function merge(local, remote) {
  const seen = {};
  for (const src of [local.wrappedSeen || {}, remote.wrappedSeen || {}]) for (const [y, keys] of Object.entries(src)) seen[y] = [...new Set([...(seen[y] || []), ...(keys || [])])];
  const pl = new Map(local.playlists.map((p) => [p.id, p]));
  for (const p of remote.playlists || []) { const m = pl.get(p.id); pl.set(p.id, m ? { ...m, songs: byUrl([...m.songs, ...p.songs]) } : p); }
  const followed = new Map();
  for (const a of [...(local.followed || []), ...(remote.followed || [])]) followed.set(a.name.toLowerCase(), a);
  const hist = new Map();
  for (const h of [...local.history, ...(remote.history || [])]) hist.set(`${h.song.url}@${h.at}`, h);
  return {
    ...local,
    likes: byUrl([...local.likes, ...(remote.likes || [])]),
    playlists: [...pl.values()],
    history: [...hist.values()].sort((a, b) => b.at - a.at).slice(0, 1000),
    excluded: [...new Set([...local.excluded, ...(remote.excluded || [])])],
    wrapped: mergeWrapped(local.wrapped, remote.wrapped), wrappedSeen: seen,
    followed: [...followed.values()].sort((a, b) => b.at - a.at),
  };
}
function replace(local, remote) {
  return {
    ...local,
    likes: byUrl(remote.likes || []), playlists: remote.playlists || [],
    history: (remote.history || []).sort((a, b) => b.at - a.at).slice(0, 1000),
    excluded: remote.excluded || [], wrapped: mergeWrapped(remote.wrapped, local.wrapped), wrappedSeen: remote.wrappedSeen || {},
    followed: remote.followed ?? local.followed,
  };
}

async function linkAccount(p) {
  const remote = await readLibraryDoc();
  const merged = remote ? merge(lib, remote) : lib;
  const now = Date.now();
  await writeLibraryDoc(payloadOf(merged, now));
  lib = tidyLibrary(merged); store.set("library", lib); events.emit("library", lib);
  setLink({ uid: auth.uid, email: auth.email, name: p.name, color: p.color, photo: p.photo || null, lastSyncedAt: now, pushedHash: hashOf(lib) });
  return remote ? "Your music from your account is here." : "Your music is now saved to your account.";
}
function signedInWith(r, email = "") {
  auth = { uid: r.localId, email: r.email || email, refresh: r.refreshToken };
  store.set("auth", auth);
  token = { value: r.idToken, until: Date.now() + (Number(r.expiresIn) || 3600) * 1000 };
}

export async function signIn(email, password) {
  const r = await post(identity("signInWithPassword"), { email: email.trim(), password, returnSecureToken: true });
  signedInWith(r);
  const p = (await readProfile()) || { name: r.email.split("@")[0], color: COLORS[0], createdAt: Date.now() };
  const msg = await linkAccount(p); events.emit("auth", true); return msg;
}
export async function createAccount(name, email, password) {
  const r = await post(identity("signUp"), { email: email.trim(), password, returnSecureToken: true });
  signedInWith(r);
  const p = { name: (name.trim() || email.split("@")[0]).slice(0, 40), color: COLORS[Math.floor(Math.random() * COLORS.length)], createdAt: Date.now() };
  await saveProfile(p);
  const msg = await linkAccount(p); events.emit("auth", true); return msg;
}
/** [credential] is the Google ID token from Google's own sign-in button. */
export async function signInWithGoogle(credential) {
  const r = await post(identity("signInWithIdp"), { postBody: `id_token=${credential}&providerId=google.com`, requestUri: location.origin, returnSecureToken: true, returnIdpCredential: true });
  signedInWith(r, r.email);
  let p = await readProfile();
  if (!p) { p = { name: (r.displayName || r.email.split("@")[0]).slice(0, 40), color: COLORS[Math.floor(Math.random() * COLORS.length)], createdAt: Date.now(), photo: r.photoUrl || null }; await saveProfile(p); }
  const msg = await linkAccount(p); events.emit("auth", true); return msg;
}
export const resetPassword = (email) => post(identity("sendOobCode"), { requestType: "PASSWORD_RESET", email: email.trim() });

export function signOut() {
  auth = null; token = null; store.del("auth"); setLink(null);
  events.emit("auth", false);
}

export async function updateProfile(change) {
  const current = (await readProfile()) || { name: link?.name || "You", color: link?.color || COLORS[0], createdAt: Date.now() };
  const next = { ...current, ...change };
  await saveProfile(next);
  setLink({ ...link, name: next.name, color: next.color, photo: next.photo || null });
  events.emit("profileSaved", next);
  return next;
}

// ---------- Sync ----------
let syncing = false, syncTimer = 0;
export function scheduleSync(ms = 4000) { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync(), ms); }
export async function sync(force = false) {
  if (!auth || !link || syncing) return;
  if (link.uid !== auth.uid) return;
  syncing = true; events.emit("sync", "busy");
  try {
    const p = await readProfile();
    if (p && (p.name !== link.name || p.color !== link.color || (p.photo || null) !== (link.photo || null))) setLink({ ...link, name: p.name, color: p.color, photo: p.photo || null });
    const meta = await readDoc("library");
    const remoteNewer = meta && meta.updatedAt > link.lastSyncedAt;
    const localChanged = hashOf(lib) !== link.pushedHash;
    if (!remoteNewer && !localChanged && !force) return;
    if (remoteNewer) {
      const remote = await readLibraryDoc();
      if (remote) { lib = tidyLibrary(localChanged ? merge(lib, remote) : replace(lib, remote)); store.set("library", lib); events.emit("library", lib); }
    }
    const now = Date.now();
    const upload = localChanged || force || !meta;
    if (upload) await writeLibraryDoc(payloadOf(lib, now));
    setLink({ ...link, lastSyncedAt: upload ? now : meta.updatedAt, pushedHash: hashOf(lib) });
    events.emit("sync", "ok");
  } catch (e) {
    events.emit("sync", "Sync paused: " + (e.message || "network problem"));
  } finally { syncing = false; }
}

// Handoff: what this account last played on another device (same doc as the apps).
export async function loadNowPlaying() {
  if (!auth) return null;
  try {
    const d = await readDoc("nowplaying");
    const np = d?.text ? JSON.parse(d.text) : null;
    return np && np.deviceId !== deviceId() && Date.now() - np.at < 7 * 86_400_000 ? np : null;
  } catch { return null; }
}
export async function saveNowPlaying(song, position, playing) {
  if (!auth || !song) return;
  const at = Date.now();
  const np = { deviceId: deviceId(), deviceName: DEVICE, kind: "web", song, position, playing, at };
  writeDoc("nowplaying", JSON.stringify(np), at).catch(() => {});
}
function deviceId() {
  let id = store.get("device", null);
  if (!id) { id = crypto.randomUUID(); store.set("device", id); }
  return id;
}
