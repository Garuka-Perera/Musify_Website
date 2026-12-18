// Things you can do with songs: like, playlists, follow, queue, share. Changes save in this browser
// straight away and sync to your account a few seconds later.
import { h, videoId, store } from "./util.js";
import { library, updateLibrary } from "./cloud.js";
import * as player from "./player.js";
import { icon, coverEl, openSheet, menu, toast, confirmSheet } from "./ui.js";

export const go = (route) => { location.hash = "#/" + route; };
export const settings = () => ({ accent: "#B5F23D", autoplay: true, shareActivity: true, calm: false, translateTo: "en", languages: ["sinhala", "english"], messageAlerts: false, ...store.get("settings", {}) });
export function setSetting(k, v) { store.set("settings", { ...settings(), [k]: v }); document.dispatchEvent(new CustomEvent("tunvy:settings")); }

export const isLiked = (song) => library().likes.some((s) => s.url === song?.url);
export function toggleLike(song, btn) {
  if (!song) return;
  const liked = isLiked(song);
  updateLibrary((d) => { d.likes = liked ? d.likes.filter((s) => s.url !== song.url) : [clean(song), ...d.likes]; return d; });
  if (btn) { btn.classList.toggle("on", !liked); btn.replaceChildren(icon(liked ? "heartO" : "heart")); if (!liked) { btn.classList.remove("burst"); void btn.offsetWidth; btn.classList.add("burst"); } }
  toast(liked ? "Removed from Liked songs" : "Added to Liked songs");
  document.dispatchEvent(new CustomEvent("tunvy:likes"));
}
const clean = (s) => ({ url: s.url, title: s.title, artist: s.artist || "", artwork: s.artwork || null, duration: s.duration ?? null });

export function addHistory(song) {
  updateLibrary((d) => { d.history = [{ song: clean(song), at: Date.now() }, ...d.history].slice(0, 1000); return d; });
}

export function createPlaylist(name, songs = []) {
  const id = "pl" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const colors = ["#B5F23D", "#4FC3F7", "#FF8A65", "#B591FF", "#F06292", "#FFD54F"];
  updateLibrary((d) => { d.playlists = [{ id, name: name.trim().slice(0, 80) || "My playlist", songs: songs.map(clean), color: colors[d.playlists.length % colors.length], cover: null, excluded: false }, ...d.playlists]; return d; });
  return id;
}
export function addToPlaylist(id, song) {
  let added = false, name = "";
  updateLibrary((d) => {
    const p = d.playlists.find((x) => x.id === id); if (!p) return d;
    name = p.name;
    if (!p.songs.some((s) => s.url === song.url)) { p.songs.push(clean(song)); added = true; }
    return d;
  });
  toast(added ? `Added to ${name}` : `Already in ${name}`);
}
export function removeFromPlaylist(id, song) {
  updateLibrary((d) => { const p = d.playlists.find((x) => x.id === id); if (p) p.songs = p.songs.filter((s) => s.url !== song.url); return d; });
  toast("Removed from the playlist");
}
export function deletePlaylist(id) { updateLibrary((d) => { d.playlists = d.playlists.filter((p) => p.id !== id); return d; }); }
export function renamePlaylist(id, name) { updateLibrary((d) => { const p = d.playlists.find((x) => x.id === id); if (p) p.name = name.trim().slice(0, 80) || p.name; return d; }); }

export const isFollowing = (name) => (library().followed || []).some((a) => a.name.toLowerCase() === String(name).toLowerCase());
export function toggleFollow(name, artwork) {
  const on = isFollowing(name);
  updateLibrary((d) => {
    d.followed = on ? d.followed.filter((a) => a.name.toLowerCase() !== name.toLowerCase()) : [{ name, artwork: artwork?.startsWith("https://") ? artwork : null, at: Date.now() }, ...(d.followed || [])];
    return d;
  });
  toast(on ? `Unfollowed ${name}` : `Following ${name}`);
  return !on;
}
export const firstArtist = (a) => String(a || "").split(/,|&| x | feat\.? | ft\.? /i)[0].trim();

export async function share(song) {
  const id = videoId(song.url);
  const url = `https://music.youtube.com/watch?v=${id}`;
  const text = `${song.title} · ${song.artist} on Tunvy`;
  try { if (navigator.share) { await navigator.share({ title: song.title, text, url }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Link copied"); } catch { toast(url, 5000); }
}

export function addToPlaylistSheet(song) {
  openSheet((box, close) => {
    box.append(h("h2", { text: "Add to playlist" }), h("p", { text: `${song.title} · ${song.artist}` }));
    const input = h("input.input", { placeholder: "New playlist name", maxlength: 80 });
    box.append(h("div", { style: { display: "flex", gap: "8px", marginBottom: "14px" } }, input,
      h("button.btn.primary", { type: "button", onclick: () => { if (!input.value.trim()) { input.focus(); return; } const id = createPlaylist(input.value, [song]); close(); toast(`Made “${input.value.trim()}”`); go("playlist/" + id); } }, icon("plus"), "Create")));
    const lists = library().playlists;
    if (!lists.length) box.append(h("p.note", { text: "You don't have playlists yet. Name one above." }));
    box.append(menu(lists.map((p) => ["addList", `${p.name} · ${p.songs.length}`, () => { addToPlaylist(p.id, song); close(); }])));
  });
}

/** The ··· menu for a song. [ctx] can carry {playlistId} to offer removing it. */
export function songMenu(song, ctx = {}) {
  openSheet((box, close) => {
    box.append(h("div.head", null, coverEl(song), h("div", null, h("b", { text: song.title }), h("span", { text: song.artist }))));
    const act = (fn) => () => { close(); fn(); };
    box.append(menu([
      ["play", "Play now", act(() => player.playSong(song))],
      ["next2", "Play next", act(() => player.addNext(song))],
      ["queue", "Add to queue", act(() => player.addToQueue(song))],
      [isLiked(song) ? "heart" : "heartO", isLiked(song) ? "Remove from Liked songs" : "Add to Liked songs", act(() => toggleLike(song))],
      ["addList", "Add to playlist", act(() => addToPlaylistSheet(song))],
      ctx.playlistId && ["trash", "Remove from this playlist", act(() => removeFromPlaylist(ctx.playlistId, song))],
      song.artist && ["person", `Go to ${firstArtist(song.artist)}`, act(() => go("artist/" + encodeURIComponent(firstArtist(song.artist))))],
      ["share", "Share", act(() => share(song))],
    ]));
  });
}

export function deletePlaylistSheet(p, after) {
  confirmSheet("Delete this playlist?", `“${p.name}” will be removed from your library on every device.`, "Delete", () => { deletePlaylist(p.id); toast("Playlist deleted"); after?.(); });
}
