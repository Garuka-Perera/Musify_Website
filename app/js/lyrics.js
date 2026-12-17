// Synced lyrics from LRCLIB (free and open), plus translate and romanise through Google Translate's
// public endpoint, the same sources the apps use.
const cache = new Map();

function parseLrc(text) {
  const lines = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]/g)];
    if (!tags.length) continue;
    const words = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const t of tags) lines.push({ t: Number(t[1]) * 60 + Number(t[2]), text: words });
  }
  return lines.sort((a, b) => a.t - b.t);
}
const clean = (s) => String(s || "").replace(/\s*[\(\[].*?[\)\]]/g, "").replace(/\s+(ft|feat)\.?\s.*$/i, "").trim();

/** {synced: [{t,text}], plain: string} or null. */
export async function lyricsFor(song) {
  const key = song.url;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const title = clean(song.title), artist = clean(song.artist).split(/,|&| x /i)[0].trim();
    const tries = [];
    if (artist && song.duration) tries.push(`https://lrclib.net/api/get?${new URLSearchParams({ track_name: title, artist_name: artist, duration: Math.round(song.duration) })}`);
    if (artist) tries.push(`https://lrclib.net/api/get?${new URLSearchParams({ track_name: title, artist_name: artist })}`);
    for (const url of tries) {
      try { const r = await fetch(url); if (r.ok) { const d = await r.json(); if (d.syncedLyrics || d.plainLyrics) return shape(d); } } catch {}
    }
    try {
      const r = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${title} ${artist}`.trim() })}`);
      if (r.ok) {
        const list = await r.json();
        const best = (list || []).sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics || Math.abs((a.duration || 0) - (song.duration || 0)) - Math.abs((b.duration || 0) - (song.duration || 0)))[0];
        if (best) return shape(best);
      }
    } catch {}
    return null;
  })();
  cache.set(key, p);
  const v = await p; if (!v) cache.delete(key);
  return v;
}
function shape(d) {
  const synced = d.syncedLyrics ? parseLrc(d.syncedLyrics) : [];
  return synced.length || d.plainLyrics ? { synced, plain: d.plainLyrics || synced.map((l) => l.text).join("\n") } : null;
}

/** Translates or romanises lines (in batches) to [lang]; mode "t" = translate, "rm" = romanise. */
export async function translateLines(lines, lang = "en", mode = "t") {
  const out = [];
  for (let i = 0; i < lines.length; i += 40) {
    const chunk = lines.slice(i, i + 40);
    const q = chunk.map((l) => l || "·").join("\n");
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(lang)}&dt=${mode}&q=${encodeURIComponent(q)}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error("Translation isn't available right now.");
    const d = await r.json();
    let text = "";
    if (mode === "rm") text = (d[0] || []).map((x) => x?.[3] || "").join("");
    else text = (d[0] || []).map((x) => x?.[0] || "").join("");
    const got = text.split("\n");
    chunk.forEach((l, j) => out.push(l ? (got[j] || "").trim() : ""));
  }
  return out;
}
