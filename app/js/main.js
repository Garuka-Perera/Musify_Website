// Tunvy for the web: start-up, navigation, the player bar, Now Playing and background jobs.
import { h, $, clear, fmtTime, cover, colorOf, store, videoId } from "./util.js";
import * as cloud from "./cloud.js";
import * as player from "./player.js";
import * as S from "./social.js";
import { lyricsFor, translateLines } from "./lyrics.js";
import { icon, coverEl, avatarEl, eqIcon, toast, rangeEl, openSheet, closeSheet } from "./ui.js";
import { go, settings, isLiked, toggleLike, songMenu, addHistory, firstArtist, share } from "./actions.js";
import * as V from "./views.js";
import * as V2 from "./views2.js";

const NAV = [["home", "Home", "home"], ["search", "Search", "search"], ["library", "Library", "library"], ["social", "Social", "social"], ["charts", "Charts", "charts"]];
const mobile = () => matchMedia("(max-width: 760px)").matches;
const wide = () => matchMedia("(min-width: 1181px)").matches;
let npOpen = false, npTab = "lyrics";

// ---------- Look ----------
function applySettings() {
  const s = settings();
  const hex = /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : "#B5F23D";
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  document.documentElement.style.setProperty("--accent", hex);
  document.documentElement.style.setProperty("--glow", `${r}, ${g}, ${b}`);
  document.documentElement.style.setProperty("--accent-ink", r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#0d1407" : "#ffffff");
  document.body.classList.toggle("calm", !!s.calm);
}
document.addEventListener("tunvy:settings", applySettings);

// ---------- Shell ----------
function buildShell() {
  const side = $("#sideNav"), tabs = $("#tabs");
  for (const [route, label, ic] of NAV) {
    side.append(h("a.nav-item", { href: "#/" + route, "data-route": route }, icon(ic), h("span", { text: label })));
    tabs.append(h("a.tab", { href: "#/" + route, "data-route": route }, icon(ic), h("span", { text: label })));
  }
  renderSideLists(); renderMe();
  buildBar(); buildPanel(); buildMini(); buildNowPlaying();
  cloud.events.on("library", () => { renderSideLists(); refreshNowRows(); });
  cloud.events.on("profile", renderMe);
  cloud.events.on("auth", (on) => { renderMe(); if (on) { afterSignIn(); } route(); });
  S.bus.on("unread", (on) => { for (const a of document.querySelectorAll('[data-route="social"]')) { a.querySelector(".dot")?.remove(); if (on) a.append(h("i.dot")); } });
}
function renderSideLists() {
  const box = clear($("#sideLists")), lib = cloud.library();
  box.append(h("a.side-list", { href: "#/likes" }, h("div.cov.liked-cov", null, icon("heart")), h("span", { text: "Liked songs" })));
  for (const p of lib.playlists) box.append(h("a.side-list", { href: "#/playlist/" + p.id }, coverOf(p), h("span", { text: p.name })));
}
function coverOf(p) { const s = p.songs[0]; return s ? coverEl(s) : h("div.cov", { style: { background: p.color || "var(--surface-2)" } }); }
function renderMe() {
  const chip = clear($("#meChip")), p = cloud.profile();
  if (p) { chip.append(avatarEl(p.name, p.color, p.photo, 38), h("div", null, h("b", { text: p.name }), h("small", { text: "Settings" }))); chip.onclick = () => go("settings"); }
  else { chip.append(h("div.avatar", { style: { width: "38px", height: "38px" } }, icon("person")), h("div", null, h("b", { text: "Sign in" }), h("small", { text: "Sync with your phone" }))); chip.onclick = () => V.authSheet(); }
}

// ---------- Player bar (computers) ----------
let barEls = {};
function buildBar() {
  const bar = $("#bar");
  const seek = rangeEl((f, done) => { const d = player.duration(); barEls.t1.textContent = fmtTime(f * d); if (done) player.seek(f * d); }, "Seek");
  const vol = rangeEl((f) => player.setVolume(f * 100), "Volume"); vol.classList.add("vol");
  barEls = {
    cov: h("div"), title: h("b", { text: "" }), artist: h("span", { onclick: () => { const s = player.state().song; if (s) go("artist/" + encodeURIComponent(firstArtist(s.artist))); } }),
    like: h("button.icon-btn", { type: "button", "aria-label": "Like", onclick: () => toggleLike(player.state().song, barEls.like) }, icon("heartO")),
    shuffle: h("button.ctl", { type: "button", "aria-label": "Shuffle", onclick: () => player.setShuffle(!player.state().shuffle) }, icon("shuffle")),
    prev: h("button.ctl", { type: "button", "aria-label": "Previous", onclick: () => player.prev() }, icon("prev")),
    play: h("button.play", { type: "button", "aria-label": "Play", onclick: () => player.toggle() }, icon("play")),
    next: h("button.ctl", { type: "button", "aria-label": "Next", onclick: () => player.next() }, icon("next")),
    repeat: h("button.ctl", { type: "button", "aria-label": "Repeat", onclick: () => player.cycleRepeat() }, icon("repeat")),
    t1: h("span", { text: "0:00" }), t2: h("span", { text: "0:00" }), seek, vol,
    mute: h("button.icon-btn", { type: "button", "aria-label": "Mute", onclick: () => player.toggleMute() }, icon("volume")),
  };
  bar.append(
    h("div.bar-song", null, barEls.cov, h("div.t", null, barEls.title, barEls.artist), barEls.like),
    h("div.bar-mid", null, h("div.controls", null, barEls.shuffle, barEls.prev, barEls.play, barEls.next, barEls.repeat), h("div.seek", null, barEls.t1, seek, barEls.t2)),
    h("div.bar-right", null,
      h("button.icon-btn", { type: "button", "aria-label": "Lyrics", onclick: () => openNp("lyrics") }, icon("lyrics")),
      h("button.icon-btn", { type: "button", "aria-label": "Queue", onclick: () => openNp("queue") }, icon("queue")),
      h("button.icon-btn", { type: "button", "aria-label": "Jam", onclick: () => V2.jamSheet() }, icon("jam")),
      barEls.mute, vol));
  vol.set(player.state().volume / 100);
  barEls.like.hidden = true;
}

// ---------- Side panel (wide screens) ----------
let panelEls = {};
function buildPanel() {
  const p = $("#npPanel");
  panelEls = { slot: h("div.panel-slot", { "data-radius": "20", hidden: true }), title: h("h3"), artist: h("p"), line: h("div.np-line"), next: h("div"), empty: h("div.panel-empty", null, h("div.big", { text: "Nothing playing" }), h("p", { text: "Pick a song and it plays here." })) };
  p.append(h("div.panel-head", null, h("span", { text: "Now playing" }), h("button.icon-btn", { type: "button", "aria-label": "Open Now Playing", onclick: () => openNp() }, icon("down"))),
    panelEls.empty, panelEls.slot, h("div.panel-title", null, panelEls.title, panelEls.artist), panelEls.line, panelEls.next);
}
// ---------- Mini player (phones) ----------
let miniEls = {};
function buildMini() {
  const m = $("#mini");
  miniEls = { cov: h("div"), title: h("b"), artist: h("span"), play: h("button.icon-btn", { type: "button", "aria-label": "Play", onclick: (e) => { e.stopPropagation(); player.toggle(); } }, icon("play")), prog: h("i") };
  m.append(miniEls.cov, h("div.t", null, miniEls.title, miniEls.artist), miniEls.play,
    h("button.icon-btn", { type: "button", "aria-label": "Next", onclick: (e) => { e.stopPropagation(); player.next(); } }, icon("next")), h("div.prog", null, miniEls.prog));
  m.onclick = () => openNp();
  // Swipe the floating player card to the other side.
  const pip = $("#pipSlot");
  let sx = null;
  $("#ytdock").addEventListener("pointerdown", (e) => { if (!npOpen && mobile()) sx = e.clientX; });
  addEventListener("pointerup", (e) => { if (sx == null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 40) { pip.classList.toggle("left", dx < 0); player.place(); } });
}

// ---------- Full Now Playing ----------
let np = {};
function buildNowPlaying() {
  const root = $("#np");
  const seek = rangeEl((f, done) => { const d = player.duration(); np.t1.textContent = fmtTime(f * d); if (done) player.seek(f * d); }, "Seek");
  const vol = rangeEl((f) => player.setVolume(f * 100), "Volume");
  np = {
    bg: h("div.np-bg"), slot: h("div.np-slot", { "data-radius": "22" }), left: h("div.np-left"),
    from: h("div.from", null, h("span", { text: "Playing from" }), h("b", { text: "Tunvy" })),
    title: h("h2"), artist: h("p", { onclick: () => { const s = player.state().song; if (s) { closeNp(); go("artist/" + encodeURIComponent(firstArtist(s.artist))); } } }),
    like: h("button.icon-btn", { type: "button", "aria-label": "Like", onclick: () => toggleLike(player.state().song, np.like) }, icon("heartO")),
    line: h("div.np-line"), seek, vol, t1: h("span", { text: "0:00" }), t2: h("span", { text: "0:00" }),
    shuffle: h("button.ctl", { type: "button", "aria-label": "Shuffle", onclick: () => player.setShuffle(!player.state().shuffle) }, icon("shuffle")),
    play: h("button.play", { type: "button", "aria-label": "Play", onclick: () => player.toggle() }, icon("play")),
    repeat: h("button.ctl", { type: "button", "aria-label": "Repeat", onclick: () => player.cycleRepeat() }, icon("repeat")),
    right: h("div.np-right"), pane: h("div.np-pane"), tabs: h("div.np-tabs"), tools: h("div.np-tools"),
  };
  np.left.append(np.slot,
    h("div.np-meta", null, h("div.t", null, np.title, np.artist), np.like, h("button.icon-btn", { type: "button", "aria-label": "More", onclick: () => { const s = player.state().song; if (s) songMenu(s); } }, icon("more"))),
    np.line,
    h("div.np-controls", null, h("div.seek", null, np.t1, seek, np.t2),
      h("div.controls", null, np.shuffle, h("button.ctl", { type: "button", "aria-label": "Previous", onclick: () => player.prev() }, icon("prev")), np.play, h("button.ctl", { type: "button", "aria-label": "Next", onclick: () => player.next() }, icon("next")), np.repeat),
      h("div.np-vol", null, icon("mute"), vol, icon("volume"))),
    np.tools);
  for (const [k, l, ic] of [["lyrics", "Lyrics", "lyrics"], ["queue", "Up next", "queue"], ["jam", "Jam", "jam"], ["share", "Share", "share"]])
    np.tools.append(h("button", { type: "button", "data-k": k, onclick: () => { if (k === "jam") return V2.jamSheet(); if (k === "share") { const s = player.state().song; if (s) share(s); return; } showNpTab(k, true); } }, icon(ic), h("span", { text: l })));
  np.right.append(np.tabs, np.pane);
  root.append(np.bg, h("div.np-top", null,
    h("button.icon-btn", { type: "button", "aria-label": "Close Now Playing", onclick: () => closeNp() }, icon("down")), np.from,
    h("button.icon-btn", { type: "button", "aria-label": "More", onclick: () => { const s = player.state().song; if (s) songMenu(s); } }, icon("more"))),
    h("div.np-inner", null, np.left, np.right));
  vol.set(player.state().volume / 100);
  // Swipe down to close on phones.
  let y0 = null;
  root.addEventListener("touchstart", (e) => { if (e.target.closest(".np-pane, .range")) return; y0 = e.touches[0].clientY; }, { passive: true });
  root.addEventListener("touchend", (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 120) closeNp(); y0 = null; }, { passive: true });
}
function openNp(tab) {
  if (!player.state().song) { toast("Pick a song to play first"); return; }
  npOpen = true; const root = $("#np"); root.hidden = false;
  requestAnimationFrame(() => root.classList.add("open"));
  if (tab) showNpTab(tab, true); else showNpTab(npTab, false);
  $("#ytdock").classList.add("np"); player.place(); setTimeout(player.place, 600);
  history.pushState({ np: true }, "", location.hash);
}
function closeNp(fromHistory = false) {
  if (!npOpen) return;
  npOpen = false; const root = $("#np"); root.classList.remove("open");
  $("#ytdock").classList.remove("np"); player.place();
  setTimeout(() => { if (!npOpen) root.hidden = true; }, 550);
  if (!fromHistory && history.state?.np) history.back();
}
addEventListener("popstate", () => { if (npOpen) closeNp(true); });

function showNpTab(k, userAsked) {
  npTab = k;
  for (const b of np.tools.children) b.classList.toggle("on", b.dataset.k === k);
  if (mobile() && userAsked) np.right.classList.remove("collapsed");
  clear(np.tabs).append(...[["lyrics", "Lyrics"], ["queue", "Up next"]].map(([key, l]) => h("button.chip", { type: "button", class: key === k ? "on" : null, onclick: () => showNpTab(key, true), text: l })));
  if (k === "lyrics") renderLyrics(); else renderQueue();
  if (mobile() && userAsked) setTimeout(() => np.right.scrollIntoView({ behavior: "smooth" }), 50);
}

// ---------- Lyrics ----------
let lyr = { url: null, data: null, lines: [], els: [], on: -1, extra: null, mode: null };
async function renderLyrics() {
  const song = player.state().song; if (!song) return;
  const pane = clear(np.pane);
  const box = h("div.lyrics"); pane.append(box);
  if (lyr.url !== song.url) { lyr = { url: song.url, data: null, lines: [], els: [], on: -1, extra: null, mode: null }; }
  if (!lyr.data) {
    box.append(h("p", { text: "Finding lyrics…" }));
    const data = await lyricsFor(song).catch(() => null);
    if (player.state().song?.url !== song.url) return;
    lyr.data = data || { synced: [], plain: "" };
    if (npTab !== "lyrics") return;
  }
  clear(box);
  const d = lyr.data;
  if (!d.synced.length && !d.plain) { box.classList.add("plain"); box.append(h("p", { text: "No lyrics for this song yet." })); return; }
  const tools = h("div.chips", { style: { marginBottom: "8px" } },
    h("button.chip", { type: "button", class: lyr.mode === "t" ? "on" : null, onclick: () => extra("t") }, icon("globe"), "Translate"),
    h("button.chip", { type: "button", class: lyr.mode === "rm" ? "on" : null, onclick: () => extra("rm"), text: "Abc" }));
  np.tabs.append(tools);
  if (d.synced.length) {
    lyr.lines = d.synced;
    lyr.els = d.synced.map((l, i) => { const p = h("p", { onclick: () => player.seek(l.t) }, l.text || "♪"); if (lyr.extra?.[i]) p.append(h("small", { text: lyr.extra[i] })); return p; });
    box.append(...lyr.els); lyr.on = -1; tickLyrics(true);
  } else {
    box.classList.add("plain"); lyr.lines = []; lyr.els = [];
    const lines = d.plain.split("\n");
    box.append(...lines.map((t, i) => { const p = h("p", { text: t || " " }); if (lyr.extra?.[i]) p.append(h("small", { text: lyr.extra[i] })); return p; }));
  }
}
async function extra(mode) {
  if (lyr.mode === mode) { lyr.mode = null; lyr.extra = null; renderLyrics(); return; }
  const src = lyr.data?.synced.length ? lyr.data.synced.map((l) => l.text) : (lyr.data?.plain || "").split("\n");
  try { toast(mode === "t" ? "Translating…" : "Romanising…", 1200); lyr.extra = await translateLines(src, settings().translateTo || "en", mode); lyr.mode = mode; renderLyrics(); }
  catch (e) { toast(e.message); }
}
function currentLine(t) {
  const L = lyr.lines; if (!L.length) return -1;
  let lo = 0, hi = L.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t <= t + 0.25) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}
function tickLyrics(force) {
  const i = currentLine(player.time());
  const text = i >= 0 ? lyr.lines[i]?.text : "";
  // Running line under the title (also in the side panel).
  for (const el of [np.line, panelEls.line]) if (el && el.dataset.i !== String(i)) { el.dataset.i = String(i); clear(el); if (text) el.append(h("span", { text: "♪ " + text })); }
  if (!npOpen || npTab !== "lyrics" || !lyr.els.length) return;
  if (i === lyr.on && !force) return;
  lyr.els.forEach((p, k) => { p.classList.toggle("on", k === i); p.classList.toggle("past", k < i); });
  lyr.on = i;
  const el = lyr.els[Math.max(0, i)];
  if (el) np.pane.scrollTo({ top: el.offsetTop - np.pane.clientHeight * 0.38, behavior: force ? "auto" : "smooth" });
}

// ---------- Queue ----------
function renderQueue() {
  const pane = clear(np.pane);
  const st = player.state();
  const box = h("div.songs.queue-list", { style: { padding: "4px 0 40px" } });
  if (st.song) box.append(h("div.sec", null, h("h2", { text: "Now playing" })), queueRow(st.song, -1));
  box.append(h("div.sec", null, h("h2", { text: "Up next" }), st.queue.length ? h("button", { type: "button", onclick: () => { for (let i = st.queue.length - 1; i >= 0; i--) player.removeAt(i); renderQueue(); }, text: "Clear" }) : null));
  if (!st.queue.length) box.append(h("p.note", { text: settings().autoplay ? "Autoplay will keep the music going with similar songs." : "Nothing queued. Add songs with Play next or Add to queue." }));
  st.queue.forEach((s, i) => box.append(queueRow(s, i)));
  pane.append(box);
}
function queueRow(s, i) {
  const row = h("div.song", { class: i < 0 ? "now" : null, role: "button", tabindex: 0, onclick: () => { if (i >= 0) player.playAt(i); } }, coverEl(s), h("div.st", null, h("b", { text: s.title }), h("span", { text: s.artist })),
    i >= 0 ? h("div.chips", null,
      i > 0 ? h("button.icon-btn", { type: "button", "aria-label": "Move up", onclick: (e) => { e.stopPropagation(); player.moveInQueue(i, i - 1); renderQueue(); } }, icon("down", "up")) : null) : h("span"),
    i >= 0 ? h("button.icon-btn", { type: "button", "aria-label": "Remove", onclick: (e) => { e.stopPropagation(); player.removeAt(i); renderQueue(); } }, icon("close")) : h("span"));
  row.querySelectorAll("svg.up").forEach((s) => (s.style.transform = "rotate(180deg)"));
  return row;
}

// ---------- Reacting to the player ----------
let lastSong = null, glow = null;
function onSong(song) {
  if (!song) return;
  // Bar, panel, mini, Now Playing.
  for (const [box, cls] of [[barEls.cov, ""], [miniEls.cov, ""]]) { const c = coverEl(song); c.onclick = () => openNp(); box.replaceWith(c); if (box === barEls.cov) barEls.cov = c; else miniEls.cov = c; void cls; }
  barEls.title.textContent = song.title; barEls.artist.textContent = song.artist;
  miniEls.title.textContent = song.title; miniEls.artist.textContent = song.artist;
  panelEls.title.textContent = song.title; panelEls.artist.textContent = song.artist;
  panelEls.empty.hidden = true; panelEls.slot.hidden = false; barEls.like.hidden = false; $("#mini").hidden = false;
  panelEls.slot.style.backgroundImage = `url("${cover(song).replace(/"/g, "")}")`;
  np.title.textContent = song.title; np.artist.textContent = song.artist;
  np.bg.style.backgroundImage = `url("${cover(song).replace(/"/g, "")}")`;
  np.slot.style.backgroundImage = "";
  for (const b of [barEls.like, np.like]) { const on = isLiked(song); b.classList.toggle("on", on); b.replaceChildren(icon(on ? "heart" : "heartO")); }
  document.title = `${song.title} · ${song.artist} · Tunvy`;
  colorOf(cover(song)).then((c) => { glow = c; const v = c ? c.join(",") : null; for (const el of [np.slot, $("#npPanel")]) v ? el.style.setProperty("--c", v) : el.style.removeProperty("--c"); });
  lyr = { url: null, data: null, lines: [], els: [], on: -1, extra: null, mode: null };
  for (const el of [np.line, panelEls.line]) { el.dataset.i = ""; clear(el); }
  lyricsFor(song).then((d) => { if (player.state().song?.url === song.url && !lyr.data) { lyr.url = song.url; lyr.data = d || { synced: [], plain: "" }; lyr.lines = d?.synced || []; } if (npOpen) showNpTab(npTab, false); }).catch(() => {});
  renderUpNextPanel();
  refreshNowRows();
  if (lastSong?.url !== song.url && !player.wasCued()) addHistory(song);
  lastSong = song;
  player.place();
  if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, artwork: [{ src: cover(song), sizes: "512x512" }] }); } catch {} }
}
function onState(st) {
  const playIcon = st.buffering ? "sparkle" : st.playing ? "pause" : "play";
  for (const b of [barEls.play, np.play, miniEls.play]) { b.replaceChildren(icon(playIcon)); b.setAttribute("aria-label", st.playing ? "Pause" : "Play"); b.classList.toggle("busy", st.buffering && !st.playing); }
  for (const b of [barEls.shuffle, np.shuffle]) b.classList.toggle("on", st.shuffle);
  for (const b of [barEls.repeat, np.repeat]) { b.classList.toggle("on", st.repeat !== "off"); b.querySelector(".badge1")?.remove(); if (st.repeat === "one") b.append(h("span.badge1", { text: "1" })); }
  barEls.mute.replaceChildren(icon(st.muted || st.volume === 0 ? "mute" : "volume"));
  np.left.classList.toggle("paused", !st.playing && !st.buffering);
  document.body.classList.toggle("paused", !st.playing);
  if (npOpen && npTab === "queue") renderQueue();
  renderUpNextPanel();
  player.place();
}
function renderUpNextPanel() {
  const st = player.state(), box = clear(panelEls.next);
  if (!st.song) return;
  const nextUp = st.queue.slice(0, 4);
  box.append(h("div.panel-card", null, h("h4", { text: "Up next" }), nextUp.length ? h("div.songs", null, nextUp.map((s, i) => h("div.song", { style: { gridTemplateColumns: "40px 1fr" }, role: "button", tabindex: 0, onclick: () => player.playAt(i) }, coverEl(s), h("div.st", null, h("b", { text: s.title }), h("span", { text: s.artist }))))) : h("p", { style: { margin: 0, color: "var(--sub)", fontSize: "14px" }, text: settings().autoplay ? "Autoplay keeps the music going." : "Nothing queued." })));
}
function refreshNowRows() {
  const cur = player.state().song?.url;
  for (const row of document.querySelectorAll(".song[data-url]")) {
    const on = row.dataset.url === cur; row.classList.toggle("now", on);
    const num = row.querySelector(".num");
    if (num) { if (on && !num.querySelector(".eqi")) num.replaceChildren(eqIcon()); else if (!on && num.querySelector(".eqi")) num.textContent = String([...row.parentElement.children].indexOf(row) + 1); }
  }
}

// Progress loop (bar, mini, Now Playing, lyrics).
let lastTick = 0, secondsAcc = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (t - lastTick < 200) return;
  const dt = t - lastTick; lastTick = t;
  const st = player.state(); if (!st.song) return;
  const cur = player.time(), dur = player.duration() || st.song.duration || 0, f = dur ? cur / dur : 0, lf = player.loadedFraction();
  barEls.seek.set(f, lf); np.seek.set(f, lf);
  if (!barEls.seek.isDragging()) barEls.t1.textContent = fmtTime(cur);
  if (!np.seek.isDragging()) np.t1.textContent = fmtTime(cur);
  barEls.t2.textContent = np.t2.textContent = fmtTime(dur);
  miniEls.prog.style.width = (f * 100).toFixed(1) + "%";
  if (lyr.lines.length) tickLyrics(false);
  // Count listening time (Charts) while music actually plays.
  if (st.playing) {
    secondsAcc += Math.min(dt, 1000);
    while (secondsAcc >= 1000) { secondsAcc -= 1000; S.countSecond(); }
  }
}

// ---------- Where the YouTube player sits ----------
function currentSlot() {
  if (npOpen) return np.slot;
  if (wide() && !$("#npPanel").hidden) return panelEls.slot;
  // Elsewhere a floating card shows the player while music plays (YouTube's player must stay visible).
  const st = player.state();
  return st.playing || st.buffering ? $("#pipSlot") : null;
}
function dockClass() {
  const d = $("#ytdock");
  d.classList.toggle("panel", !npOpen && wide());
  d.classList.toggle("pip", !npOpen && !wide());
}

// ---------- Router ----------
let cleanup = null;
function route() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, "")) || "home";
  const [page, ...rest] = raw.split("/");
  const arg = rest.join("/");
  try { cleanup?.(); } catch {}
  cleanup = null; closeSheet();
  const view = clear($("#view"));
  view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
  $("#main").scrollTo({ top: 0 });
  const active = { likes: "library", playlist: "library", history: "library", artist: "search", chat: "social", settings: "" }[page] ?? page;
  for (const a of document.querySelectorAll("[data-route]")) a.classList.toggle("on", a.dataset.route === active);
  for (const a of document.querySelectorAll(".side-list")) a.classList.toggle("on", a.getAttribute("href") === "#/" + raw);
  const views = {
    home: () => V.home(view), search: () => V.search(view, arg), library: () => V.libraryView(view, arg || "playlists"),
    likes: () => V.likes(view), history: () => V.historyView(view), playlist: () => V.playlist(view, arg), artist: () => V.artist(view, arg),
    social: () => V2.social(view, arg || "friends"), chat: () => V2.chat(view, arg), charts: () => V2.charts(view, arg || "week"), settings: () => V2.settingsView(view),
    wrapped: () => { V2.wrapped(); V.home(view); },
  };
  try { cleanup = (views[page] || views.home)() || null; }
  catch (e) { console.error(e); view.append(h("p.note.warn", { text: "Something went wrong on this page. Try again." })); }
  if (npOpen && !history.state?.np) closeNp(true);
}

// ---------- Background jobs ----------
function afterSignIn() {
  cloud.sync();
  S.publishMinutes().catch(() => {});
  const p = cloud.profile(); if (p?.photo) S.publishMyPhoto(p.photo).catch(() => {});
}
function startJobs() {
  // Library sync.
  if (cloud.signedIn()) cloud.sync();
  setInterval(() => cloud.sync(), 60_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cloud.sync(); });
  // Listening time to Charts every 3 minutes, your card ("listening now") every minute while playing.
  setInterval(() => { if (cloud.signedIn() && player.state().playing) S.publishMinutes().catch(() => {}); }, 180_000);
  let lastCard = 0;
  setInterval(() => {
    const st = player.state();
    if (!cloud.signedIn() || !st.song) return;
    if (Date.now() - lastCard > 60_000 || st.playing !== publishCard.lastPlaying || st.song.url !== publishCard.lastUrl) {
      lastCard = Date.now(); publishCard.lastPlaying = st.playing; publishCard.lastUrl = st.song.url;
      if (settings().shareActivity) S.publishCard({ song: st.song, position: player.time(), playing: st.playing, at: Date.now() }).catch(() => {});
      cloud.saveNowPlaying(st.song, player.time(), st.playing);
    }
  }, 5000);
  // Private message doorbell.
  (async function bell() {
    while (true) {
      if (cloud.signedIn()) await S.checkInbox().catch(() => {});
      let waited = 0; while (waited < S.doorbellEvery()) { await new Promise((r) => setTimeout(r, 500)); waited += 500; }
    }
  })();
  S.bus.on("ring", ({ from }) => {
    const looking = !document.hidden && (location.hash.startsWith("#/chat/" + from) || location.hash.startsWith("#/social/messages"));
    if (looking) return;
    if (!document.hidden) toast("New message");
    notifyMessage(from);
  });
}
const publishCard = { lastPlaying: null, lastUrl: null };

// Browser notification for a new private message (1.8.7), when allowed in Settings.
let lastNotified = 0;
async function notifyMessage(from) {
  if (!("Notification" in window) || Notification.permission !== "granted" || !settings().messageAlerts) return;
  if (Date.now() - lastNotified < 3000) return;
  lastNotified = Date.now();
  let title = "New message", body = "A friend messaged you on Tunvy.";
  try {
    const c = (await S.conversations()).find((x) => x.other === from);
    if (c && c.lastFrom !== cloud.uid()) { title = c.otherName || title; body = String(c.lastText || body).slice(0, 140); }
  } catch {}
  try {
    const n = new Notification(title, { body, icon: "../images/icon-512.png", tag: "tunvy-dm-" + from });
    n.onclick = () => { window.focus(); go("chat/" + from); n.close(); };
  } catch {}
}

// Autoplay: songs by the same artist from your library, then your likes, then trending.
async function more(last) {
  const lib = cloud.library(), a = firstArtist(last?.artist || "").toLowerCase();
  const pool = [...lib.likes, ...lib.history.map((x) => x.song), ...lib.playlists.flatMap((p) => p.songs)];
  const seen = new Set([last?.url]); const pick = [];
  for (const s of pool) if (a && String(s.artist).toLowerCase().includes(a) && !seen.has(s.url) && seen.add(s.url)) pick.push(s);
  for (const s of pool.sort(() => Math.random() - 0.5)) if (pick.length < 15 && !seen.has(s.url) && seen.add(s.url)) pick.push(s);
  if (pick.length < 5) { try { const t = await (await import("./yt.js")).trending(); for (const s of t) if (!seen.has(s.url) && seen.add(s.url)) pick.push(s); } catch {} }
  return pick.slice(0, 20);
}

// ---------- Keyboard ----------
addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea, select, [contenteditable]")) return;
  if (e.key === " " || e.key === "k") { e.preventDefault(); player.toggle(); }
  else if (e.key === "ArrowRight" && e.shiftKey) player.next();
  else if (e.key === "ArrowLeft" && e.shiftKey) player.prev();
  else if (e.key === "ArrowRight") player.seek(player.time() + 10);
  else if (e.key === "ArrowLeft") player.seek(player.time() - 10);
  else if (e.key === "l") { const s = player.state().song; if (s) toggleLike(s, barEls.like); }
  else if (e.key === "/") { e.preventDefault(); go("search"); }
  else if (e.key === "Escape" && npOpen) closeNp();
});

// ---------- Start ----------
function boot() {
  applySettings();
  buildShell();
  player.init("ytplayer");
  player.ev.on("song", onSong);
  player.ev.on("state", onState);
  player.ev.on("toast", (t) => toast(t, 3500));
  player.ev.on("error", (t) => toast(t, 6000));
  player.setAutoplaySource(more);
  const update = player.attachDock($("#ytdock"), () => { dockClass(); return currentSlot(); });
  addEventListener("hashchange", () => { route(); update(); });
  addEventListener("resize", update);
  cloud.events.on("sync", (s) => { if (typeof s === "string" && s.startsWith("Sync paused")) console.warn(s); });
  document.addEventListener("tunvy:likes", () => { refreshNowRows(); const s = player.state().song; if (s) for (const b of [barEls.like, np.like]) { const on = isLiked(s); b.classList.toggle("on", on); b.replaceChildren(icon(on ? "heart" : "heartO")); } });
  route();
  startJobs();
  requestAnimationFrame(frame);
  $("#app").hidden = false;
  setTimeout(() => $("#splash").classList.add("done"), store.get("seenSplash", false) ? 250 : 900);
  store.set("seenSplash", true);
  setTimeout(() => $("#splash")?.remove(), 1600);
  const s = store.get("resume", null);
  if (s?.song && videoId(s.song.url)) player.cue(s.song, s.at || 0);
  player.ev.on("song", (song) => store.set("resume", { song, at: 0 }));
  setInterval(() => { const st = player.state(); if (st.song && st.playing) store.set("resume", { song: st.song, at: Math.floor(player.time()) }); }, 5000);
}
try { boot(); } catch (e) {
  console.error(e);
  document.getElementById("splash")?.remove();
  document.body.append(h("div.empty", null, h("div.big", { text: "Tunvy couldn't start" }), h("p", { text: "Please refresh the page. If it keeps happening, try another browser." })));
}
