// scripts/expandHighRated.mjs
// Adds ~500 high-rated movies (with enough votes) into src/data/movies.json
// Usage:
// export TMDB_API_KEY="YOUR_V3_KEY"
// node scripts/expandHighRated.mjs

import fs from "fs";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('❌ Missing TMDB_API_KEY. Run:\nexport TMDB_API_KEY="YOUR_V3_API_KEY"');
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const OUT_PATH = "src/data/movies.json";

const ADD_COUNT = 300;
;
const CUTOFF_YEAR = 2024;

// Quality controls
const MIN_VOTES = 4000; // raise to 2500 for stricter, lower to 800 for broader
const MIN_AVG = 6.9;    // optional floor (helps avoid junk)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tmdb(path) {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}api_key=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB error ${res.status} on ${path}`);
  return res.json();
}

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

function loadExisting() {
  if (!fs.existsSync(OUT_PATH)) return [];
  return JSON.parse(fs.readFileSync(OUT_PATH, "utf-8"));
}

function makeKey(m) {
  return `${String(m.title).toLowerCase().trim()}-${m.year ?? "na"}`;
}

function discoverUrl(page) {
  const p = new URLSearchParams();
  p.set("page", String(page));
  p.set("sort_by", "popularity.desc");
  p.set("vote_count.gte", String(MIN_VOTES));
  p.set("include_adult", "false");
  p.set("primary_release_date.lte", `${CUTOFF_YEAR}-12-31`);
  return `/discover/movie?${p.toString()}`;
}

async function main() {
  const existing = loadExisting();
  const existingKeys = new Set(existing.map(makeKey));

  console.log(`📦 Existing movies: ${existing.length}`);
  console.log(`➕ Adding ${ADD_COUNT} high-rated movies (<= ${CUTOFF_YEAR})`);
  console.log(`⭐ vote_count.gte=${MIN_VOTES}  and vote_average>=${MIN_AVG}`);

  const ids = [];
  const seen = new Set();

  let page = 1;
  while (ids.length < ADD_COUNT && page <= 100) {
    const data = await tmdb(discoverUrl(page));
    for (const m of data.results ?? []) {
      if (!m?.id) continue;
      if (seen.has(m.id)) continue;
      seen.add(m.id);

      const y = yearOf(m.release_date);
      if (y && y > CUTOFF_YEAR) continue;
      if ((m.vote_average ?? 0) < MIN_AVG) continue;

      // Approx dedupe early
      const key = `${String(m.title || "").toLowerCase().trim()}-${y ?? "na"}`;
      if (existingKeys.has(key)) continue;

      ids.push(m.id);
      if (ids.length >= ADD_COUNT) break;
    }
    page++;
    await sleep(150);
  }

  console.log(`Collected ${ids.length} candidate IDs. Fetching full details...`);

  let added = 0;

  for (let i = 0; i < ids.length; i++) {
    const d = await tmdb(`/movie/${ids[i]}?append_to_response=keywords`);
    const y = yearOf(d.release_date);
    if (y && y > CUTOFF_YEAR) continue;

    const g = normalizeGenres(d.genres);
    const kw = (d.keywords?.keywords ?? []).map((k) => k.name);

    const movie = {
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

    const key = makeKey(movie);
    if (existingKeys.has(key)) continue;

    existingKeys.add(key);
    existing.push(movie);
    added++;

    if (added % 25 === 0) console.log(`Added ${added}/${ADD_COUNT}`);
    await sleep(150);

    if (added >= ADD_COUNT) break;
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify(existing, null, 2));

  console.log(`✅ Added ${added} movies`);
  console.log(`🎬 Total now: ${existing.length}`);
}

main().catch((e) => {
  console.error("❌ Failed:", e.message);
  process.exit(1);
});
