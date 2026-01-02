// scripts/expandMovies.mjs
// Usage:
// export TMDB_API_KEY="YOUR_KEY"
// node scripts/expandMovies.mjs

import fs from "fs";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('❌ Missing TMDB_API_KEY. Run:\nexport TMDB_API_KEY="YOUR_KEY"');
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const OUT_PATH = "src/data/movies.json";

const ADD_COUNT = 500;
const CUTOFF_YEAR = 2024; // 🔒 HARD CUTOFF — NO 2025+

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tmdb(path) {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}api_key=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB error ${res.status} on ${path}`);
  return res.json();
}

/* ---------- helpers ---------- */

function yearOf(release_date) {
  if (!release_date || release_date.length < 4) return undefined;
  const y = Number(release_date.slice(0, 4));
  return Number.isFinite(y) ? y : undefined;
}

function runtimeBucket(min) {
  if (!min) return "medium";
  if (min < 90) return "short";
  if (min <= 120) return "medium";
  return "long";
}

function familiarity(popularity, votes) {
  if ((popularity ?? 0) > 60 || (votes ?? 0) > 4000) return "popular";
  if ((popularity ?? 0) > 20 || (votes ?? 0) > 900) return "mixed";
  return "niche";
}

function normalizeGenres(genres = []) {
  const out = new Set();
  for (const g of genres.map((x) => (x.name || "").toLowerCase())) {
    if (g.includes("comedy")) out.add("comedy");
    else if (g.includes("drama")) out.add("drama");
    else if (g.includes("thriller")) out.add("thriller");
    else if (g.includes("horror")) out.add("horror");
    else if (g.includes("romance")) out.add("romance");
    else if (g.includes("action") || g.includes("adventure")) out.add("action");
    else if (g.includes("animation")) out.add("animation");
    else if (g.includes("family")) out.add("family");
    else if (g.includes("crime") || g.includes("mystery")) out.add("crime");
    else if (g.includes("science fiction") || g.includes("fantasy")) out.add("scifi");
  }
  if (!out.size && genres.length) out.add(genres[0].name.toLowerCase());
  return [...out];
}

function tone(genres) {
  if (genres.includes("comedy") || genres.includes("family") || genres.includes("animation")) return "light";
  if (genres.includes("horror") || genres.includes("thriller")) return "dark";
  return "neutral";
}

function intensity(genres) {
  if (genres.includes("horror") || genres.includes("thriller") || genres.includes("action")) return "high";
  if (genres.includes("comedy") || genres.includes("family") || genres.includes("animation")) return "low";
  return "medium";
}

function complexity(genres, keywords = []) {
  const hints = ["time", "mind", "nonlinear", "conspiracy", "parallel", "memory", "simulation"];
  if (keywords.some((k) => hints.some((h) => k.toLowerCase().includes(h)))) return "complex";
  if (genres.includes("family") || genres.includes("animation")) return "simple";
  return "medium";
}

function ending(genres) {
  if (genres.includes("comedy") || genres.includes("family") || genres.includes("animation") || genres.includes("romance"))
    return "happy";
  if (genres.includes("thriller") || genres.includes("horror") || genres.includes("action")) return "intense";
  return "thoughtful";
}

function flags(genres, lang) {
  const f = new Set();
  if (genres.includes("horror")) f.add("scary");
  if (genres.includes("thriller") || genres.includes("action")) f.add("violence");
  if (genres.includes("drama")) f.add("sad");
  if (lang && lang !== "en") f.add("foreign_language");
  return [...f];
}

/* ---------- load existing ---------- */

function loadExisting() {
  if (!fs.existsSync(OUT_PATH)) return [];
  return JSON.parse(fs.readFileSync(OUT_PATH, "utf-8"));
}

function makeKey(m) {
  return `${String(m.title).toLowerCase().trim()}-${m.year ?? "na"}`;
}

/* ---------- expansion sources ---------- */

function discover({ page, sortBy, voteCountGte, withGenres }) {
  const p = new URLSearchParams();
  p.set("page", page);
  p.set("sort_by", sortBy);
  p.set("include_adult", "false");
  p.set("primary_release_date.lte", `${CUTOFF_YEAR}-12-31`);
  if (voteCountGte) p.set("vote_count.gte", voteCountGte);
  if (withGenres) p.set("with_genres", withGenres);
  return `/discover/movie?${p.toString()}`;
}

const GENRES = {
  comedy: 35,
  romance: 10749,
  animation: 16,
  horror: 27,
  thriller: 53,
};

const SOURCES = [
  { get: (p) => discover({ page: p, sortBy: "vote_count.desc" }), weight: 3 },
  { get: (p) => discover({ page: p, sortBy: "popularity.desc", voteCountGte: 500 }), weight: 2 },
  { get: (p) => discover({ page: p, sortBy: "vote_average.desc", voteCountGte: 800 }), weight: 2 },
  { get: (p) => discover({ page: p, sortBy: "vote_count.desc", withGenres: GENRES.comedy }), weight: 2 },
  { get: (p) => discover({ page: p, sortBy: "vote_count.desc", withGenres: GENRES.romance }), weight: 1 },
  { get: (p) => discover({ page: p, sortBy: "vote_count.desc", withGenres: GENRES.animation }), weight: 1 },
  { get: (p) => discover({ page: p, sortBy: "vote_count.desc", withGenres: GENRES.horror }), weight: 1 },
  { get: (p) => discover({ page: p, sortBy: "vote_count.desc", withGenres: GENRES.thriller }), weight: 1 },
];

function expandWeighted(list) {
  const out = [];
  for (const s of list) for (let i = 0; i < s.weight; i++) out.push(s);
  return out;
}

/* ---------- main ---------- */

async function main() {
  const existing = loadExisting();
  const existingKeys = new Set(existing.map(makeKey));

  console.log(`📦 Existing movies: ${existing.length}`);
  console.log(`➕ Adding ${ADD_COUNT} more (<= ${CUTOFF_YEAR})`);

  const weighted = expandWeighted(SOURCES);
  const newIds = new Set();

  let page = 1;
  while (newIds.size < ADD_COUNT && page <= 60) {
    for (const src of weighted) {
      const data = await tmdb(src.get(page));
      for (const m of data.results ?? []) {
        const y = yearOf(m.release_date);
        if (!m?.id || (y && y > CUTOFF_YEAR)) continue;
        newIds.add(m.id);
        if (newIds.size >= ADD_COUNT) break;
      }
      await sleep(120);
      if (newIds.size >= ADD_COUNT) break;
    }
    page++;
  }

  const added = [];
  for (const id of newIds) {
    const d = await tmdb(`/movie/${id}?append_to_response=keywords`);
    const y = yearOf(d.release_date);
    if (y && y > CUTOFF_YEAR) continue;

    const m = {
      title: d.title,
      year: y,
      genres: normalizeGenres(d.genres),
      tone: tone(normalizeGenres(d.genres)),
      intensity: intensity(normalizeGenres(d.genres)),
      complexity: complexity(normalizeGenres(d.genres), (d.keywords?.keywords ?? []).map((k) => k.name)),
      runtime: runtimeBucket(d.runtime),
      ending: ending(normalizeGenres(d.genres)),
      familiarity: familiarity(d.popularity, d.vote_count),
      content_flags: flags(normalizeGenres(d.genres), d.original_language),
    };

    const key = makeKey(m);
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      added.push(m);
    }

    if (added.length % 25 === 0) console.log(`Fetched ${added.length}/${ADD_COUNT}`);
    await sleep(120);
  }

  const merged = [...existing, ...added];
  fs.writeFileSync(OUT_PATH, JSON.stringify(merged, null, 2));

  console.log(`✅ Added ${added.length} movies`);
  console.log(`🎬 Total movies: ${merged.length}`);
}

main().catch((e) => {
  console.error("❌ Failed:", e.message);
  process.exit(1);
});


