// scripts/addFavorites.mjs
// Adds personal favorite movies (TMDB IDs) into src/data/movies.json
// Usage:
// export TMDB_API_KEY="YOUR_V3_KEY"
// node scripts/addFavorites.mjs

import fs from "fs";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('❌ Missing TMDB_API_KEY. Run:\nexport TMDB_API_KEY="YOUR_V3_API_KEY"');
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const OUT_PATH = "src/data/movies.json";
const FAV_PATH = "scripts/favorites.json";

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
  f.add("favorite");
  return [...f];
}

function loadJson(path, fallback) {
  if (!fs.existsSync(path)) return fallback;
  return JSON.parse(fs.readFileSync(path, "utf-8"));
}

function keyOf(m) {
  return `${String(m.title).toLowerCase().trim()}-${m.year ?? "na"}`;
}

async function fetchMovie(id) {
  const d = await tmdb(`/movie/${id}?append_to_response=keywords`);
  const y = yearOf(d.release_date);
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
  const dataset = loadJson(OUT_PATH, []);
  const favs = loadJson(FAV_PATH, { tmdb_ids: [] });

  if (!Array.isArray(favs.tmdb_ids) || favs.tmdb_ids.length === 0) {
    console.error(`❌ No tmdb_ids found in ${FAV_PATH}`);
    process.exit(1);
  }

  const keys = new Set(dataset.map(keyOf));
  let added = 0;

  console.log(`Dataset size: ${dataset.length}`);
  console.log(`Favorites to add: ${favs.tmdb_ids.length}`);

  for (const id of favs.tmdb_ids) {
    const movie = await fetchMovie(id);
    const k = keyOf(movie);

    if (keys.has(k)) {
      console.log(`= Already exists: ${movie.title}`);
      continue;
    }

    keys.add(k);
    dataset.push(movie);
    added++;
    console.log(`+ Added favorite: ${movie.title}`);
    await sleep(120);
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify(dataset, null, 2));
  console.log(`✅ Added ${added} favorites`);
  console.log(`🎬 Total movies: ${dataset.length}`);
}

main().catch((e) => {
  console.error("❌ Failed:", e.message);
  process.exit(1);
});
