// YouTube's official Data API (v3): search, trending music and playlist import. Every answer is
// cached in the browser, so repeat searches cost nothing from the daily allowance.
import { YOUTUBE_API_KEY, REGION } from "./config.js";
import { songUrl, thumb, store } from "./util.js";

const API = "https://www.googleapis.com/youtube/v3";
export const searchAvailable = () => !!YOUTUBE_API_KEY;

/** YouTube sends titles with HTML entities (&amp; &#39;); turn them into plain text without ever parsing HTML. */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
const decode = (s) => String(s || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
  if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});

/** "Artist - Title (Official Video)" → {title, artist}. Channel "Artist - Topic" / "ArtistVEVO" → artist. */
export function tidy(rawTitle, channel) {
  let title = decode(rawTitle);
  let artist = decode(channel || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").replace(/\s*Official\s*$/i, "").trim();
  title = title
    .replace(/\s*[\(\[][^\)\]]*(official|video|audio|lyric|lyrics|visuali[sz]er|music video|mv|hd|4k|remaster(ed)?)[^\)\]]*[\)\]]/gi, "")
    .replace(/\s*\|\s*.*$/, "").replace(/\s{2,}/g, " ").trim();
  const m = title.match(/^(.{1,60}?)\s+[-–—]\s+(.+)$/);
  // Uploads by "Artist - Topic" channels are already clean; elsewhere "Artist - Song" is the norm.
  if (m && !/-\s*Topic$/i.test(channel || "")) {
    artist = m[1].trim(); title = m[2].trim();
  }
  return { title: title || decode(rawTitle), artist: artist || "YouTube" };
}

function isoSeconds(d) {
  const m = String(d || "").match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

async function api(path, params, cacheMinutes) {
  if (!YOUTUBE_API_KEY) { const e = new Error("Search isn't switched on yet."); e.noKey = true; throw e; }
  const q = new URLSearchParams({ ...params, key: YOUTUBE_API_KEY });
  const key = `yt:${path}?${new URLSearchParams(params)}`;
  const hit = store.get(key, null);
  if (hit && Date.now() - hit.at < cacheMinutes * 60_000) return hit.data;
  const r = await fetch(`${API}/${path}?${q}`);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reason = data?.error?.errors?.[0]?.reason || "";
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") throw new Error("Today's search allowance is used up. Search works again after midnight (US Pacific time); your library still plays.");
    if (r.status === 403 || r.status === 400) throw new Error("YouTube refused the search key. Check it's allowed for this website.");
    throw new Error(`Search failed (${r.status}).`);
  }
  store.set(key, { at: Date.now(), data });
  trimCache();
  return data;
}
function trimCache() {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("tunvy.yt:"));
    if (keys.length < 300) return;
    keys.map((k) => [k, JSON.parse(localStorage.getItem(k))?.at || 0]).sort((a, b) => a[1] - b[1]).slice(0, keys.length - 250).forEach(([k]) => localStorage.removeItem(k));
  } catch {}
}

async function withDurations(items) {
  const ids = items.map((s) => s.id).filter(Boolean);
  if (!ids.length) return [];
  const d = await api("videos", { part: "contentDetails,snippet", id: ids.join(","), maxResults: 50 }, 7 * 24 * 60);
  const info = new Map((d.items || []).map((v) => [v.id, v]));
  return items.filter((s) => info.has(s.id)).map((s) => {
    const v = info.get(s.id);
    const best = v.snippet?.thumbnails?.maxres || v.snippet?.thumbnails?.high || v.snippet?.thumbnails?.medium;
    return { url: songUrl(s.id), title: s.title, artist: s.artist, artwork: best?.url || thumb(s.id), duration: isoSeconds(v.contentDetails?.duration) };
  }).filter((s) => !s.duration || (s.duration >= 45 && s.duration <= 20 * 60));
}

/** Songs for a search (music category, embeddable only). */
export async function search(query) {
  const d = await api("search", { part: "snippet", q: query, type: "video", videoCategoryId: "10", videoEmbeddable: "true", maxResults: 25, regionCode: REGION, safeSearch: "none" }, 24 * 60);
  const items = (d.items || []).map((it) => ({ id: it.id?.videoId, ...tidy(it.snippet?.title, it.snippet?.channelTitle) }));
  return withDurations(items);
}

/** Today's popular music in Sri Lanka (cheap: one unit). */
export async function trending(region = REGION) {
  const d = await api("videos", { part: "snippet,contentDetails", chart: "mostPopular", videoCategoryId: "10", regionCode: region, maxResults: 30 }, 6 * 60);
  return (d.items || []).map((v) => {
    const t = tidy(v.snippet?.title, v.snippet?.channelTitle);
    const best = v.snippet?.thumbnails?.maxres || v.snippet?.thumbnails?.high;
    return { url: songUrl(v.id), title: t.title, artist: t.artist, artwork: best?.url || thumb(v.id), duration: isoSeconds(v.contentDetails?.duration) };
  });
}

/** Top songs by language (1.8.7). Only one-unit calls: no searches, which cost 100 units each. */
export const LANGS = [
  { key: "sinhala", label: "Sinhala", title: "Top Sinhala songs" },
  { key: "english", label: "English", title: "Top English songs" },
  { key: "hindi", label: "Hindi", title: "Top Hindi songs" },
];
/** YouTube's official weekly chart: Top 100 Songs, United States. */
export const ENGLISH_CHART = "PL4fGSI1pDJn6O1LS0XSdF3RyO0Rq_LDeI";
export async function top(key) {
  if (key === "sinhala") return trending("LK");
  if (key === "hindi") return trending("IN");
  if (key === "english") {
    const d = await api("playlistItems", { part: "snippet", playlistId: ENGLISH_CHART, maxResults: 40 }, 6 * 60);
    return (d.items || []).map((it) => {
      const vid = it.snippet?.resourceId?.videoId;
      if (!vid || /deleted video|private video/i.test(it.snippet?.title || "")) return null;
      const t = tidy(it.snippet.title, it.snippet.videoOwnerChannelTitle);
      const best = it.snippet?.thumbnails?.maxres || it.snippet?.thumbnails?.high;
      return { url: songUrl(vid), title: t.title, artist: t.artist, artwork: best?.url || thumb(vid), duration: null };
    }).filter(Boolean);
  }
  return [];
}

/** Songs in a YouTube or YouTube Music playlist link (one unit per 50 songs). */
export async function playlist(link) {
  const id = String(link).match(/[?&]list=([A-Za-z0-9_-]+)/)?.[1] || (/^[A-Za-z0-9_-]{12,}$/.test(link) ? link : null);
  if (!id) throw new Error("That doesn't look like a YouTube playlist link.");
  const meta = await api("playlists", { part: "snippet", id }, 60);
  const name = decode(meta.items?.[0]?.snippet?.title || "Imported playlist");
  let page = "", songs = [];
  for (let i = 0; i < 6; i++) {
    const d = await api("playlistItems", { part: "snippet", playlistId: id, maxResults: 50, ...(page ? { pageToken: page } : {}) }, 60);
    for (const it of d.items || []) {
      const vid = it.snippet?.resourceId?.videoId;
      if (!vid || /deleted video|private video/i.test(it.snippet?.title || "")) continue;
      const t = tidy(it.snippet.title, it.snippet.videoOwnerChannelTitle);
      const best = it.snippet?.thumbnails?.maxres || it.snippet?.thumbnails?.high;
      songs.push({ url: songUrl(vid), title: t.title, artist: t.artist, artwork: best?.url || thumb(vid), duration: null });
    }
    page = d.nextPageToken; if (!page) break;
  }
  if (!songs.length) throw new Error("That playlist is empty or private.");
  return { name, songs };
}
