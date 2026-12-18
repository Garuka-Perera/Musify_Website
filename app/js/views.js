// The pages of the web app. Each view fills [el] and may return a cleanup function.
import { h, clear, fmtTime, greeting, cover, videoId, store, debounce, colorOf, ago, fmtMinutes } from "./util.js";
import { library, profile, signedIn, signIn, createAccount, resetPassword, signInWithGoogle, events as cloudEvents } from "./cloud.js";
import * as player from "./player.js";
import * as yt from "./yt.js";
import { GOOGLE_CLIENT_ID } from "./config.js";
import { icon, coverEl, collage, avatarEl, eqIcon, toast, openSheet, durText, googleIcon } from "./ui.js";
import { go, isLiked, toggleLike, songMenu, createPlaylist, isFollowing, toggleFollow, firstArtist, deletePlaylistSheet, renamePlaylist, settings } from "./actions.js";

// ---------- Shared pieces ----------
export function songRow(song, list, i, ctx = {}) {
  const cur = player.state().song;
  const row = h("div.song", { role: "button", tabindex: 0, "data-url": song.url, class: cur?.url === song.url ? "now" : null });
  const liked = isLiked(song);
  const likeBtn = h("button.icon-btn.like", { type: "button", "aria-label": liked ? "Unlike" : "Like", class: liked ? "on" : null, onclick: (e) => { e.stopPropagation(); toggleLike(song, likeBtn); } }, icon(liked ? "heart" : "heartO"));
  row.append(
    h("span.num", null, cur?.url === song.url ? eqIcon() : String(i + 1)),
    coverEl(song),
    h("div.st", null, h("b", { text: song.title }), h("span", { text: song.artist })),
    likeBtn,
    h("span.dur", { text: durText(song) }),
    h("button.icon-btn", { type: "button", "aria-label": "More", onclick: (e) => { e.stopPropagation(); songMenu(song, ctx); } }, icon("more")),
  );
  const play = () => (ctx.single ? player.playSong(song) : player.playList(list, i));
  row.addEventListener("click", play);
  row.addEventListener("keydown", (e) => { if (e.key === "Enter") play(); });
  row.addEventListener("contextmenu", (e) => { e.preventDefault(); songMenu(song, ctx); });
  return row;
}
export function songList(list, ctx = {}) { return h("div.songs", null, list.map((s, i) => songRow(s, list, i, ctx))); }

function card({ title, sub, cov, onClick, onPlay, round }) {
  const c = h("div.card" + (round ? ".artist" : ""), { role: "button", tabindex: 0, onclick: onClick, onkeydown: (e) => { if (e.key === "Enter") onClick(); } },
    cov, h("b", { text: title }), sub ? h("small", { text: sub }) : null);
  if (onPlay) c.append(h("button.cplay", { type: "button", "aria-label": "Play " + title, onclick: (e) => { e.stopPropagation(); onPlay(); } }, icon("play")));
  return c;
}
const songCard = (s, list, i) => card({ title: s.title, sub: s.artist, cov: coverEl(s), onClick: () => player.playList(list, i), onPlay: () => player.playList(list, i) });
function section(title, link, content) {
  return h("section", null, h("div.sec", null, h("h2", { text: title }), link ? h("a", { href: link[1], text: link[0] }) : null), content);
}
function quickTile(label, cov, onClick, onPlay) {
  return h("div.qtile", { role: "button", tabindex: 0, onclick: onClick, onkeydown: (e) => { if (e.key === "Enter") onClick(); } }, cov, h("span", { text: label }),
    onPlay ? h("button.qplay", { type: "button", "aria-label": "Play " + label, onclick: (e) => { e.stopPropagation(); onPlay(); } }, icon("play")) : null);
}
const likedCov = (cls = "") => h("div.cov.liked-cov" + cls, null, icon("heart"));
const recentCov = (cls = "") => h("div.cov.recent-cov" + cls, null, icon("history"));
function skeletonRow(n = 6) { return h("div.row", null, Array.from({ length: n }, () => h("div.card", null, h("div.skel", { style: { aspectRatio: "1", width: "100%" } }), h("div.skel", { style: { height: "14px", width: "80%" } })))); }
function emptyState(ic, big, text, action) { return h("div.empty", null, icon(ic), h("div.big", { text: big }), h("p", { text }), action || null); }

/** Recently played songs without repeats. */
export function recent(n = 30) {
  const seen = new Set(), out = [];
  for (const { song } of library().history) { if (song?.url && !seen.has(song.url)) { seen.add(song.url); out.push(song); if (out.length >= n) break; } }
  return out;
}
/** The artists you play most (from history and likes). */
function topArtists(n = 8) {
  const score = new Map();
  for (const { song } of library().history.slice(0, 400)) { const a = firstArtist(song.artist); if (a && a !== "YouTube") score.set(a, (score.get(a) || 0) + 1); }
  for (const s of library().likes) { const a = firstArtist(s.artist); if (a && a !== "YouTube") score.set(a, (score.get(a) || 0) + 2); }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name]) => name);
}
function songsBy(name) {
  const n = name.toLowerCase(), seen = new Set();
  return [...library().likes, ...library().history.map((x) => x.song), ...library().playlists.flatMap((p) => p.songs)]
    .filter((s) => s && String(s.artist).toLowerCase().includes(n) && !seen.has(s.url) && seen.add(s.url));
}
const shuffled = (a) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
/** Daily mixes from what you listen to: one per top artist, padded with songs you like. */
export function mixes() {
  const out = [], likes = library().likes;
  for (const a of topArtists(6)) {
    const mine = songsBy(a);
    if (mine.length < 2) continue;
    const others = shuffled(likes.filter((s) => !mine.includes(s))).slice(0, 12);
    out.push({ name: `${a} Mix`, sub: `${a} and songs you love`, songs: shuffled([...mine.slice(0, 15), ...others]) });
  }
  if (likes.length >= 6) out.unshift({ name: "Liked Mix", sub: "Your liked songs, shuffled", songs: shuffled(likes).slice(0, 60) });
  return out;
}

// ---------- Home ----------
export function home(el) {
  const p = profile();
  const name = p?.name || "";
  el.append(h("div.hello", null,
    h("div", null, h("small", { text: "Tunvy" }), h("h1", { text: name ? `${greeting()}, ${name}` : greeting() }), h("p", { text: "What do you want to hear?" })),
    p ? h("button", { type: "button", "aria-label": "Account", onclick: () => go("settings") }, avatarEl(p.name, p.color, p.photo, 52)) : h("button.btn.primary.small", { type: "button", onclick: () => authSheet(), text: "Sign in" })));

  const lib = library();
  const tiles = [quickTile("Liked songs", likedCov(), () => go("likes"), lib.likes.length ? () => player.playList(lib.likes, 0) : null),
    quickTile("Recently played", recentCov(), () => go("history"), recent().length ? () => player.playList(recent(), 0) : null)];
  for (const pl of lib.playlists.slice(0, 4)) tiles.push(quickTile(pl.name, collage(pl.songs), () => go("playlist/" + pl.id), pl.songs.length ? () => player.playList(pl.songs, 0) : null));
  el.append(h("div.quick", null, tiles));

  const handoff = h("div"); el.append(handoff);
  import("./cloud.js").then(async (c) => {
    const np = await c.loadNowPlaying(); if (!np?.song || player.state().song) return;
    handoff.append(h("div.top-result", { style: { marginTop: "22px" }, onclick: () => { player.playList([np.song], 0, np.position || 0); handoff.remove(); } },
      coverEl(np.song), h("div", null, h("p", { text: `Continue from ${np.deviceName || "your other device"}` }), h("h3", { text: np.song.title }), h("p", { text: np.song.artist }))));
  });

  const r = recent(12);
  if (r.length) el.append(section("Jump back in", ["See all", "#/history"], h("div.row", null, r.map((s, i) => songCard(s, r, i)))));
  const mx = mixes();
  if (mx.length) el.append(section("Made for you", null, h("div.row", null, mx.map((m) => card({ title: m.name, sub: m.sub, cov: collage(m.songs), onClick: () => player.playList(m.songs, 0), onPlay: () => player.playList(m.songs, 0) })))));
  const fol = library().followed || [];
  if (fol.length) el.append(section("Your artists", null, h("div.row", null, fol.slice(0, 20).map((a) => card({ title: a.name, sub: "Artist", round: true, cov: coverEl(a.artwork || songsBy(a.name)[0] || "", "round"), onClick: () => go("artist/" + encodeURIComponent(a.name)) })))));

  // What's on top now, in the languages chosen in Settings (1.8.7).
  if (yt.searchAvailable()) {
    const langs = (settings().languages || []).filter((k) => yt.LANGS.some((l) => l.key === k));
    for (const key of langs.length ? langs : ["sinhala", "english"]) {
      const lang = yt.LANGS.find((l) => l.key === key);
      const holder = skeletonRow(); el.append(section(lang.title, null, holder));
      yt.top(key).then((list) => holder.replaceWith(list.length ? h("div.row", null, list.map((s, i) => songCard(s, list, i))) : h("p.note", { text: "Nothing here right now." })))
        .catch((e) => holder.replaceWith(h("p.note", { text: e.message })));
    }
  }
  if (!r.length && !lib.likes.length && !lib.playlists.length) {
    el.append(emptyState("sparkle", "Your music starts here", signedIn() ? "Search for a song you love, or like songs in the app on your phone: they'll show up here." : "Sign in with your Tunvy account to bring your library, playlists and friends from your phone.",
      signedIn() ? h("button.btn.primary", { type: "button", onclick: () => go("search"), text: "Search" }) : h("button.btn.primary", { type: "button", onclick: () => authSheet(), text: "Sign in" })));
  }
}

// ---------- Search ----------
export function search(el, q = "") {
  const input = h("input", { type: "search", placeholder: "Songs, artists or a YouTube link", value: q, enterkeyhint: "search", autocomplete: "off", "aria-label": "Search" });
  el.append(h("div.search-box", null, h("label", null, icon("search"), input)));
  const out = h("div"); el.append(out);
  const recentQ = () => store.get("recentSearches", []);
  const local = (text) => {
    const t = text.toLowerCase(); if (!t) return [];
    const seen = new Set();
    return [...library().likes, ...recent(200), ...library().playlists.flatMap((p) => p.songs)].filter((s) => (s.title + " " + s.artist).toLowerCase().includes(t) && !seen.has(s.url) && seen.add(s.url)).slice(0, 8);
  };
  const showStart = () => {
    clear(out);
    const rs = recentQ();
    if (rs.length) out.append(section("Recent searches", null, h("div.chips", null, rs.map((x) => h("button.chip", { type: "button", onclick: () => { input.value = x; run(); }, text: x })))));
    if (!yt.searchAvailable()) out.append(h("p.note.warn", { style: { marginTop: "20px" } }, h("b", { text: "YouTube search isn't switched on yet. " }), "You can still search your own library and liked songs here, and play everything you've saved. The site owner adds a free YouTube search key to switch it on."));
    const ar = topArtists(10);
    if (ar.length) out.append(section("Your top artists", null, h("div.row", null, ar.map((a) => card({ title: a, sub: "Artist", round: true, cov: coverEl(songsBy(a)[0] || "", "round"), onClick: () => go("artist/" + encodeURIComponent(a)) })))));
  };
  let ranFor = null;
  const showLocal = debounce(() => {
    const t = input.value.trim(); if (!t) return showStart();
    if (t === ranFor) return; // Enter was pressed: keep the YouTube results
    const l = local(t); clear(out);
    if (l.length) out.append(section("In your library", null, songList(l, { single: false })));
    out.append(h("p.note", { style: { marginTop: "14px" } }, yt.searchAvailable() ? "Press Enter to search YouTube Music." : "Only your library is searchable for now."));
  }, 150);
  const run = async () => {
    const t = input.value.trim(); if (!t) return;
    ranFor = t;
    store.set("recentSearches", [t, ...recentQ().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 10));
    history.replaceState(null, "", "#/search/" + encodeURIComponent(t));
    const vid = videoId(t);
    clear(out);
    const l = local(t);
    if (!yt.searchAvailable()) { if (l.length) out.append(section("In your library", null, songList(l))); else out.append(emptyState("search", "Nothing in your library", "YouTube search isn't switched on yet, so only your saved music is searchable.")); return; }
    out.append(h("div", null, Array.from({ length: 6 }, () => h("div.skel", { style: { height: "58px", margin: "8px 0" } }))));
    try {
      if (vid && !t.includes(" ")) { const s = { url: `https://music.youtube.com/watch?v=${vid}`, title: "YouTube link", artist: "", artwork: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` }; clear(out); out.append(section("From your link", null, songList([s]))); return; }
      if (/[?&]list=/.test(t)) { clear(out); out.append(h("button.btn.primary", { type: "button", onclick: () => importSheet(t), text: "Import this playlist" })); return; }
      const res = await yt.search(t);
      clear(out);
      if (!res.length) { out.append(emptyState("search", "No songs found", "Try different words, or check the spelling.")); return; }
      const top = res[0];
      const artists = [...new Set(res.map((s) => firstArtist(s.artist)).filter((a) => a && a !== "YouTube"))].slice(0, 8);
      out.append(h("div.two", null,
        section("Top result", null, h("div.top-result", { onclick: () => player.playList(res, 0) }, coverEl(top), h("div", null, h("h3", { text: top.title }), h("p", { text: `Song · ${top.artist}` })))),
        section("Songs", null, songList(res.slice(0, 5)))));
      if (artists.length) out.append(section("Artists", null, h("div.row", null, artists.map((a) => card({ title: a, sub: "Artist", round: true, cov: coverEl(res.find((s) => firstArtist(s.artist) === a), "round"), onClick: () => go("artist/" + encodeURIComponent(a)) })))));
      if (res.length > 5) out.append(section("More songs", null, songList(res.slice(5).map((s) => s), {})));
      if (l.length) out.append(section("In your library", null, songList(l)));
    } catch (e) { clear(out); out.append(h("p.note.warn", { text: e.message })); if (l.length) out.append(section("In your library", null, songList(l))); }
  };
  input.addEventListener("input", showLocal);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  if (q) run(); else showStart();
  setTimeout(() => input.focus({ preventScroll: true }), 80);
}

// ---------- Library ----------
export function libraryView(el, tab = "playlists") {
  el.append(h("div.page-head", null, h("div", null, h("h1", { text: "Your library" }), h("p", { text: signedIn() ? "Synced with your phone and computer." : "Saved in this browser. Sign in to sync it." })),
    h("div.chips", null, h("button.btn.primary.small", { type: "button", onclick: newPlaylistSheet }, icon("plus"), "New playlist"), h("button.btn.ghost.small", { type: "button", onclick: () => importSheet("") }, icon("link"), "Import"))));
  const tabs = [["playlists", "Playlists"], ["songs", "Liked songs"], ["artists", "Artists"], ["history", "History"]];
  el.append(h("div.tabs-row", null, tabs.map(([k, l]) => h("button.chip", { type: "button", class: k === tab ? "on" : null, onclick: () => go("library/" + k), text: l }))));
  const lib = library();
  if (tab === "playlists") {
    const items = [card({ title: "Liked songs", sub: `${lib.likes.length} songs`, cov: likedCov(), onClick: () => go("likes"), onPlay: lib.likes.length ? () => player.playList(lib.likes, 0) : null }),
      ...lib.playlists.map((p) => card({ title: p.name, sub: `${p.songs.length} songs`, cov: collage(p.songs), onClick: () => go("playlist/" + p.id), onPlay: p.songs.length ? () => player.playList(p.songs, 0) : null }))];
    el.append(h("div.grid", null, items));
  } else if (tab === "songs") {
    el.append(lib.likes.length ? songList(lib.likes) : emptyState("heartO", "No liked songs yet", "Tap the heart on any song to save it here."));
  } else if (tab === "artists") {
    const names = [...new Set([...(lib.followed || []).map((a) => a.name), ...topArtists(30)])];
    el.append(names.length ? h("div.grid", null, names.map((a) => card({ title: a, sub: isFollowing(a) ? "Following" : "Artist", round: true, cov: coverEl((lib.followed || []).find((x) => x.name === a)?.artwork || songsBy(a)[0] || "", "round"), onClick: () => go("artist/" + encodeURIComponent(a)) })))
      : emptyState("person", "No artists yet", "Artists you follow and play often show up here."));
  } else {
    el.append(lib.history.length ? h("div.songs", null, lib.history.slice(0, 200).map((x, i, all) => songRow(x.song, all.map((y) => y.song), i))) : emptyState("history", "Nothing played yet", "Songs you play on any device show up here."));
  }
}
function newPlaylistSheet() {
  openSheet((box, close) => {
    const input = h("input.input", { placeholder: "Playlist name", maxlength: 80 });
    const make = () => { if (!input.value.trim()) return input.focus(); const id = createPlaylist(input.value); close(); go("playlist/" + id); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") make(); });
    box.append(h("h2", { text: "New playlist" }), h("p", { text: "Give it a name. You can add songs from any song's ··· menu." }), input,
      h("div.chips", { style: { justifyContent: "flex-end", marginTop: "14px" } }, h("button.btn.ghost", { type: "button", onclick: close, text: "Cancel" }), h("button.btn.primary", { type: "button", onclick: make, text: "Create" })));
  });
}
export function importSheet(link) {
  openSheet((box, close) => {
    const input = h("input.input", { placeholder: "YouTube or YouTube Music playlist link", value: link || "" });
    const err = h("div.err");
    const btn = h("button.btn.primary", { type: "button", text: "Import" });
    btn.onclick = async () => {
      if (!yt.searchAvailable()) { err.textContent = "Importing needs YouTube search to be switched on for this site."; return; }
      btn.disabled = true; btn.textContent = "Importing…"; err.textContent = "";
      try { const p = await yt.playlist(input.value.trim()); const id = createPlaylist(p.name, p.songs); close(); toast(`Imported ${p.songs.length} songs`); go("playlist/" + id); }
      catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = "Import"; }
    };
    box.append(h("h2", { text: "Import a playlist" }), h("p", { text: "Paste a public playlist link from YouTube or YouTube Music. It becomes a Tunvy playlist on all your devices." }), input, err,
      h("div.chips", { style: { justifyContent: "flex-end" } }, h("button.btn.ghost", { type: "button", onclick: close, text: "Cancel" }), btn));
  });
}

async function tint(el, song) {
  const c = await colorOf(cover(song)); if (c) el.style.setProperty("--c", c.join(","));
}
function listPage(el, { kind, title, sub, songs, cov, actions = [], ctx = {} }) {
  const hero = h("div.hero", null, cov, h("div.info", null, h("small", { text: kind }), h("h1", { text: title }), h("p", { text: sub }),
    h("div.actions", null,
      songs.length ? h("button.play", { type: "button", "aria-label": "Play", onclick: () => player.playList(songs, 0) }, icon("play")) : null,
      songs.length ? h("button.icon-btn", { type: "button", "aria-label": "Shuffle", onclick: () => { player.setShuffle(true); player.playList(songs, Math.floor(Math.random() * songs.length)); } }, icon("shuffle")) : null,
      actions)));
  el.append(hero);
  if (songs[0]) tint(hero, songs[0]);
  el.append(songs.length ? songList(songs, ctx) : emptyState("sparkle", "No songs here yet", "Add songs with the ··· menu on any song."));
}
export function likes(el) {
  const s = library().likes;
  listPage(el, { kind: "Playlist", title: "Liked songs", sub: `${s.length} songs${profile() ? " · " + profile().name : ""}`, songs: s, cov: likedCov() });
}
export function historyView(el) {
  const s = recent(200);
  listPage(el, { kind: "Your history", title: "Recently played", sub: `${s.length} songs`, songs: s, cov: recentCov() });
}
export function playlist(el, id) {
  const p = library().playlists.find((x) => x.id === id);
  if (!p) { el.append(emptyState("sparkle", "Playlist not found", "It may have been deleted on another device.", h("button.btn.primary", { type: "button", onclick: () => go("library"), text: "Your library" }))); return; }
  const more = h("button.icon-btn", { type: "button", "aria-label": "Playlist options", onclick: () => openSheet((box, close) => {
    box.append(h("h2", { text: p.name }));
    const input = h("input.input", { value: p.name, maxlength: 80 });
    box.append(h("div", { style: { display: "flex", gap: "8px", margin: "10px 0 14px" } }, input, h("button.btn.primary", { type: "button", onclick: () => { renamePlaylist(p.id, input.value); close(); toast("Renamed"); }, text: "Rename" })));
    box.append(h("div.menu", null, h("button", { type: "button", onclick: () => { close(); deletePlaylistSheet(p, () => go("library")); } }, icon("trash"), h("span", { text: "Delete playlist" }))));
  }) }, icon("more"));
  listPage(el, { kind: "Playlist", title: p.name, sub: `${p.songs.length} songs`, songs: p.songs, cov: collage(p.songs), actions: [more], ctx: { playlistId: p.id } });
}

// ---------- Artist ----------
export function artist(el, name) {
  const mine = songsBy(name);
  const followBtn = h("button.btn.small", { type: "button", class: isFollowing(name) ? "ghost" : "primary", text: isFollowing(name) ? "Following" : "Follow" });
  const art = (library().followed || []).find((a) => a.name.toLowerCase() === name.toLowerCase())?.artwork;
  followBtn.onclick = () => { const on = toggleFollow(name, art || cover(mine[0] || {})); followBtn.textContent = on ? "Following" : "Follow"; followBtn.className = "btn small " + (on ? "ghost" : "primary"); };
  const coverBox = coverEl(art || mine[0] || "", "round");
  const hero = h("div.hero", null, coverBox, h("div.info", null, h("small", { text: "Artist" }), h("h1", { text: name }), h("p", { text: mine.length ? `${mine.length} songs in your library` : "Songs on YouTube Music" }),
    h("div.actions", null, h("button.play", { type: "button", "aria-label": "Play", onclick: () => playAll() }, icon("play")), followBtn)));
  el.append(hero);
  if (mine[0]) tint(hero, mine[0]);
  const pop = h("div"); el.append(section("Popular", null, pop));
  let popular = [];
  const playAll = () => { const all = [...popular, ...mine.filter((m) => !popular.some((p) => p.url === m.url))]; if (all.length) player.playList(all, 0); };
  if (yt.searchAvailable()) {
    pop.append(h("div", null, Array.from({ length: 5 }, () => h("div.skel", { style: { height: "58px", margin: "8px 0" } }))));
    yt.search(name).then((res) => {
      popular = res.filter((s) => s.artist.toLowerCase().includes(name.toLowerCase().slice(0, 5))).slice(0, 10);
      if (!popular.length) popular = res.slice(0, 10);
      clear(pop).append(songList(popular));
      if (!mine.length && popular[0]) { tint(hero, popular[0]); coverBox.replaceWith(coverEl(popular[0], "round")); }
    }).catch((e) => clear(pop).append(h("p.note", { text: e.message })));
  } else pop.append(h("p.note", { text: "Popular songs show up here once YouTube search is switched on for this site." }));
  if (mine.length) el.append(section("In your library", null, songList(mine)));
}

// ---------- Sign in ----------
let gisLoaded = false;
export function authSheet(mode = "in") {
  openSheet((box, close) => {
    const err = h("div.err");
    const name = h("input.input", { placeholder: "Your name", autocomplete: "nickname", maxlength: 40 });
    const email = h("input.input", { type: "email", placeholder: "Email", autocomplete: "email" });
    const pass = h("input.input", { type: "password", placeholder: "Password", autocomplete: mode === "in" ? "current-password" : "new-password" });
    const btn = h("button.btn.primary", { type: "button", style: { width: "100%" }, text: mode === "in" ? "Sign in" : "Create account" });
    const busy = (on) => { btn.disabled = on; btn.textContent = on ? "One moment…" : mode === "in" ? "Sign in" : "Create account"; };
    const done = (msg) => { close(); toast(msg || "Signed in"); };
    btn.onclick = async () => {
      err.textContent = "";
      if (!email.value.includes("@")) { err.textContent = "Type your email address."; return; }
      if (pass.value.length < 6) { err.textContent = "Use a password of at least 6 characters."; return; }
      busy(true);
      try { done(mode === "in" ? await signIn(email.value, pass.value) : await createAccount(name.value, email.value, pass.value)); }
      catch (e) { err.textContent = e.message; busy(false); }
    };
    [email, pass, name].forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") btn.click(); }));
    box.append(h("h2", { text: mode === "in" ? "Sign in to Tunvy" : "Create your Tunvy account" }),
      h("p", { text: "The same account as the Tunvy app on your phone, so your library, friends and Charts are all here." }));
    const g = h("div", { style: { display: "flex", justifyContent: "center", minHeight: "44px" } });
    box.append(g, h("div.or", { text: "or with email" }));
    if (mode === "up") box.append(h("label.field", null, h("span", { text: "Name" }), name));
    box.append(h("label.field", null, h("span", { text: "Email" }), email), h("label.field", null, h("span", { text: "Password" }), pass), err, btn);
    const links = h("div.chips", { style: { justifyContent: "space-between", marginTop: "14px" } },
      h("button.chip", { type: "button", onclick: () => { close(); authSheet(mode === "in" ? "up" : "in"); }, text: mode === "in" ? "New here? Create an account" : "Have an account? Sign in" }),
      mode === "in" ? h("button.chip", { type: "button", onclick: async () => { if (!email.value.includes("@")) { err.textContent = "Type your email first, then tap this again."; return; } try { await resetPassword(email.value); err.className = "ok-msg"; err.textContent = "Check your email for a reset link."; } catch (e) { err.textContent = e.message; } }, text: "Forgot password?" }) : null);
    box.append(links);
    // Google's own sign-in button (Google Identity Services).
    const fallback = () => g.replaceChildren(h("button.btn.ghost", { type: "button", style: { width: "100%" }, onclick: () => { err.textContent = "Google sign-in isn't set up for this website yet. Use email for now."; } }, googleIcon(), "Continue with Google"));
    const render = () => {
      try {
        window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async (r) => { err.textContent = ""; try { done(await signInWithGoogle(r.credential)); } catch (e) { err.textContent = e.message; } }, ux_mode: "popup", itp_support: true });
        window.google.accounts.id.renderButton(g, { theme: "filled_black", size: "large", shape: "pill", text: "continue_with", width: Math.min(360, box.clientWidth - 44 || 320) });
      } catch { fallback(); }
    };
    if (window.google?.accounts?.id) render();
    else if (!gisLoaded) {
      gisLoaded = true;
      const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
      s.onload = render; s.onerror = () => { gisLoaded = false; fallback(); };
      document.head.append(s);
    } else setTimeout(() => (window.google?.accounts?.id ? render() : fallback()), 1200);
  });
}
cloudEvents.on("auth", () => {});
export { emptyState, section, card, quickTile, likedCov, topArtists, songsBy, fmtMinutes, ago, fmtTime };
