// scripts/auditMovies.mjs
// Usage: node scripts/auditMovies.mjs

import fs from "fs";

const PATH = "src/data/movies.json";
if (!fs.existsSync(PATH)) {
  console.error(`❌ Can't find ${PATH}. Run from the project root (movie-quiz).`);
  process.exit(1);
}

const movies = JSON.parse(fs.readFileSync(PATH, "utf-8"));

function pct(n, d) {
  if (!d) return "0.0%";
  return `${((n / d) * 100).toFixed(1)}%`;
}

function bucketCount(items, getKey) {
  const map = new Map();
  for (const it of items) {
    const k = getKey(it);
    if (k == null) continue;
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function printTop(title, entries, topN = 15) {
  console.log(`\n=== ${title} (top ${topN}) ===`);
  for (const [k, v] of entries.slice(0, topN)) {
    console.log(`${String(k).padEnd(18)} ${String(v).padStart(5)}  (${pct(v, movies.length)})`);
  }
}

function decadeOf(year) {
  if (typeof year !== "number") return null;
  return Math.floor(year / 10) * 10;
}

const total = movies.length;

const years = movies.map((m) => m.year).filter((y) => typeof y === "number");
years.sort((a, b) => a - b);

const minYear = years.length ? years[0] : null;
const maxYear = years.length ? years[years.length - 1] : null;
const missingYear = total - years.length;

console.log(`\n📊 MOVIE DATASET AUDIT`);
console.log(`Total movies: ${total}`);
console.log(`Year range: ${minYear ?? "?"} – ${maxYear ?? "?"}`);
console.log(`Missing year: ${missingYear} (${pct(missingYear, total)})`);

const decadeCounts = bucketCount(movies, (m) => decadeOf(m.year));
printTop("Decades", decadeCounts, 20);

const yearCounts = bucketCount(movies, (m) => (typeof m.year === "number" ? m.year : null));
printTop("Years", yearCounts, 20);

// Genres: count each genre tag
const genreMap = new Map();
for (const m of movies) {
  const gs = Array.isArray(m.genres) ? m.genres : [];
  for (const g of gs) genreMap.set(g, (genreMap.get(g) ?? 0) + 1);
}
const genreCounts = [...genreMap.entries()].sort((a, b) => b[1] - a[1]);
printTop("Genres", genreCounts, 20);

printTop("Tone", bucketCount(movies, (m) => m.tone), 10);
printTop("Intensity", bucketCount(movies, (m) => m.intensity), 10);
printTop("Complexity", bucketCount(movies, (m) => m.complexity), 10);
printTop("Runtime bucket", bucketCount(movies, (m) => m.runtime), 10);
printTop("Ending", bucketCount(movies, (m) => m.ending), 10);
printTop("Familiarity", bucketCount(movies, (m) => m.familiarity), 10);

// Content flags
const hasFlag = (m, flag) => Array.isArray(m.content_flags) && m.content_flags.includes(flag);

const foreign = movies.filter((m) => hasFlag(m, "foreign_language")).length;
const favorite = movies.filter((m) => hasFlag(m, "favorite")).length;
const scary = movies.filter((m) => hasFlag(m, "scary")).length;
const violence = movies.filter((m) => hasFlag(m, "violence")).length;
const sad = movies.filter((m) => hasFlag(m, "sad")).length;

console.log(`\n=== Flags (coverage) ===`);
console.log(`foreign_language: ${foreign} (${pct(foreign, total)})`);
console.log(`favorite:         ${favorite} (${pct(favorite, total)})`);
console.log(`scary:            ${scary} (${pct(scary, total)})`);
console.log(`violence:         ${violence} (${pct(violence, total)})`);
console.log(`sad:              ${sad} (${pct(sad, total)})`);

// Show “thin areas” (simple heuristics)
console.log(`\n=== Quick flags for potential imbalance ===`);
const topGenre = genreCounts[0]?.[0];
const topGenrePct = genreCounts[0]?.[1] ? (genreCounts[0][1] / total) * 100 : 0;
if (topGenre && topGenrePct > 40) {
  console.log(`⚠️ Genre skew: "${topGenre}" is ${topGenrePct.toFixed(1)}% of the catalog (maybe too heavy).`);
} else {
  console.log(`✅ Genre skew looks reasonable (no single genre > 40%).`);
}

const decadesUnder = decadeCounts.filter(([_, c]) => c < Math.max(10, total * 0.01)); // <1% or <10
if (decadesUnder.length) {
  console.log(`⚠️ Thin decades (very few movies): ${decadesUnder.map(([d, c]) => `${d}s(${c})`).join(", ")}`);
} else {
  console.log(`✅ No extremely thin decades.`);
}

console.log(`\nDone.\n`);
