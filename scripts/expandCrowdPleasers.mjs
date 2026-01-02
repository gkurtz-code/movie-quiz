// scripts/expandCrowdPleasers.mjs
// Adds 250 crowd-pleasers (comedy/romance/family), avoids heavy action
// Usage:
// export TMDB_API_KEY="YOUR_V3_KEY"
// node scripts/expandCrowdPleasers.mjs

import fs from "fs";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('❌ Missing TMDB_API_KEY. Run:\nexport TMDB_API_KEY="YOUR_V3_API_KEY"');
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const OUT_PATH = "src/data/movies.json";

const ADD_COUNT = 250;
const CUTOFF_YEAR = 2024;

// Crowd-pleaser filters
const MIN_VOTES = 2500; // lots of mainstream ratings
const MIN_AVG = 6.2;    // keep it watchable, not “critics only”

// TMDB genre ids
const GENRES = {
  comedy: 35,
  romance: 10749,
  family: 10751,
  // excluded
  action: 28,
  horror: 27,
  thriller: 53, // optional exclude; we’ll keep it excluded to stay light
};

const EXCLUDE_GENRES = [GENRES.action, GENRES.horror, GENRES.thriller].join(",");

// Weighted sources: comedy+romance is the main goal
const SOURCES = [
  { name: "comedy", withGenres: [GENRES.comedy], weight: 3 },
  { name: "romcom", withGenres: [GENRES.comedy, GENRES.romance], weight: 4 },
  { name: "romance", withGenres: [GENRES.romance], weight: 2 },
  { name: "family", withGenres: [GENRES.family], weight: 2 },
];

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

function loadExisting() {
  if (!fs.existsSync(OUT_PATH)) return [];
  return JSON.parse(fs.readFileSync(OUT_PATH, "utf-8"));
}

function makeKey(m) {
  return `${String(m.title || "").toLowerCase().trim()}-${m.year ?? "na"}`;
}

function discoverUrl({ page, withGenres }) {
  const p = new URLSearchParams();
  p.set("page", String(page));
  p.set("sort_by", "popularity.desc");
  p.set("include_adult", "false");
  p.set("primary_release_date.lte", `${CUTOFF_YEAR}-12-31`);
  p.set("vote_count.gte", String(MIN_VOTES));
  p.set("vote_average.gte", String(MIN_AVG));
  p.set("without_genres", EXCLUDE_GENRES);
  p.set("with_genres", withGenres.join(","));
  return `/discover/movie?${p.toString()}`;
}

function weightedSources() {
  const out = [];
  for (const s of SOURCES) for (let i = 0; i < s.weight; i++) out.push(s);
  return out;
}

async function main() {
  const dataset = loadExisting();
  const keys = new Set(dataset.map(makeKey));

  console.log(`📦 Existing movies: ${dataset.length}`);
  console.log(`➕ Adding ${ADD_COUNT} crowd-pleasers (<= ${CUTOFF_YEAR})`);
  console.log(`Filters: popularity.desc, votes>=${MIN_VOTES}, avg>=${MIN_AVG}, without action/horror/thriller`);

  const ids = [];
  const seen = new Set();
  const sources = weightedSources();

  let page = 1;
  while (ids.length < ADD_COUNT && page <= 120) {
    for (const src of sources) {
      const data = await tmdb(discoverUrl({ page, withGenres: src.withGenres }));
      for (const m of data.results ?? []) {
        if (!m?.id) continue;
        if (seen.has(m.id)) continue;
        seen.add(m.id);

        const y = yearOf(m.release_date);
        if (y && y > CUTOFF_YEAR) continue;

        const approxKey = `${String(m.title || "").toLowerCase().trim()}-${y ?? "na"}`;
        if (keys.has(approxKey)) continue;

        ids.push(m.id);
        if (ids.length >= ADD_COUNT) break;
      }
      await sleep(150);
      if (ids.length >= ADD_COUNT) break;
    }
    page++;
  }

  console.log(`Collected ${ids.length} candidate IDs. Fetching full details...`);

  let added = 0;
  for (const id of ids) {
    const d = await tmdb(`/movie/${id}?append_to_response=keywords`);
    const y = yearOf(d.release_date);
    if (y && y > CUTOFF_YEAR) continue;

    const g = normalizeGenres(d.genres);
    const kw = (d.keywords?.keywords ?? []).map((k) => k.name);

    // extra safety: avoid action sneaking in via genre mapping quirks
    if (g.includes("action") || g.includes("horror") || g.includes("thriller")) continue;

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
    if (keys.has(key)) continue;

    keys.add(key);
    dataset.push(movie);
    added++;

    if (added % 25 === 0) console.log(`Added ${added}/${ADD_COUNT}`);
    await sleep(150);

    if (added >= ADD_COUNT) break;
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify(dataset, null, 2));
  console.log(`✅ Added ${added} crowd-pleasers`);
  console.log(`🎬 Total now: ${dataset.length}`);
}

main().catch((e) => {
  console.error("❌ Failed:", e.message);
  process.exit(1);
});
