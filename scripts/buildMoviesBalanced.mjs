// scripts/buildMoviesBalanced.mjs
// Run with:
// export TMDB_API_KEY="YOUR_KEY_HERE"
// node scripts/buildMoviesBalanced.mjs

import fs from "fs";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('❌ Missing TMDB_API_KEY.\nRun:\nexport TMDB_API_KEY="YOUR_KEY"');
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const OUTPUT = "src/data/movies.json";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tmdb(path) {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}api_key=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB error ${res.status} on ${path}`);
  return res.json();
}

/* ---------- Attribute mapping ---------- */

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
  for (const g of genres.map((x) => x.name.toLowerCase())) {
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
  if (genres.includes("comedy") || genres.includes("family")) return "low";
  return "medium";
}

function complexity(genres, keywords = []) {
  const hints = ["time", "mind", "nonlinear", "conspiracy", "parallel"];
  if (keywords.some((k) => hints.some((h) => k.toLowerCase().includes(h)))) return "complex";
  if (genres.includes("family") || genres.includes("animation")) return "simple";
  return "medium";
}

function ending(genres) {
  if (genres.includes("comedy") || genres.includes("family") || genres.includes("animation")) return "happy";
  if (genres.includes("thriller") || genres.includes("horror") || genres.includes("action")) return "intense";
  return "thoughtful";
}

function flags(genres, lang) {
  const f = new Set();
  if (genres.includes("horror")) f.add("scary");
  if (genres.includes("thriller") || genres.includes("action")) f.add("violence");
  if (genres.includes("drama")) f.add("sad");
  if (lang && lang !== "en") f.add("subtitles");
  return [...f];
}

/* ---------- ID collection ---------- */

const SOURCES = [
  (p) => `/movie/popular?page=${p}`,
  (p) => `/movie/top_rated?page=${p}`,
  (p) => `/trending/movie/week?page=${p}`,
  (p) => `/discover/movie?sort_by=vote_average.desc&vote_count.gte=300&page=${p}`,
];

async function collectIds(target = 500) {
  const ids = new Set();
  let page = 1;

  while (ids.size < target && page <= 50) {
    for (const src of SOURCES) {
      const data = await tmdb(src(page));
      for (const m of data.results ?? []) {
        if (m?.id) ids.add(m.id);
        if (ids.size >= target) break;
      }
      await sleep(150);
    }
    page++;
  }
  return [...ids].slice(0, target);
}

/* ---------- Build dataset ---------- */

async function build() {
  console.log("📦 Collecting movie IDs...");
  const ids = await collectIds(500);
  console.log(`🎬 ${ids.length} movies found`);

  const movies = [];

  for (let i = 0; i < ids.length; i++) {
    const d = await tmdb(`/movie/${ids[i]}?append_to_response=keywords`);

    const genres = normalizeGenres(d.genres);
    const keywords = (d.keywords?.keywords ?? []).map((k) => k.name);

    movies.push({
      title: d.title,
      year: d.release_date ? Number(d.release_date.slice(0, 4)) : undefined,
      genres,
      tone: tone(genres),
      intensity: intensity(genres),
      complexity: complexity(genres, keywords),
      runtime: runtimeBucket(d.runtime),
      ending: ending(genres),
      familiarity: familiarity(d.popularity, d.vote_count),
      content_flags: flags(genres, d.original_language),
    });

    if ((i + 1) % 25 === 0) console.log(`Fetched ${i + 1}/${ids.length}`);
    await sleep(150);
  }

  fs.mkdirSync("src/data", { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(movies, null, 2));
  console.log(`✅ Wrote ${movies.length} movies to ${OUTPUT}`);
}

build().catch((e) => {
  console.error("❌ Failed:", e.message);
  process.exit(1);
});
