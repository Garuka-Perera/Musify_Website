// Social, Charts, Settings, Wrapped and Jams.
import { h, clear, ago, fmtMinutes, shrinkImage, cover, store } from "./util.js";
import { library, profile, signedIn, signOut, updateProfile, sync, uid, events as cloudEvents } from "./cloud.js";
import * as S from "./social.js";
import * as player from "./player.js";
import { VERSION } from "./config.js";
import { LANGS } from "./yt.js";
import { icon, coverEl, avatarEl, toast, openSheet, confirmSheet, menu } from "./ui.js";
import { go, settings, setSetting, firstArtist } from "./actions.js";
import { authSheet, emptyState, section } from "./views.js";

const needSignIn = (el, what) => el.append(emptyState("social", "Sign in first", `${what} needs your Tunvy account.`, h("button.btn.primary", { type: "button", onclick: () => authSheet(), text: "Sign in" })));
const personAvatar = (id, name, color, photo, size) => avatarEl(name, color, S.photoOf(id) || photo, size);

// ---------- Social ----------
export function social(el, tab = "friends") {
  el.append(h("div.page-head", null, h("div", null, h("h1", { text: "Social" }), h("p", { text: "Friends, messages and the Tunvy community." }))));
  el.append(h("div.tabs-row", null, [["friends", "Friends"], ["messages", "Messages"], ["community", "Community"]].map(([k, l]) => h("button.chip", { type: "button", class: k === tab ? "on" : null, onclick: () => go("social/" + k), text: l }))));
  if (!signedIn()) return needSignIn(el, "Social");
  const body = h("div"); el.append(body);
  if (tab === "messages") return messagesTab(body);
  if (tab === "community") return communityTab(body);
  return friendsTab(body);
}

function friendsTab(el) {
  const codeBox = h("div.code-card", null, h("div", null, h("small", { text: "Your friend code" }), h("b", { text: "…" })),
    h("div.chips", null, h("button.btn.ghost.small", { type: "button", onclick: () => addSheet() }, icon("plus"), "Add a friend")));
  el.append(codeBox);
  S.myCode().then((c) => {
    codeBox.querySelector("b").textContent = S.pretty(c);
    codeBox.querySelector(".chips").prepend(h("button.btn.primary.small", { type: "button", onclick: async () => { try { await navigator.clipboard.writeText(S.pretty(c)); toast("Code copied"); } catch { toast(S.pretty(c), 5000); } }, text: "Copy" }));
  }).catch((e) => { codeBox.querySelector("b").textContent = "—"; toast(e.message); });
  const reqBox = h("div"); el.append(reqBox);
  const list = h("div", null, h("div.skel", { style: { height: "64px", margin: "8px 0" } }), h("div.skel", { style: { height: "64px", margin: "8px 0" } })); el.append(section("Friends", null, list));
  const load = async () => {
    const [reqs, fr] = await Promise.all([S.requests().catch(() => []), S.friends().catch((e) => { toast(e.message); return []; })]);
    clear(reqBox);
    if (reqs.length) reqBox.append(section("Friend requests", null, h("div", null, reqs.map((r) => h("div.person", null, personAvatar(r.uid, r.name, r.color, r.photo, 44), h("div.who", null, h("b", { text: r.name }), h("span", { text: "wants to be friends" })),
      h("button.btn.primary.small", { type: "button", onclick: async () => { await S.answer(r.uid, true); toast(`You and ${r.name} are friends`); load(); }, text: "Accept" }),
      h("button.btn.ghost.small", { type: "button", onclick: async () => { await S.answer(r.uid, false); load(); }, text: "Ignore" }))))));
    S.wantPhotos(fr.map((f) => f.uid));
    clear(list);
    if (!fr.length) { list.append(emptyState("social", "No friends yet", "Share your code, or add a friend with theirs. You'll see what they're listening to and can message them.")); return; }
    for (const f of fr.sort((a, b) => (b.card?.np?.at || 0) - (a.card?.np?.at || 0))) {
      const c = f.card || {}, act = S.activityText(c.np);
      const row = h("div.person", { role: "button", tabindex: 0, onclick: () => go("chat/" + f.uid) }, personAvatar(f.uid, c.name, c.color, c.photo, 48),
        h("div.who", null, h("b", { text: c.name || "Friend" }), act ? h("span", { class: act.live ? "live" : null }, act.live ? h("i.live-dot") : null, act.text) : h("span", { text: "Not listening yet" })),
        c.np?.song ? h("button.icon-btn", { type: "button", "aria-label": "Play their song", onclick: (e) => { e.stopPropagation(); player.playSong(c.np.song); } }, icon("play")) : null,
        h("button.icon-btn", { type: "button", "aria-label": "Message", onclick: (e) => { e.stopPropagation(); go("chat/" + f.uid); } }, icon("chat")),
        h("button.icon-btn", { type: "button", "aria-label": "More", onclick: (e) => { e.stopPropagation(); confirmSheet(`Remove ${c.name || "this friend"}?`, "You'll stop seeing each other's listening and messages.", "Remove", async () => { await S.removeFriend(f.uid); toast("Removed"); load(); }); } }, icon("more")));
      list.append(row);
    }
  };
  load();
  const t = setInterval(load, 60_000);
  const off = S.bus.on("photos", () => {});
  return () => { clearInterval(t); off(); };
}
function addSheet() {
  openSheet((box, close) => {
    const input = h("input.input", { placeholder: "ABCD-2345", autocapitalize: "characters", maxlength: 12 });
    const err = h("div.err");
    const btn = h("button.btn.primary", { type: "button", text: "Add friend" });
    btn.onclick = async () => { btn.disabled = true; err.textContent = ""; try { await S.addFriend(input.value); close(); toast("Request sent. You'll be friends once they accept."); go("social/friends"); } catch (e) { err.textContent = e.message; btn.disabled = false; } };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") btn.click(); });
    box.append(h("h2", { text: "Add a friend" }), h("p", { text: "Type the code from their Tunvy app (Social → Friends)." }), input, err, h("div.chips", { style: { justifyContent: "flex-end" } }, h("button.btn.ghost", { type: "button", onclick: close, text: "Cancel" }), btn));
  });
}

function messagesTab(el) {
  const list = h("div", null, h("div.skel", { style: { height: "64px", margin: "8px 0" } })); el.append(list);
  S.watch(true); S.markRead();
  const load = async () => {
    try {
      const cs = await S.conversations();
      S.wantPhotos(cs.map((c) => c.other));
      clear(list);
      if (!cs.length) { list.append(emptyState("chat", "No messages yet", "Open a friend from the Friends tab to start a private chat.")); return; }
      for (const c of cs) list.append(h("div.person", { role: "button", tabindex: 0, onclick: () => go("chat/" + c.other) }, personAvatar(c.other, c.otherName, c.otherColor, null, 48),
        h("div.who", null, h("b", { text: c.otherName }), h("span", { text: `${c.lastFrom === uid() ? "You: " : ""}${c.lastText}` })), h("small", { style: { color: "var(--muted)" }, text: c.lastAt ? ago(c.lastAt) : "" })));
    } catch (e) { clear(list).append(h("p.note.warn", { text: e.message })); }
  };
  load();
  const off = S.bus.on("ring", load);
  const t = setInterval(load, 60_000);
  return () => { S.watch(false); off(); clearInterval(t); };
}

export function chat(el, other) {
  if (!signedIn()) return needSignIn(el, "Messages");
  S.watch(true); S.markRead();
  let otherName = "Friend", otherColor = "#B591FF", messages = [], last = 0;
  const head = h("div.chat-head", null, h("button.icon-btn", { type: "button", "aria-label": "Back", onclick: () => go("social/messages") }, icon("back")), avatarEl("?", otherColor, null, 40), h("b", { text: "…" }));
  const msgs = h("div.msgs", { role: "log", "aria-live": "polite" });
  const input = h("input.input", { placeholder: "Message", maxlength: 1000, enterkeyhint: "send" });
  const sendBtn = h("button.play", { type: "button", "aria-label": "Send" }, icon("send"));
  el.append(h("div.chat", null, head, msgs, h("div.composer", null, input, sendBtn)));
  S.friends().then((fr) => {
    const f = fr.find((x) => x.uid === other); if (!f?.card) return;
    otherName = f.card.name || otherName; otherColor = f.card.color || otherColor;
    head.children[1].replaceWith(avatarEl(otherName, otherColor, S.photoOf(other) || f.card.photo, 40));
    head.querySelector("b").textContent = otherName;
  }).catch(() => {});
  S.wantPhotos([other]);
  const draw = () => {
    const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
    clear(msgs);
    if (!messages.length) msgs.append(h("p.note", { style: { textAlign: "center", margin: "auto" }, text: "Say hi! Only the two of you can see this chat." }));
    for (const m of messages) msgs.append(h("div.msg", { class: (m.from === uid() ? "mine" : "") + (m.pending ? " pending" : "") }, m.text, h("small", { text: new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })));
    if (atBottom || messages.at(-1)?.from === uid()) msgs.scrollTop = msgs.scrollHeight;
  };
  const fetchNew = async (fresh = false) => {
    try {
      const got = await S.messages(other, fresh ? 0 : last);
      const merged = new Map((fresh ? [] : messages.filter((m) => !m.pending)).map((m) => [m.id, m]));
      got.forEach((m) => merged.set(m.id, m));
      messages = [...merged.values()].sort((a, b) => a.at - b.at);
      last = messages.at(-1)?.at || last; draw();
    } catch (e) { if (fresh) { clear(msgs).append(h("p.note.warn", { text: e.message })); } }
  };
  fetchNew(true);
  const send = async () => {
    const t = input.value.trim(); if (!t) return;
    input.value = "";
    const local = { id: "local-" + Date.now(), from: uid(), text: t, at: Date.now(), pending: true };
    messages.push(local); draw();
    try { await S.sendMessage(other, otherName, otherColor, t); await fetchNew(); }
    catch (e) { messages = messages.filter((m) => m !== local); draw(); input.value = t; toast(e.message); }
  };
  sendBtn.onclick = send;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
  setTimeout(() => input.focus({ preventScroll: true }), 100);
  const off = S.bus.on("ring", () => { fetchNew(); S.markRead(); });
  const t = setInterval(() => fetchNew(), 10_000);
  return () => { S.watch(false); off(); clearInterval(t); };
}

function communityTab(el) {
  const msgs = h("div.msgs", { style: { maxHeight: "calc(100vh - 360px)", minHeight: "300px" } });
  const input = h("input.input", { placeholder: "Say something to everyone", maxlength: 500 });
  const sendBtn = h("button.play", { type: "button", "aria-label": "Post" }, icon("send"));
  el.append(h("p.note", { text: "Be kind. Everyone with Tunvy can read this chat." }), msgs, h("div.composer", null, input, sendBtn));
  let items = [], last = 0;
  const draw = () => {
    const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
    clear(msgs);
    for (const m of items) {
      const mod = ["leader", "mod"].includes(S.roleOf(uid())) || m.uid === uid();
      msgs.append(h("div.cmsg", null, avatarEl(m.name, m.color, S.photoOf(m.uid) || m.photo, 36),
        h("div.body", null, h("div.name", null, m.name, m.role ? h("em", { text: m.role }) : null, h("time", { text: ago(m.at) })), h("p", { text: m.text })),
        mod ? h("button.icon-btn", { type: "button", "aria-label": "Delete", style: { marginLeft: "auto" }, onclick: () => confirmSheet("Delete this message?", m.text.slice(0, 80), "Delete", async () => { try { await S.deleteCommunity(m.id); items = items.filter((x) => x.id !== m.id); draw(); } catch (e) { toast(e.message); } }) }, icon("trash")) : null));
    }
    if (atBottom) msgs.scrollTop = msgs.scrollHeight;
  };
  const load = async (fresh = false) => {
    try {
      const got = await S.community(fresh ? 0 : last);
      const map = new Map((fresh ? [] : items).map((m) => [m.id, m])); got.forEach((m) => map.set(m.id, m));
      items = [...map.values()].sort((a, b) => a.at - b.at).slice(-150); last = items.at(-1)?.at || last;
      S.wantPhotos(items.map((m) => m.uid)); draw();
      if (fresh) msgs.scrollTop = msgs.scrollHeight;
    } catch (e) { if (fresh) clear(msgs).append(h("p.note.warn", { text: e.message })); }
  };
  load(true);
  const post = async () => { const t = input.value.trim(); if (!t) return; input.value = ""; try { await S.postCommunity(t); await load(); msgs.scrollTop = msgs.scrollHeight; } catch (e) { input.value = t; toast(e.message); } };
  sendBtn.onclick = post; input.addEventListener("keydown", (e) => { if (e.key === "Enter") post(); });
  const t = setInterval(() => !document.hidden && load(), 5000);
  const off = S.bus.on("photos", draw);
  return () => { clearInterval(t); off(); };
}

// ---------- Charts ----------
export function charts(el, period = "week") {
  el.append(h("div.page-head", null, h("div", null, h("h1", { text: "Charts" }), h("p", { text: "Who's listening the most on Tunvy." }))));
  const m = S.minutes();
  el.append(h("div.you-card", null, ["Today", "This week", "All time"].map((l, i) => h("div", null, h("small", { text: l }), h("b", { text: fmtMinutes([m.day, m.week, m.all][i]) })))));
  el.append(h("div.tabs-row", null, [["day", "Today"], ["week", "This week"], ["all", "All time"]].map(([k, l]) => h("button.chip", { type: "button", class: k === period ? "on" : null, onclick: () => go("charts/" + k), text: l }))));
  if (!signedIn()) return needSignIn(el, "Charts");
  const body = h("div", null, h("div.skel", { style: { height: "220px" } })); el.append(body);
  const load = async () => {
    try {
      await S.publishMinutes().catch(() => {});
      const list = await S.board(period);
      S.wantPhotos(list.map((e) => e.uid));
      clear(body);
      const me = uid(), others = list.filter((e) => e.uid !== me).length;
      if (!list.length || !others) body.append(h("p.note", { style: { marginBottom: "16px" }, text: S.hidden() ? "You've chosen to stay off the boards. Nobody else has listened in this period yet." : !list.length ? "Nobody has listened in this period yet. Play something and you'll appear in a minute or two." : "Only you so far. Friends show up here once they've listened while signed in." }));
      const top = list.slice(0, 3);
      if (top.length) {
        const order = [top[1], top[0], top[2]];
        body.append(h("div.podium", null, order.map((e, i) => e ? h("div.pod.p" + [2, 1, 3][i], null, avatarEl(e.name, e.color, S.photoOf(e.uid) || e.photo, [56, 72, 52][i]), h("b", { text: e.name }), h("small", { text: fmtMinutes(e.minutes) }), h("div.stand", { text: String([2, 1, 3][i]) })) : h("div"))));
      }
      body.append(h("div", null, list.map((e, i) => h("div.rank", { class: e.uid === me ? "me" : null, style: { animationDelay: `${Math.min(i, 12) * 0.03}s` } },
        h("span.n", { text: String(i + 1) }), avatarEl(e.name, e.color, S.photoOf(e.uid) || e.photo, 40), h("b", { text: e.uid === me ? `${e.name} (you)` : e.name }), h("span.m", { text: fmtMinutes(e.minutes) })))));
    } catch (e) { clear(body).append(h("p.note.warn", { text: e.message })); }
  };
  load();
  const off = S.bus.on("photos", () => {});
  const t = setInterval(load, 60_000);
  return () => { off(); clearInterval(t); };
}

// ---------- Settings & account ----------
const ACCENTS = ["#B5F23D", "#B9A2FF", "#1ED760", "#4FC3F7", "#FF8A65", "#F06292", "#FFD54F", "#81C784", "#BA68C8", "#FF5252", "#40C4FF", "#FFFFFF"];
export function settingsView(el) {
  el.append(h("div.page-head", null, h("div", null, h("h1", { text: "Settings" }), h("p", { text: `Tunvy for the web ${VERSION}` }))));
  const p = profile();
  el.append(h("div.group-label", { text: "Account" }));
  if (!signedIn() || !p) {
    el.append(h("div.group", null, h("div.set-row", null, h("div.t", null, h("b", { text: "Not signed in" }), h("span", { text: "Sign in to sync your library, friends and Charts with your phone." })), h("button.btn.primary.small", { type: "button", onclick: () => authSheet(), text: "Sign in" }))));
  } else {
    const photoInput = h("input", { type: "file", accept: "image/*", hidden: true });
    photoInput.onchange = async () => {
      const f = photoInput.files?.[0]; if (!f) return;
      try { toast("Updating your picture…"); const big = await shrinkImage(f, 256); await updateProfile({ photo: big }); await S.publishMyPhoto(big); S.publishCard(null).catch(() => {}); toast("Picture updated"); go("settings"); }
      catch (e) { toast(e.message); }
    };
    el.append(h("div.group", null,
      h("div.profile-card", null, avatarEl(p.name, p.color, p.photo, 72), h("div.t", { style: { flex: 1, minWidth: 0 } }, h("b", { text: p.name }), h("div", { style: { color: "var(--sub)" }, text: p.email })),
        h("button.btn.ghost.small", { type: "button", onclick: () => photoInput.click() }, icon("upload"), "Picture"), photoInput),
      row("Name", "How friends and the community see you.", h("button.btn.ghost.small", { type: "button", onclick: () => renameSheet(p.name), text: "Change" })),
      row("Sync now", "Bring this browser and your account in step.", h("button.btn.ghost.small", { type: "button", onclick: async () => { await sync(true); toast("Synced"); }, text: "Sync" })),
      toggleRow("Share what I'm listening to", "Friends see your song in Social.", settings().shareActivity, (v) => setSetting("shareActivity", v)),
      toggleRow("Show me on Charts", "Turn off to keep your minutes private.", !S.hidden(), (v) => S.setHidden(!v)),
      row("Sign out", "Your library stays in this browser.", h("button.btn.ghost.small", { type: "button", onclick: () => confirmSheet("Sign out?", "You can sign back in any time.", "Sign out", () => { signOut(); toast("Signed out"); go("home"); }), text: "Sign out" }))));
  }
  el.append(h("div.group-label", { text: "Suggestions & notifications" }));
  const langBox = h("div.chips");
  const drawLangs = () => {
    clear(langBox);
    for (const l of LANGS) {
      const on = (settings().languages || []).includes(l.key);
      langBox.append(h("button.chip", { type: "button", class: on ? "on" : null, "aria-pressed": String(on), text: l.label, onclick: () => {
        const cur = settings().languages || [];
        const next = on ? cur.filter((k) => k !== l.key) : [...cur, l.key];
        if (next.length) setSetting("languages", next);
        drawLangs();
      } }));
    }
  };
  drawLangs();
  const canNotify = "Notification" in window;
  el.append(h("div.group", null,
    h("div.set-row", { style: { flexDirection: "column", alignItems: "stretch" } }, h("div.t", null, h("b", { text: "Song languages" }), h("span", { text: "Home shows what's on top right now in each language you pick." })), langBox),
    canNotify ? toggleRow("Message notifications", "A notification when a friend messages you while Tunvy is open in a tab, even in the background.", settings().messageAlerts && Notification.permission === "granted", async (v) => {
      if (!v) return setSetting("messageAlerts", false);
      const p = await Notification.requestPermission().catch(() => "denied");
      setSetting("messageAlerts", p === "granted");
      if (p !== "granted") { toast("Your browser blocked notifications. Allow them for this site in the browser's settings."); go("settings"); }
      else toast("You'll be notified of new messages");
    }) : row("Message notifications", "This browser can't show notifications.", null)));

  el.append(h("div.group-label", { text: "Look" }));
  const sw = h("div.swatches", null, ACCENTS.map((c) => h("button.swatch", { type: "button", "aria-label": "Colour " + c, class: settings().accent.toUpperCase() === c ? "on" : null, style: { background: c }, onclick: () => { setSetting("accent", c); [...sw.children].forEach((x) => x.classList.toggle("on", x.style.background === toRgb(c))); } })));
  el.append(h("div.group", null, h("div.set-row", { style: { flexDirection: "column", alignItems: "stretch" } }, h("div.t", null, h("b", { text: "Accent colour" }), h("span", { text: "Buttons, highlights and the progress bar." })), sw),
    toggleRow("Less motion", "Calmer screens with fewer animations.", settings().calm, (v) => setSetting("calm", v))));
  el.append(h("div.group-label", { text: "Playback" }));
  el.append(h("div.group", null,
    toggleRow("Autoplay", "When your queue ends, keep playing similar music.", settings().autoplay, (v) => setSetting("autoplay", v)),
    row("Data use", "The YouTube player stays at its smallest allowed size, so it streams its lightest video: about 1 MB a minute.", null),
    row("Lyrics translation", "Language for translated lyrics.", (() => { const s = h("select.input", { style: { width: "auto", height: "40px" }, onchange: (e) => setSetting("translateTo", e.target.value) }, [["en", "English"], ["si", "Sinhala"], ["ta", "Tamil"], ["hi", "Hindi"], ["ko", "Korean"], ["ja", "Japanese"], ["es", "Spanish"]].map(([v, l]) => h("option", { value: v, text: l, selected: settings().translateTo === v }))); return s; })())));
  el.append(h("div.group-label", { text: "More" }));
  el.append(h("div.group", null,
    row("Tunvy Wrapped", "Your year in music.", h("button.btn.primary.small", { type: "button", onclick: () => wrapped(), text: "Open" })),
    row("Get the apps", "Tunvy for Android, iPhone and Windows: with equalizer, offline songs and more.", h("a.btn.ghost.small", { href: "../#download", text: "Download" })),
    row("About the web player", "Songs play through YouTube's official player, as YouTube requires for websites. Ads may appear, and phones may pause it when the screen locks.", null),
    row("Privacy", "Your account and library live in Tunvy's Firebase. This site keeps a copy in your browser so it opens instantly.", null)));
}
const toRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
function row(title, sub, control) { return h("div.set-row", null, h("div.t", null, h("b", { text: title }), sub ? h("span", { text: sub }) : null), control); }
function toggleRow(title, sub, value, onChange) {
  const sw = h("button.switch", { type: "button", role: "switch", "aria-checked": String(!!value), "aria-label": title, class: value ? "on" : null });
  sw.onclick = () => { const v = !sw.classList.contains("on"); sw.classList.toggle("on", v); sw.setAttribute("aria-checked", String(v)); onChange(v); };
  const r = row(title, sub, sw); r.style.cursor = "pointer"; r.onclick = (e) => { if (e.target !== sw) sw.click(); };
  return r;
}
function renameSheet(current) {
  openSheet((box, close) => {
    const input = h("input.input", { value: current, maxlength: 40 });
    const save = async () => { const v = input.value.trim(); if (!v) return; try { await updateProfile({ name: v }); S.publishCard(null).catch(() => {}); close(); toast("Name changed"); go("settings"); } catch (e) { toast(e.message); } };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    box.append(h("h2", { text: "Your name" }), h("p", { text: "Shown to friends, in messages, chat and Charts." }), input, h("div.chips", { style: { justifyContent: "flex-end", marginTop: "14px" } }, h("button.btn.ghost", { type: "button", onclick: close, text: "Cancel" }), h("button.btn.primary", { type: "button", onclick: save, text: "Save" })));
  });
}

// ---------- Wrapped ----------
export function wrapped() {
  const year = new Date().getFullYear();
  const plays = library().history.filter((x) => new Date(x.at).getFullYear() === year);
  const songs = new Map(), artists = new Map();
  let seconds = 0;
  for (const { song } of plays) {
    const s = songs.get(song.url) || { song, n: 0 }; s.n++; songs.set(song.url, s);
    const a = firstArtist(song.artist); if (a && a !== "YouTube") { const x = artists.get(a) || { name: a, n: 0, song }; x.n++; artists.set(a, x); }
    seconds += Math.min(song.duration || 200, 600) * 0.8;
  }
  const topSongs = [...songs.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  const topArtists = [...artists.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  const minutes = Math.round(Math.max(seconds / 60, S.minutes().all > 0 ? 0 : 0));
  const pages = plays.length < 5 ? [() => [h("small", { text: `Tunvy Wrapped ${year}` }), h("h1", { text: "Not enough music yet" }), h("p", { text: "Play a few more songs this year and your Wrapped will fill up." })]] : [
    () => [h("small", { text: `Tunvy Wrapped ${year}` }), h("h1", { text: "Your year in music" }), h("p", { text: profile()?.name ? `${profile().name}, here's what you played.` : "Here's what you played." })],
    () => [h("small", { text: "You listened for about" }), h("h1", { text: `${minutes.toLocaleString()} minutes` }), h("p", { text: `That's ${plays.length.toLocaleString()} plays across ${songs.size.toLocaleString()} songs.` })],
    () => [h("small", { text: "Your top artist" }), coverEl(topArtists[0]?.song || "", "round"), h("h1", { text: topArtists[0]?.name || "—" }), h("p", { text: `${topArtists[0]?.n || 0} plays` })],
    () => [h("small", { text: "Your top artists" }), h("div.w-list", null, topArtists.map((a, i) => h("div", null, h("span.n", { text: String(i + 1) }), coverEl(a.song), h("div", null, h("b", { text: a.name }), h("span", { text: `${a.n} plays` })))))],
    () => [h("small", { text: "Your top songs" }), h("div.w-list", null, topSongs.map((s, i) => h("div", null, h("span.n", { text: String(i + 1) }), coverEl(s.song), h("div", null, h("b", { text: s.song.title }), h("span", { text: `${s.song.artist} · ${s.n} plays` })))))],
    () => [h("small", { text: "That's a wrap" }), h("h1", { text: "See you in " + (year + 1) }), h("button.btn.primary", { type: "button", onclick: () => { player.playList(topSongs.map((s) => s.song), 0); closeW(); }, text: "Play your top songs" })],
  ];
  let i = 0, timer = 0;
  const bars = h("div.w-bars", null, pages.map(() => h("i", null, h("b"))));
  const page = h("div.w-page");
  const prevB = h("button.btn.ghost.small", { type: "button", text: "Back" }), nextB = h("button.btn.primary.small", { type: "button", text: "Next" });
  const root = h("div.wrapped", { role: "dialog", "aria-label": "Tunvy Wrapped" }, h("div", { style: { display: "flex", alignItems: "center" } }, bars, h("button.icon-btn", { type: "button", "aria-label": "Close", style: { margin: "8px" }, onclick: () => closeW() }, icon("close"))), page, h("div.w-nav", null, prevB, nextB));
  const show = (n) => {
    i = Math.max(0, Math.min(pages.length - 1, n));
    [...bars.children].forEach((b, k) => { b.className = k < i ? "done" : k === i ? "on" : ""; });
    page.replaceChildren(...pages[i]()); page.style.animation = "none"; void page.offsetWidth; page.style.animation = "";
    nextB.textContent = i === pages.length - 1 ? "Close" : "Next";
    clearTimeout(timer); if (i < pages.length - 1) timer = setTimeout(() => show(i + 1), 6000);
  };
  const closeW = () => { clearTimeout(timer); root.remove(); document.removeEventListener("keydown", key); };
  const key = (e) => { if (e.key === "Escape") closeW(); if (e.key === "ArrowRight") show(i + 1); if (e.key === "ArrowLeft") show(i - 1); };
  prevB.onclick = () => show(i - 1); nextB.onclick = () => (i === pages.length - 1 ? closeW() : show(i + 1));
  document.addEventListener("keydown", key);
  document.body.append(root); show(0);
}

// ---------- Jams ----------
let jam = null; // {code, host: bool, timer}
export const jamState = () => jam;
export function jamSheet() {
  if (!signedIn()) return authSheet();
  openSheet((box, close) => {
    if (jam) {
      box.append(h("h2", { text: jam.host ? "You're hosting a Jam" : "You're in a Jam" }), h("p", { text: jam.host ? "Friends join with this code and hear what you play, in step." : `Following ${jam.hostName || "the host"}.` }),
        h("div.code-card", null, h("div", null, h("small", { text: "Jam code" }), h("b", { text: jam.code }))),
        h("button.btn.primary", { type: "button", onclick: () => { stopJam(); close(); }, text: jam.host ? "End the Jam" : "Leave the Jam" }));
      return;
    }
    const input = h("input.input", { placeholder: "Jam code", autocapitalize: "characters", maxlength: 8 });
    const err = h("div.err");
    box.append(h("h2", { text: "Jam" }), h("p", { text: "Listen together: everyone in a Jam hears the same song at the same time, on phones, computers and the web." }),
      h("button.btn.primary", { type: "button", style: { width: "100%", marginBottom: "16px" }, onclick: async () => { try { await startHosting(); close(); jamSheet(); } catch (e) { err.textContent = e.message; } } }, icon("jam"), "Start a Jam"),
      h("div.or", { text: "or join one" }), input, err,
      h("button.btn.ghost", { type: "button", style: { width: "100%" }, onclick: async () => { try { await join(input.value); close(); toast(`Joined ${jam.hostName || "the"} Jam`); } catch (e) { err.textContent = e.message; } }, text: "Join" }));
  });
}
async function startHosting() {
  const st = player.state();
  const code = await S.startJam(st.song, player.time(), st.playing);
  jam = { code, host: true };
  jam.timer = setInterval(() => { const s = player.state(); S.updateJam(code, s.song, player.time(), s.playing).catch(() => {}); }, 3000);
  toast(`Jam started: ${code}`);
}
async function join(code) {
  const j = await S.readJam(code);
  if (!j) throw new Error("No Jam with that code. Check it with the host.");
  jam = { code: j.code, host: false, hostName: j.hostName, lastUrl: null };
  const follow = async () => {
    const x = await S.readJam(jam.code).catch(() => null);
    if (!x) { toast("The Jam has ended."); stopJam(); return; }
    const drift = (x.playing ? (Date.now() - x.at) / 1000 : 0) + x.position;
    if (x.song && x.song.url !== jam.lastUrl) { jam.lastUrl = x.song.url; player.playList([x.song], 0, drift); return; }
    if (Math.abs(player.time() - drift) > 3) player.seek(drift);
    const st = player.state();
    if (x.playing && !st.playing) player.play(); else if (!x.playing && st.playing) player.pause();
  };
  await follow();
  jam.timer = setInterval(follow, 3000);
}
export function stopJam() {
  if (!jam) return;
  clearInterval(jam.timer);
  if (jam.host) S.endJam(jam.code);
  jam = null;
  document.dispatchEvent(new CustomEvent("tunvy:jam"));
}
cloudEvents.on("auth", (on) => { if (!on) stopJam(); });
export { menu, cover, store };
