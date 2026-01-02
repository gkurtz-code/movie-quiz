import fs from "fs";
import path from "path";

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
  const res = await fetch(url, {
    headers: { accept: "application/json" },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`TMDB error ${res.status}: ${text}`);
  }
  return res.json();
}

function encode(q) {
  return encodeURIComponent(q);
}

async function findBestMatch(title, year) {
  // Search by title (and year if present)
  const base = `https://api.themoviedb.org/3/search/movie?api_key=${API_KEY}&include_adult=false&query=${encode(
    title
  )}`;
  const url = year ? `${base}&year=${encode(String(year))}` : base;

  const data = await tmdbJson(url);
  const results = data.results || [];
  if (!results.length) return null;

  // If year is known, prefer exact year match
  if (year) {
    const exact = results.find((r) => String(r.release_date || "").startsWith(String(year)));
    if (exact) return exact;
  }

  // Otherwise take top result
  return results[0];
}

async function getMovieDetails(id) {
  const url = `https://api.themoviedb.org/3/movie/${id}?api_key=${API_KEY}`;
  return tmdbJson(url);
}

async function run() {
  const raw = fs.readFileSync(MOVIES_PATH, "utf8");
  const movies = JSON.parse(raw);

  let updated = 0;
  let skipped = 0;

  for (const m of movies) {
    // Skip if we already have a poster
    if (m.poster_path) {
      skipped++;
      continue;
    }

    // Step A: ensure tmdb_id
    if (!m.tmdb_id) {
      const hit = await findBestMatch(m.title, m.year);
      if (!hit) {
        console.log(`❌ No TMDB match: ${m.title} (${m.year ?? "—"})`);
        continue;
      }
      m.tmdb_id = hit.id;
      // poster_path might already be on the search result
      if (hit.poster_path) m.poster_path = hit.poster_path;
      console.log(`✅ Matched: ${m.title} -> tmdb_id=${m.tmdb_id}`);
      updated++;
      await sleep(60); // be nice to TMDB
      continue;
    }

    // Step B: fetch details for poster_path
    const details = await getMovieDetails(m.tmdb_id);

m.poster_path = details.poster_path ?? null;
m.popularity = details.popularity ?? null;
m.vote_count = details.vote_count ?? null;


    console.log(
      `${m.poster_path ? "🖼️" : "⚠️"} ${m.title} (${m.tmdb_id}) poster: ${m.poster_path}`
    );
    updated++;
    await sleep(60);
  }

  fs.writeFileSync(MOVIES_PATH, JSON.stringify(movies, null, 2));
  console.log(`\nDone. Updated: ${updated}, skipped: ${skipped}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
