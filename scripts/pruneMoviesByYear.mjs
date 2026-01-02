// scripts/pruneMoviesByYear.mjs
// Usage:
// node scripts/pruneMoviesByYear.mjs 2024
// (keeps movies with year <= 2024, removes 2025+)

import fs from "fs";

const OUT_PATH = "src/data/movies.json";
const cutoff = Number(process.argv[2] ?? 2024);

if (!fs.existsSync(OUT_PATH)) {
  console.error(`❌ Cannot find ${OUT_PATH}`);
  process.exit(1);
}

const movies = JSON.parse(fs.readFileSync(OUT_PATH, "utf-8"));

const kept = [];
const removed = [];

for (const m of movies) {
  const y = m.year;
  // If year is missing, keep it (you can change this if you want)
  if (typeof y !== "number") {
    kept.push(m);
    continue;
  }
  if (y <= cutoff) kept.push(m);
  else removed.push(m);
}

fs.writeFileSync(OUT_PATH, JSON.stringify(kept, null, 2));

console.log(`✅ Cutoff year: ${cutoff}`);
console.log(`✅ Kept: ${kept.length}`);
console.log(`🗑️ Removed: ${removed.length}`);

// Optional: show a few removed titles to confirm it worked
console.log("Sample removed:", removed.slice(0, 10).map((m) => `${m.title} (${m.year})`));

