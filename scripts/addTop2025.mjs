CDATASection// scripts/addTop2025.mjs
// Adds up to 15 top-rated 2025 movies (with enough votes) into src/data/movies.json
// Usage:
// export TMDB_API_KEY="YOUR_V3_KEY"
// node scripts/addTop2025.mjs

import fs from "fs";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('❌ Missing TMDB_API_KEY. Run:\nexport TMDB_API_KEY="YOUR_V3_API_KEY"');
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const OUT_PATH = "src/data/movies.json";

const YEAR = 2025;
const MAX_ADD = 15;

// avoids “random” high ratings with tiny vote counts
const MIN_VOTES = 300;

// ranking metric more stable than pure vote_average
// (vote_average * log10(vote_count))
function qualityScore(avg, count) {
  const a = avg ?? 0;
  const c = count ?? 0;
  if (c <= 0) return 0;
  return a * Math.log10(c);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tmdb(path) {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}api_key=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB error ${res.status} on ${path}`);
  return res.json();
}

function yearOf(release_date) {
  if (!release_date || typeof release_date !== "string" || release_date.length < 4) return undefined;
  const y = Number(release_date.slice(0, 4));
  return Number.isFinite(y) ? y : undefined;
}

function loadExisting() {
  if (!fs.existsSync(OUT_PATH)) return [];
  return JSON.parse(fs.readFileSync(OUT_PATH, "utf-8"));
}

function keyOf(m) {
  return `${String(m.title || "").toLowerCase().trim()}-${m.year ?? "na"}`;
}

/* --- schema mapping (matches your dataset) --- */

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
  if (!out.size && genres.length) out.add((genres[0].name || "unknown").toLowerCase());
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
  if (genres.includes("comedy") && !genres.includes("crime")) return "simple";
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

async function fetchMovie(id) {
  const d = await tmdb(`/movie/${id}?append_to_response=keywords`);
  const y = yearOf(d.release_date);
  if (y !== YEAR) return null;

  const g = normalizeGenres(d.genres);
  const kw = (d.keywords?.keywords ?? []).map((k) => k.name);

  return {
    title: d.title,
    year: y,
    genres: g,
    tone: tone(g),
    intensity: intensity(g),
    complexity: complexity(g, kw),
    runtime: runtimeBucket(d.runtime),
    ending: ending(g),
    familiarity: familiarity(d.popularity, d.vote_count),
    content_flags: flags(g, d.original_language),
  };
}

async function main() {
  const existing = loadExisting();
  const existingKeys = new Set(existing.map(keyOf));

  console.log(`Loaded ${existing.length} movies. Finding top ${MAX_ADD} from ${YEAR}...`);

  // Pull candidates. 8 pages usually enough; adjust if needed.
  const candidates = [];
  for (let page = 1; page <= 8; page++) {
    const data = await tmdb(
      `/discover/movie?primary_release_year=${YEAR}&sort_by=vote_average.desc&vote_count.gte=${MIN_VOTES}&page=${page}`
    );
    for (const m of data.results ?? []) {
      if (!m?.id) continue;
      candidates.push({
        id: m.id,
        score: qualityScore(m.vote_average, m.vote_count),
      });
    }
    await sleep(150);
  }

  candidates.sort((a, b) => b.score - a.score);

  const added = [];
  for (const c of candidates) {
    if (added.length >= MAX_ADD) break;

    const full = await fetchMovie(c.id);
    if (!full?.title) continue;

    const k = keyOf(full);
    if (existingKeys.has(k)) continue;

    existingKeys.add(k);
    added.push(full);

    console.log(`+ Added 2025: ${full.title}`);
    await sleep(150);
  }

  const merged = [...existing, ...added];
  fs.writeFileSync(OUT_PATH, JSON.stringify(merged, null, 2));

  console.log(`✅ Added ${added.length} movies from ${YEAR}.`);
  console.log(`🎬 Total now: ${merged.length}`);
}

main().catch((e) => {
  console.error("❌ Failed:", e.message);
  process.exit(1);
});
