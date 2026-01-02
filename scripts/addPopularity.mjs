import fs from "fs";
import path from "path";
import fetch from "node-fetch";

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error("Missing TMDB_API_KEY env var.");
  process.exit(1);
}

const MOVIES_PATH = path.join(process.cwd(), "src", "data", "movies.json");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function tmdbJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`TMDB error ${res.status}: ${text}`);
  }
  return res.json();
}

async function getMovieDetails(id) {
  const url = `https://api.themoviedb.org/3/movie/${id}?api_key=${API_KEY}`;
  return tmdbJson(url);
}

function isNum(x) {
  return typeof x === "number" && Number.isFinite(x);
}

async function run() {
  const raw = fs.readFileSync(MOVIES_PATH, "utf8");
  const movies = JSON.parse(raw);

  if (!Array.isArray(movies)) {
    throw new Error("Expected src/data/movies.json to be an array.");
  }

  const need = movies.filter(
    (m) => typeof m.tmdb_id === "number" && (!isNum(m.popularity) || !isNum(m.vote_count))
  ).length;

  console.log(`Movies needing popularity/vote_count: ${need}`);

  let updated = 0;
  let skipped = 0;

  for (let i = 0; i < movies.length; i++) {
    const m = movies[i];

    if (typeof m.tmdb_id !== "number") continue;

    const hasPopularity = isNum(m.popularity);
    const hasVotes = isNum(m.vote_count);

    if (hasPopularity && hasVotes) {
      skipped++;
      continue;
    }

    const details = await getMovieDetails(m.tmdb_id);

    movies[i] = {
      ...m,
      popularity: isNum(details.popularity) ? details.popularity : null,
      vote_count: isNum(details.vote_count) ? details.vote_count : null,
    };

    updated++;
    if (updated % 50 === 0) console.log(`Updated ${updated}...`);

    await sleep(50);
  }

  fs.writeFileSync(MOVIES_PATH, JSON.stringify(movies, null, 2));
  console.log(`Done. Updated: ${updated}, skipped: ${skipped}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
