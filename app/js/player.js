// The Tunvy web player, built on YouTube's official embedded player (IFrame API), as YouTube's
// terms require for websites. The player is always visible (at least 200 × 200, as the terms ask):
// it lives in one fixed box that glides to wherever the cover should be (Now Playing, the side
// panel or a small floating card), so it never reloads when you move around the app.
// Its real size stays 200 × 200, so YouTube streams its lightest video quality (~1 MB a minute).
import { Emitter, videoId, store } from "./util.js";

export const ev = new Emitter();
const SIZE = 200;

let yt = null, ready = false, pendingId = null;
let queue = [], order = [], pos = -1;
let shuffle = store.get("shuffle", false), repeat = store.get("repeat", "off"); // off | all | one
let volume = store.get("volume", 80), muted = false;
let playing = false, buffering = false, current = null;
let startAt = 0, failed = 0;
let autoplayMore = null; // async (lastSong) => [songs] set by the app
export function setAutoplaySource(fn) { autoplayMore = fn; }

export const state = () => ({ song: current, playing, buffering, shuffle, repeat, volume, muted, queue: upNext(), index: pos, hasNext: pos < order.length - 1 || repeat !== "off" });

// ---------- Loading YouTube's player ----------
export function init(hostId) {
  window.onYouTubeIframeAPIReady = () => {
    yt = new window.YT.Player(hostId, {
      width: SIZE, height: SIZE, host: "https://www.youtube-nocookie.com",
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0, origin: location.origin, enablejsapi: 1 },
      events: {
        onReady: () => {
          ready = true; yt.setVolume(volume); if (muted) yt.mute();
          ev.emit("ready");
          if (pendingId) { const id = pendingId; pendingId = null; load(id, startAt, pendingCue); }
        },
        onStateChange: (e) => onState(e.data),
        onError: (e) => onError(e.data),
      },
    });
  };
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  s.onerror = () => ev.emit("error", "YouTube's player couldn't load. Check your connection or any content blocker.");
  document.head.append(s);
}

let pendingCue = false, cuedOnly = false;
export const wasCued = () => cuedOnly;
function load(id, at = 0, cueOnly = false) {
  if (!ready) { pendingId = id; startAt = at; pendingCue = cueOnly; return; }
  if (cueOnly) { yt.cueVideoById({ videoId: id, startSeconds: at || 0 }); emit(); return; }
  buffering = true; emit();
  yt.loadVideoById({ videoId: id, startSeconds: at || 0 });
}
/** Puts a song in the player without starting it (used to bring back the last song after a reload). */
export function cue(song, at = 0) {
  if (!videoId(song?.url) || current) return;
  queue = [song]; order = [0]; pos = 0; current = song; cuedOnly = true;
  ev.emit("song", current);
  load(videoId(song.url), at, true);
}

function onState(s) {
  // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  if (s === 1) { playing = true; buffering = false; failed = 0; }
  else if (s === 2) { playing = false; buffering = false; }
  else if (s === 3) buffering = true;
  else if (s === 0) { playing = false; ended(); }
  emit();
}
function onError(code) {
  const why = code === 101 || code === 150 ? "isn't allowed to play outside YouTube" : code === 100 ? "was removed from YouTube" : "couldn't play";
  ev.emit("toast", `“${current?.title || "This song"}” ${why}. Skipping it.`);
  if (++failed > 5) { failed = 0; playing = false; emit(); return; }
  next(true);
}
function emit() { ev.emit("state", state()); }

// ---------- Queue ----------
function upNext() { return order.slice(pos + 1).map((i) => queue[i]); }
function rebuildOrder(keepCurrent = true) {
  const cur = order[pos];
  order = queue.map((_, i) => i);
  if (shuffle) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    if (keepCurrent && cur != null) { order = [cur, ...order.filter((i) => i !== cur)]; pos = 0; }
  } else if (keepCurrent && cur != null) pos = order.indexOf(cur);
}

/** Play [songs] starting at [index]. */
export function playList(songs, index = 0, at = 0) {
  const list = songs.filter((s) => videoId(s.url));
  if (!list.length) return;
  const startSong = songs[index] && videoId(songs[index].url) ? songs[index] : list[0];
  queue = list.slice(); order = queue.map((_, i) => i);
  pos = Math.max(0, queue.indexOf(startSong));
  if (shuffle) rebuildOrder(true);
  start(at);
}
export function playSong(song) { playList([song], 0); }

function start(at = 0) {
  cuedOnly = false;
  current = queue[order[pos]];
  if (!current) return;
  ev.emit("song", current);
  load(videoId(current.url), at);
  emit();
}

export function toggle() {
  if (!current || !ready) return;
  if (playing) yt.pauseVideo(); else yt.playVideo();
}
export function play() { if (ready && current) yt.playVideo(); }
export function pause() { if (ready && current) yt.pauseVideo(); }

export async function next(auto = false) {
  if (!queue.length) return;
  if (auto && repeat === "one") { seek(0); play(); return; }
  if (pos < order.length - 1) { pos++; start(); return; }
  if (repeat === "all") { pos = 0; start(); return; }
  // End of the queue: Autoplay keeps the music going with similar songs.
  if (autoplayMore && store.get("settings", {}).autoplay !== false) {
    try {
      const more = (await autoplayMore(current)).filter((s) => !queue.some((q) => q.url === s.url));
      if (more.length) { const base = queue.length; queue.push(...more); order.push(...more.map((_, i) => base + i)); pos++; start(); return; }
    } catch {}
  }
  playing = false; emit();
}
export function prev() {
  if (!queue.length) return;
  if (time() > 4 || pos === 0) { seek(0); return; }
  pos--; start();
}
function ended() { next(true); }

export function playAt(i) { // i = index in upNext()
  const target = pos + 1 + i;
  if (target >= order.length) return;
  pos = target; start();
}
export function addNext(song) {
  if (!current) return playSong(song);
  queue.push(song); order.splice(pos + 1, 0, queue.length - 1); emit();
  ev.emit("toast", "Playing next");
}
export function addToQueue(song) {
  if (!current) return playSong(song);
  queue.push(song); order.push(queue.length - 1); emit();
  ev.emit("toast", "Added to the queue");
}
export function removeAt(i) {
  const target = pos + 1 + i;
  if (target >= order.length) return;
  order.splice(target, 1); emit();
}
export function moveInQueue(from, to) {
  const a = pos + 1 + from, b = pos + 1 + to;
  if (a >= order.length || b >= order.length) return;
  const [x] = order.splice(a, 1); order.splice(b, 0, x); emit();
}

export function setShuffle(v) { shuffle = v; store.set("shuffle", v); rebuildOrder(true); emit(); }
export function cycleRepeat() { repeat = repeat === "off" ? "all" : repeat === "all" ? "one" : "off"; store.set("repeat", repeat); emit(); }

// ---------- Time, volume ----------
export const time = () => (ready && current ? yt.getCurrentTime?.() || 0 : 0);
export const duration = () => (ready && current ? yt.getDuration?.() || current?.duration || 0 : current?.duration || 0);
export const loadedFraction = () => (ready && current ? yt.getVideoLoadedFraction?.() || 0 : 0);
export function seek(sec) { if (ready && current) { yt.seekTo(Math.max(0, sec), true); ev.emit("seek", sec); } }
export function setVolume(v) {
  volume = Math.round(Math.max(0, Math.min(100, v))); store.set("volume", volume);
  if (ready) { yt.setVolume(volume); if (volume > 0 && muted) { yt.unMute(); muted = false; } }
  emit();
}
export function toggleMute() { muted = !muted; if (ready) muted ? yt.mute() : yt.unMute(); emit(); }

// ---------- The floating player box ----------
let dock = null, slotFn = () => null, raf = 0;
export function attachDock(el, getSlot) {
  dock = el; slotFn = getSlot;
  const update = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
  addEventListener("resize", update, { passive: true });
  addEventListener("scroll", update, { passive: true, capture: true });
  new ResizeObserver(update).observe(document.body);
  setInterval(place, 400); // catches layout changes the observers miss (animations, fonts)
  return update;
}
/** Moves the player box onto the current slot: same 200 px player, scaled to fit. */
export function place() {
  if (!dock) return;
  const slot = slotFn();
  if (!slot || !current) { dock.classList.add("away"); return; }
  const r = slot.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) { dock.classList.add("away"); return; }
  dock.classList.remove("away");
  const scale = Math.max(1, Math.min(r.width, r.height) / SIZE); // never smaller than YouTube's minimum
  const x = r.left + (r.width - SIZE * scale) / 2, y = r.top + (r.height - SIZE * scale) / 2;
  dock.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  dock.style.borderRadius = `${(slot.dataset.radius ? Number(slot.dataset.radius) : 18) / scale}px`;
}
