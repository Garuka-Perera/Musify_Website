// Small helpers. Everything on screen is built with h(), which only ever sets text, never HTML,
// so names, messages and song titles from other people can't run code in the page.

export function h(tag, props, ...kids) {
  const [name, ...classes] = tag.split(".");
  const el = document.createElement(name || "div");
  if (classes.length) el.className = classes.join(" ");
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className += (el.className ? " " : "") + v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "text") el.textContent = v;
    else if (k === "src" || k === "href") el.setAttribute(k, safeUrl(v));
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  add(el, kids);
  return el;
}

function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/** Only https, data: images and same-site links; anything else (javascript: etc.) becomes harmless. */
export function safeUrl(u) {
  const s = String(u ?? "");
  if (/^(https:|data:image\/(png|jpe?g|webp|gif);|blob:|#|\/|\.\/|mailto:)/i.test(s)) return s;
  if (/^[a-z0-9_./?=&%-]+$/i.test(s)) return s; // relative paths
  return "#";
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
export function fmtMinutes(min) {
  min = Math.round(min || 0);
  if (min < 60) return `${min} min`;
  const hrs = Math.floor(min / 60), m = min % 60;
  return m ? `${hrs} h ${m} min` : `${hrs} h`;
}
export function ago(ms) {
  const d = Date.now() - ms;
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  return `${Math.floor(d / 86_400_000)}d ago`;
}
export function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? "Good night" : hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
}

/** The YouTube video id from a song url (the apps save music.youtube.com/watch?v=ID). */
export function videoId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
export const songUrl = (id) => `https://music.youtube.com/watch?v=${id}`;
export const thumb = (id, q = "hqdefault") => `https://i.ytimg.com/vi/${id}/${q}.jpg`;

/** Bigger cover art when the saved one is a small googleusercontent / ytimg image. */
export function hiRes(url, size = 544) {
  if (!url) return url;
  let u = String(url);
  u = u.replace(/=w\d+-h\d+(-[a-z0-9-]+)?$/i, `=w${size}-h${size}-l90-rj`).replace(/=s\d+(-[a-z0-9-]+)?$/i, `=s${size}`);
  u = u.replace(/\/(default|mqdefault|sddefault)\.jpg/, "/hqdefault.jpg");
  return u;
}

export function cover(song) {
  if (song?.artwork) return hiRes(song.artwork);
  const id = videoId(song?.url);
  return id ? thumb(id) : "";
}

export const store = {
  get(k, d) { try { const v = localStorage.getItem("tunvy." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("tunvy." + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem("tunvy." + k); } catch {} },
};

/** A tiny event emitter. */
export class Emitter {
  #l = new Map();
  on(ev, fn) { (this.#l.get(ev) || this.#l.set(ev, new Set()).get(ev)).add(fn); return () => this.#l.get(ev)?.delete(fn); }
  emit(ev, data) { this.#l.get(ev)?.forEach((fn) => { try { fn(data); } catch (e) { console.warn(e); } }); }
}

export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/** The ISO week key and day key, identical to the Android, iPhone and Windows apps. */
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `w${y}-${String(w).padStart(2, "0")}`;
}
export function dayKey(d = new Date()) {
  const start = new Date(d.getFullYear(), 0, 0);
  const doy = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86_400_000);
  return `d${d.getFullYear()}-${String(doy).padStart(3, "0")}`;
}

/** Average colour of an image (for the glow behind the cover). */
export function colorOf(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = c.height = 16;
        const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16);
        const d = x.getImageData(0, 0, 16, 16).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
          const w = 1 + (mx - mn) / 40; // favour colourful pixels
          r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; n += w;
        }
        resolve([r / n, g / n, b / n].map(Math.round));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Shrinks a picture file to a square JPEG data URI (profile pictures, same as the apps). */
export function shrinkImage(fileOrUrl, size = 256, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d");
      const s = Math.min(img.width, img.height);
      x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("That picture couldn't be opened."));
    img.src = typeof fileOrUrl === "string" ? fileOrUrl : URL.createObjectURL(fileOrUrl);
  });
}
