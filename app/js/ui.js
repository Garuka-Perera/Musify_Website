// Shared building blocks: icons, covers, song rows, cards, sheets, menus and toasts.
import { h, clear, cover, fmtTime, $, videoId } from "./util.js";

// Rounded icons (Material Symbols style paths), drawn inline so nothing loads from elsewhere.
const P = {
  home: "M12 3.2 3 10v10.5c0 .55.45 1 1 1h5.5v-6.5h5V21.5H20c.55 0 1-.45 1-1V10z",
  search: "M10.5 3a7.5 7.5 0 0 1 5.96 12.06l4.24 4.24-1.4 1.4-4.24-4.24A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z",
  library: "M4 3h2v18H4zm4 0h2v18H8zm4.6.7 1.9-.6 5.4 17.2-1.9.6z",
  social: "M8 11a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zm8 1a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM2 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5v1H2zm13.4 1v-1c0-1.6-.6-3-1.6-4.1.7-.3 1.4-.4 2.2-.4 2.8 0 5 1.8 5 4.5v1z",
  charts: "M4 13h4v8H4zm6-9h4v17h-4zm6 5h4v12h-4z",
  play: "M8 5.1v13.8c0 .8.9 1.3 1.6.8l10.4-6.9c.6-.4.6-1.2 0-1.6L9.6 4.3C8.9 3.8 8 4.3 8 5.1z",
  pause: "M7 4.5h3.2c.4 0 .8.4.8.8v13.4c0 .4-.4.8-.8.8H7c-.4 0-.8-.4-.8-.8V5.3c0-.4.4-.8.8-.8zm6.8 0H17c.4 0 .8.4.8.8v13.4c0 .4-.4.8-.8.8h-3.2c-.4 0-.8-.4-.8-.8V5.3c0-.4.4-.8.8-.8z",
  next: "M5.6 5.4c0-.8.9-1.2 1.5-.8l8.4 5.8v-4.9c0-.6.4-1 1-1h1.4c.6 0 1 .4 1 1v13c0 .6-.4 1-1 1h-1.4c-.6 0-1-.4-1-1v-4.9l-8.4 5.8c-.7.4-1.5 0-1.5-.8z",
  prev: "M18.4 5.4c0-.8-.9-1.2-1.5-.8L8.5 10.4V5.5c0-.6-.4-1-1-1H6.1c-.6 0-1 .4-1 1v13c0 .6.4 1 1 1h1.4c.6 0 1-.4 1-1v-4.9l8.4 5.8c.7.4 1.5 0 1.5-.8z",
  shuffle: "M14.5 4H20v5.5l-2-2-12.6 12.6L4 18.7 16.6 6.1zM4 5.4 5.4 4l5.2 5.2-1.4 1.4zm9.4 10 1.4-1.4 3.2 3.2 2-2V20h-5.5l2-2z",
  repeat: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z",
  heart: "M12 21.2 10.6 20C5.4 15.3 2 12.2 2 8.4 2 5.3 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.3 22 8.4c0 3.8-3.4 6.9-8.6 11.6z",
  heartO: "M16.5 3c-1.7 0-3.4.8-4.5 2.1C10.9 3.8 9.2 3 7.5 3 4.4 3 2 5.3 2 8.4c0 3.8 3.4 6.9 8.6 11.6L12 21.2l1.4-1.2C18.6 15.3 22 12.2 22 8.4 22 5.3 19.6 3 16.5 3zm-4.4 15.6-.1.1-.1-.1C7.1 14.2 4 11.4 4 8.4 4 6.4 5.5 5 7.5 5c1.5 0 3 1 3.6 2.4h1.9C13.5 6 15 5 16.5 5c2 0 3.5 1.4 3.5 3.4 0 3-3.1 5.8-7.9 10.2z",
  more: "M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  down: "M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z",
  close: "M18.3 5.7 16.9 4.3 12 9.2 7.1 4.3 5.7 5.7 10.6 10.6 5.7 15.5l1.4 1.4 4.9-4.9 4.9 4.9 1.4-1.4-4.9-4.9z",
  lyrics: "M4 4h16v2H4zm0 4h10v2H4zm0 4h16v2H4zm0 4h8v2H4zm13.5-2a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM19 8h3v2h-3v5h-2V8z",
  queue: "M3 5h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm13 0v6l5-3z",
  volume: "M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",
  mute: "M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.5 2.5zm2.5 0c0 .9-.2 1.8-.5 2.6l1.5 1.5A8.9 8.9 0 0 0 21 12a9 9 0 0 0-7-8.8v2.1a7 7 0 0 1 5 6.7zM4.3 3 3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.3c-.7.5-1.4.9-2.3 1.2v2.1a9 9 0 0 0 3.7-1.8l2 2L21 20.7 12 11.7zM12 4 9.9 6.1 12 8.2z",
  plus: "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z",
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
  addList: "M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14-1v-3h-2v3h-3v2h3v3h2v-3h3v-2z",
  next2: "M3 5h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm13-1 5 3-5 3z",
  person: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z",
  share: "M18 16c-.8 0-1.5.3-2 .8l-7.1-4.1c.1-.2.1-.5.1-.7s0-.5-.1-.7L16 7.2c.5.5 1.2.8 2 .8a3 3 0 1 0-3-3c0 .2 0 .5.1.7L8 9.8A3 3 0 1 0 8 14.2l7.1 4.2c-.1.2-.1.4-.1.6a3 3 0 1 0 3-3z",
  settings: "M19.4 13a7.8 7.8 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.7 7.7 0 0 0-1.7-1L15 3h-4l-.4 2.7c-.6.3-1.2.6-1.7 1l-2.5-1-2 3.5L6.6 11a7.8 7.8 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.7c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z",
  chat: "M4 4h16c1.1 0 2 .9 2 2v10c0 1.1-.9 2-2 2H8l-4 4V6c0-1.1.9-2 2-2z",
  send: "M3.4 20.4 21 12 3.4 3.6 3.3 10l12.6 2-12.6 2z",
  link: "M10.6 13.4a1 1 0 0 1 0-1.4l3.4-3.4a1 1 0 0 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0zm-3.2 6.1a4 4 0 0 1-2.8-6.8l2.8-2.8 1.4 1.4-2.8 2.8a2 2 0 0 0 2.8 2.8l2.8-2.8 1.4 1.4-2.8 2.8a4 4 0 0 1-2.8 1.2zm8.4-5.6-1.4-1.4 2.8-2.8a2 2 0 0 0-2.8-2.8l-2.8 2.8-1.4-1.4 2.8-2.8a4 4 0 0 1 5.6 5.6z",
  trash: "M7 21c-.6 0-1-.4-1-1V7h12v13c0 .6-.4 1-1 1zM9 4V3h6v1h5v2H4V4z",
  check: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z",
  wave: "M3 10h2v4H3zm4-4h2v12H7zm4-3h2v18h-2zm4 5h2v8h-2zm4 3h2v2h-2z",
  jam: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-1 13.5v-9l6 4.5z",
  sparkle: "M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z",
  history: "M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 2 5l-1.4 1.4A9 9 0 1 0 13 3zm-1 5v5l4.3 2.5.7-1.2-3.5-2.1V8z",
  logout: "M10 17l1.4-1.4L8.8 13H20v-2H8.8l2.6-2.6L10 7l-5 5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z",
  upload: "M5 20h14v-2H5zm7-17-5.5 5.5 1.4 1.4L11 6.8V16h2V6.8l3.1 3.1 1.4-1.4z",
  globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15.6 15.6 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.4 1.1-2.8 1.9-4zM4.3 14a8 8 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h3c.3 1.3.8 2.5 1.4 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6C8.8 5.5 8.4 6.7 8 8zm4 12c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.4-1.1 2.8-1.9 4zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h3a8 8 0 0 1-4.4 3.6zM16.3 14a16.5 16.5 0 0 0 0-4h3.4a8 8 0 0 1 0 4z",
  back: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z",
  google: "",
};
export function icon(name, cls = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("fill", "currentColor");
  if (cls) svg.setAttribute("class", cls);
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", P[name] || P.sparkle); svg.append(p);
  return svg;
}
export function googleIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 48 48"); svg.setAttribute("aria-hidden", "true");
  for (const [c, d] of [["#EA4335", "M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"], ["#4285F4", "M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"], ["#FBBC05", "M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8z"], ["#34A853", "M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.2-8.5 2.2-6.3 0-11.6-4.2-13.5-10L2.6 34.8C6.6 42.6 14.6 48 24 48z"]]) {
    const p = document.createElementNS(ns, "path"); p.setAttribute("fill", c); p.setAttribute("d", d); svg.append(p);
  }
  return svg;
}

/** A cover image that fades in when loaded and falls back to the YouTube thumbnail. */
export function coverEl(song, cls = "") {
  const box = h("div.cov" + (cls ? "." + cls.split(" ").join(".") : ""));
  const src = typeof song === "string" ? song : cover(song);
  if (src) {
    const img = h("img", { alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
    img.onload = () => img.classList.add("ok");
    img.onerror = () => {
      const id = typeof song === "object" ? videoId(song?.url) : null;
      const fb = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
      if (fb && img.src !== fb) img.src = fb; else img.remove();
    };
    img.src = src; box.append(img);
  }
  return box;
}
export function collage(songs, cls = "") {
  const pics = [...new Set(songs.map((s) => cover(s)).filter(Boolean))].slice(0, 4);
  if (pics.length < 4) return coverEl(songs[0] || "", cls);
  const box = h("div.cov.collage" + (cls ? "." + cls : ""));
  for (const p of pics) box.append(h("img", { alt: "", src: p, loading: "lazy", referrerpolicy: "no-referrer" }));
  return box;
}
export function avatarEl(name, color, photo, size = 40) {
  const el = h("div.avatar", { style: { width: size + "px", height: size + "px", fontSize: Math.round(size * 0.42) + "px", "--c": color || "#B5F23D" } });
  el.style.setProperty("--c", color || "#B5F23D");
  if (photo) { const img = h("img", { alt: "", src: photo, referrerpolicy: "no-referrer" }); img.onerror = () => { img.remove(); el.textContent = initial(name); }; el.append(img); }
  else el.textContent = initial(name);
  return el;
}
const initial = (n) => (String(n || "?").trim()[0] || "?").toUpperCase();

export function eqIcon() { return h("span.eqi", null, h("i"), h("i"), h("i")); }

// ---------- Toasts ----------
export function toast(text, ms = 2800) {
  const t = h("div.toast", { text });
  $("#toasts").append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, ms);
}

// ---------- Sheets (dialogs) ----------
let sheetClose = null;
export function openSheet(build) {
  const wrap = $("#sheet");
  clear(wrap); wrap.hidden = false;
  const box = h("div.sheet", { role: "dialog", "aria-modal": "true" });
  const close = () => { wrap.hidden = true; clear(wrap); sheetClose = null; document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  wrap.onclick = (e) => { if (e.target === wrap) close(); };
  document.addEventListener("keydown", onKey);
  build(box, close);
  wrap.append(box);
  sheetClose = close;
  setTimeout(() => box.querySelector("input, button")?.focus({ preventScroll: true }), 60);
  return close;
}
export const closeSheet = () => sheetClose?.();

export function menu(items) {
  return h("div.menu", null, items.filter(Boolean).map(([ic, label, fn]) => h("button", { type: "button", onclick: fn }, icon(ic), h("span", { text: label }))));
}

export function confirmSheet(title, text, yes, onYes) {
  openSheet((box, close) => {
    box.append(h("h2", { text: title }), h("p", { text }),
      h("div.chips", { style: { justifyContent: "flex-end" } },
        h("button.btn.ghost", { type: "button", onclick: close, text: "Cancel" }),
        h("button.btn.primary", { type: "button", onclick: () => { close(); onYes(); }, text: yes })));
  });
}

/** A draggable bar (seek and volume). onChange(fraction, done). */
export function rangeEl(onChange, label) {
  const el = h("div.range", { role: "slider", tabindex: 0, "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100 }, h("i"), h("b"), h("u"));
  let dragging = false;
  const frac = (e) => { const r = el.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  el.addEventListener("pointerdown", (e) => { dragging = true; el.classList.add("drag"); el.setPointerCapture(e.pointerId); const f = frac(e); set(f); onChange(f, false); });
  el.addEventListener("pointermove", (e) => { if (!dragging) return; const f = frac(e); set(f); onChange(f, false); });
  const end = (e) => { if (!dragging) return; dragging = false; el.classList.remove("drag"); onChange(frac(e), true); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", () => { dragging = false; el.classList.remove("drag"); });
  el.addEventListener("keydown", (e) => {
    const cur = parseFloat(el.style.getPropertyValue("--v")) / 100 || 0;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onChange(Math.min(1, cur + 0.05), true); }
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onChange(Math.max(0, cur - 0.05), true); }
  });
  function set(f, loaded) {
    el.style.setProperty("--v", (f * 100).toFixed(2) + "%");
    if (loaded != null) el.style.setProperty("--b", (loaded * 100).toFixed(1) + "%");
    el.setAttribute("aria-valuenow", Math.round(f * 100));
  }
  el.set = (f, loaded) => { if (!dragging) set(f, loaded); };
  el.isDragging = () => dragging;
  return el;
}

export const durText = (s) => (s?.duration ? fmtTime(s.duration) : "");
