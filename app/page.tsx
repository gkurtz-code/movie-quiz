"use client";

import { PropsWithChildren, useMemo, useState } from "react";
import rawMovies from "../src/data/movies.json";

/** ---------------- Types ---------------- */

type SingleChoice = { id: string; label: string };
type MultiChoice = { id: string; label: string };

type Question =
  | {
      id: "withWho" | "mood" | "attention" | "time" | "ending";
      kind: "single";
      prompt: string;
      choices: SingleChoice[];
    }
  | {
      id: "nos";
      kind: "multi";
      prompt: string;
      choices: MultiChoice[];
    };

type Answers = {
  withWho: string | null;
  mood: string | null;
  attention: string | null;
  time: string | null;
  ending: string | null;
  nos: string[];
};

type Movie = {
  title: string;
  year?: number;
  genres: string[];
  tone: "light" | "neutral" | "dark";
  intensity: "low" | "medium" | "high";
  complexity: "simple" | "medium" | "complex";
  runtime: "short" | "medium" | "long";
  ending: "happy" | "thoughtful" | "intense" | "ambiguous";
  familiarity: "popular" | "mixed" | "niche";
  content_flags: string[];

  tmdb_id?: number;
   poster_path?: string;

   popularity?: number;   // 👈 ADD
  vote_count?: number;
};

const movies = rawMovies as Movie[];

const MIN_VOTES_FOR_TOP = 2500;

const TOP300_TMDB_IDS = (() => {
  return new Set(
    movies
      .filter(
        (m) =>
          typeof m.tmdb_id === "number" &&
          typeof m.popularity === "number" &&
          typeof m.vote_count === "number" &&
          m.vote_count >= MIN_VOTES_FOR_TOP
      )
      .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
      .slice(0, 300)
      .map((m) => m.tmdb_id!)
  );
})();


type Result = {
  movie: Movie;
  score: number;
  reasons: string[];
};

// helpers
function tmdbPoster(
  path?: string,
  size: "w342" | "w500" = "w342"
) {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

// component that uses the helper
function PosterTile({ m }: { m: Movie }) {
  const src = tmdbPoster(m.poster_path, "w342");

  return (
    <div className="group relative h-full overflow-hidden rounded-2xl border border-white/10 bg-white/5 shadow-sm">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`${m.title} poster`}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          loading="lazy"
        />
      ) : (
        <div className="flex h-full flex-col justify-end p-3 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.12),transparent_45%),radial-gradient(circle_at_80%_30%,rgba(255,255,255,0.08),transparent_45%),linear-gradient(to_bottom,rgba(255,255,255,0.02),rgba(0,0,0,0.6))]">
          <div className="text-sm font-semibold leading-snug line-clamp-2">
            {m.title}
          </div>
          <div className="mt-1 text-[11px] text-zinc-300">
            {m.year ?? "—"} • {m.runtime} • {m.familiarity}
          </div>
        </div>
      )}
    </div>
  );
}

function PosterGrid({ items }: { items: Movie[] }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
      {items.map((m) => (
        <div key={`${m.title}-${m.year ?? "na"}`} className="aspect-[2/3]">
          <PosterTile m={m} />
        </div>
      ))}
    </div>
  );
}


/** ---------------- Quiz Questions ---------------- */

const questions: Question[] = [
  {
    id: "withWho",
    kind: "single",
    prompt: "Who are you watching with?",
    choices: [
      { id: "solo", label: "Just me" },
      { id: "partner", label: "My partner" },
      { id: "friends", label: "Friends" },
      { id: "family", label: "Family" },
      { id: "date", label: "Date night" },
    ],
  },
  {
    id: "mood",
    kind: "single",
    prompt: "What kind of vibe are you in right now?",
    choices: [
      { id: "laugh", label: "Laugh / feel good" },
      { id: "escape", label: "Escape / turn my brain off" },
      { id: "intense", label: "Intense / on edge" },
      { id: "thoughtful", label: "Emotional / thoughtful" },
      { id: "surprise", label: "Surprise me" },
    ],
  },
  {
    id: "attention",
    kind: "single",
    prompt: "How much attention do you want to give this movie?",
    choices: [
      { id: "background", label: "Background movie" },
      { id: "half", label: "Half-watching" },
      { id: "locked", label: "Fully locked in" },
    ],
  },
  {
    id: "time",
    kind: "single",
    prompt: "How much time do you have?",
    choices: [
      { id: "short", label: "Under 90 minutes" },
      { id: "medium", label: "90–120 minutes" },
      { id: "long", label: "Over 2 hours" },
    ],
  },
  {
    id: "ending",
    kind: "single",
    prompt: "What kind of ending do you want tonight?",
    choices: [
      { id: "happy", label: "Happy / uplifting" },
      { id: "thoughtprovoking", label: "Thought-provoking" },
      { id: "intense", label: "Intense" },
      { id: "dontcare", label: "I don’t care" },
    ],
  },
  {
    id: "nos",
    kind: "multi",
    prompt: "Any hard no’s tonight? (Select all that apply)",
    choices: [
      { id: "scary", label: "Too scary" },
      { id: "sad", label: "Too sad" },
      { id: "confusing", label: "Too confusing" },
      { id: "violence", label: "Heavy violence" },
      { id: "foreign", label: "Foreign-language films" },
    ],
  },
];

const initialAnswers: Answers = {
  withWho: null,
  mood: null,
  attention: null,
  time: null,
  ending: null,
  nos: [],
};

/** ---------------- Scoring Helpers ---------------- */

function addReason(reasons: string[], text: string) {
  if (!reasons.includes(text)) reasons.push(text);
}

function scoreMovie(movie: Movie, answers: Answers): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (movie.tmdb_id && TOP300_TMDB_IDS.has(movie.tmdb_id)) {
  score += 1;
  addReason(reasons, "Popular pick (top 300 on TMDB).");
}
  // Popularity boost: Top 300 by TMDB popularity (with minimum votes)
  if (movie.tmdb_id && TOP300_TMDB_IDS.has(movie.tmdb_id)) {
    score += 1;
    addReason(reasons, "Popular pick: top 300 on TMDB (min votes).");
  }

  // Q1: withWho
  switch (answers.withWho) {
    case "solo":
      if (movie.complexity === "complex") {
        score += 1;
        addReason(reasons, "Solo watch = a deeper story can work.");
      }
      if (movie.familiarity === "niche") {
        score += 1;
        addReason(reasons, "Solo watch = easier to try something different.");
      }
      break;
    case "partner":
      if (movie.ending === "happy") {
        score += 1;
        addReason(reasons, "Partner-friendly: uplifting ending.");
      }
      if (movie.genres.includes("romance")) {
        score += 1;
        addReason(reasons, "Partner-friendly: romance vibe.");
      }
      break;
    case "friends":
      if (movie.genres.includes("comedy")) {
        score += 2;
        addReason(reasons, "Friends night usually hits with comedy.");
      }
      if (movie.intensity === "high") {
        score += 1;
        addReason(reasons, "Friends night can handle more intensity.");
      }
      break;
    case "family":
      if (movie.tone === "light") {
        score += 2;
        addReason(reasons, "Family pick: lighter tone.");
      }
      if (movie.content_flags.includes("violence")) score -= 3;
      break;
    case "date":
      if (movie.genres.includes("romance")) {
        score += 2;
        addReason(reasons, "Date night: romance helps.");
      }
      if (movie.ending === "happy") {
        score += 1;
        addReason(reasons, "Date night: uplifting ending.");
      }
      if (movie.intensity === "high") score -= 1;
      break;
  }

  // Q2: mood
  switch (answers.mood) {
    case "laugh":
      if (movie.genres.includes("comedy")) {
        score += 3;
        addReason(reasons, "You wanted something funny.");
      }
      if (movie.tone === "light") {
        score += 2;
        addReason(reasons, "Light tone matches your vibe.");
      }
      if (movie.intensity === "high") score -= 2;
      break;
    case "escape":
      if (movie.complexity === "simple") {
        score += 2;
        addReason(reasons, "Easy-to-follow = good for switching your brain off.");
      }
      if (movie.genres.includes("action")) score += 1;
      if (movie.runtime === "medium") score += 1;
      break;
    case "intense":
      if (movie.genres.includes("thriller")) {
        score += 3;
        addReason(reasons, "You asked for intense / on edge.");
      }
      if (movie.intensity === "high") score += 2;
      if (movie.tone === "dark") score += 1;
      break;
    case "thoughtful":
      if (movie.genres.includes("drama")) {
        score += 3;
        addReason(reasons, "Thoughtful mood fits drama.");
      }
      if (movie.ending === "thoughtful") {
        score += 2;
        addReason(reasons, "Thought-provoking ending.");
      }
      if (movie.complexity === "medium") score += 1;
      break;
    case "surprise":
      if (movie.familiarity === "niche") score += 2;
      if (movie.genres.length >= 2) score += 1;
      addReason(reasons, "You picked surprise, so we’re being a little bold.");
      break;
  }

  // Q3: attention
  switch (answers.attention) {
    case "background":
      if (movie.complexity === "simple") {
        score += 3;
        addReason(reasons, "Background-friendly: simple plot.");
      }
      if (movie.complexity === "complex") score -= 2;
      break;
    case "half":
      if (movie.complexity === "medium") {
        score += 2;
        addReason(reasons, "Medium complexity works for half-watching.");
      }
      break;
    case "locked":
      if (movie.complexity === "complex") {
        score += 2;
        addReason(reasons, "You’re locked in—more complex stories are fair game.");
      }
      if (movie.runtime === "long") score += 1;
      break;
  }

  // Q4: time
  switch (answers.time) {
    case "short":
      if (movie.runtime === "short") {
        score += 3;
        addReason(reasons, "You wanted under 90 minutes.");
      }
      if (movie.runtime === "long") score -= 3;
      break;
    case "medium":
      if (movie.runtime === "medium") {
        score += 3;
        addReason(reasons, "Fits a normal-length movie.");
      }
      break;
    case "long":
      if (movie.runtime === "long") score += 3;
      break;
  }

  // Q5: ending
  switch (answers.ending) {
    case "happy":
      if (movie.ending === "happy") {
        score += 3;
        addReason(reasons, "You wanted an uplifting ending.");
      }
      if (movie.tone === "dark") score -= 2;
      break;
    case "thoughtprovoking":
      if (movie.ending === "thoughtful") {
        score += 3;
        addReason(reasons, "You wanted something thought-provoking.");
      }
      if (movie.complexity !== "simple") score += 1;
      break;
    case "intense":
      if (movie.ending === "intense") {
        score += 3;
        addReason(reasons, "You wanted an intense ending.");
      }
      if (movie.intensity !== "low") score += 1;
      break;
    case "dontcare":
      break;
  }

  // Q6: hard no’s
  for (const no of answers.nos) {
    if (no === "scary") {
      if (movie.genres.includes("horror") || movie.content_flags.includes("scary")) score -= 4;
    }
    if (no === "sad") {
      if (movie.genres.includes("drama") || movie.content_flags.includes("sad")) score -= 3;
      if (movie.tone === "dark") score -= 2;
    }
    if (no === "confusing") {
      if (movie.complexity === "complex") score -= 4;
    }
    if (no === "violence") {
      if (movie.content_flags.includes("violence")) score -= 4;
    }
   if (no === "foreign") {
  if (
    movie.content_flags.includes("subtitles") ||
    movie.content_flags.includes("foreign")
  ) {
    score -= 5;
  }
}

  }

  return { score, reasons };
}

function pickWinner(results: Result[]): Result {
  results.sort((a, b) => b.score - a.score);

  const topScore = results[0]?.score ?? -9999;
  const tied = results.filter((r) => r.score === topScore);
  if (tied.length === 1) return tied[0];

  const popularityRank: Record<Movie["familiarity"], number> = { popular: 3, mixed: 2, niche: 1 };
  const runtimeRank: Record<Movie["runtime"], number> = { short: 3, medium: 2, long: 1 };

  tied.sort((a, b) => {
    const popDiff = popularityRank[b.movie.familiarity] - popularityRank[a.movie.familiarity];
    if (popDiff !== 0) return popDiff;
    const runDiff = runtimeRank[b.movie.runtime] - runtimeRank[a.movie.runtime];
    if (runDiff !== 0) return runDiff;
    return 0;
  });

  const best = tied[0];
  const bestTies = tied.filter(
    (r) =>
      popularityRank[r.movie.familiarity] === popularityRank[best.movie.familiarity] &&
      runtimeRank[r.movie.runtime] === runtimeRank[best.movie.runtime]
  );

  return bestTies[Math.floor(Math.random() * bestTies.length)];
}

function progressText(index: number) {
  return `Question ${index + 1} of ${questions.length}`;
}

function ProgressBar({ step }: { step: number }) {
  const pct = Math.round(((step + 1) / questions.length) * 100);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div className="h-full w-[var(--w)] rounded-full bg-white/70" style={{ ["--w" as any]: `${pct}%` }} />
    </div>
  );
}

function Badge({ children }: PropsWithChildren ) {
  return (
    <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200">
      {children}
    </span>
  );
}

function CinemaBackground() {
  // Fake “poster wall” using gradients (no images needed)
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -top-24 left-1/2 h-[420px] w-[900px] -translate-x-1/2 rounded-full bg-white/10 blur-3xl" />
      <div className="absolute bottom-[-200px] left-[-200px] h-[420px] w-[420px] rounded-full bg-white/10 blur-3xl" />
      <div className="absolute right-[-220px] top-[20%] h-[520px] w-[520px] rounded-full bg-white/10 blur-3xl" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.10),transparent_40%),radial-gradient(circle_at_80%_30%,rgba(255,255,255,0.08),transparent_45%),radial-gradient(circle_at_50%_80%,rgba(255,255,255,0.06),transparent_45%)] opacity-80" />
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950 via-zinc-950/70 to-zinc-950" />
    </div>
  );
}

/** ---------------- Page ---------------- */

export default function Home() {
  // stage: landing -> quiz -> result
  const [stage, setStage] = useState<"landing" | "quiz" | "result">("landing");

  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [result, setResult] = useState<Result | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const q = questions[step] ?? questions[0];
  const isLast = step === questions.length - 1;

  const canGoNext = useMemo(() => {
    if (q.kind === "multi") return true;
    return Boolean(answers[q.id]);
  }, [q, answers]);

  const posterWall = useMemo(() => {
  return movies.slice(0, 25);
}, []);

function start() {
  setStep(0);
  setResult(null);
  setStage("quiz");
}

  function setSingle(id: Exclude<Question["id"], "nos">, value: string) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  function toggleNo(value: string) {
    setAnswers((prev) => {
      const exists = prev.nos.includes(value);
      return { ...prev, nos: exists ? prev.nos.filter((v) => v !== value) : [...prev.nos, value] };
    });
  }

  function back() {
    setStep((s) => Math.max(s - 1, 0));
  }

  function nextOrFinish() {
    if (!canGoNext) return;

    if (!isLast) {
      setStep((s) => Math.min(s + 1, questions.length - 1));
      return;
    }

    const computed: Result[] = movies.map((m) => {
      const { score, reasons } = scoreMovie(m, answers);
      return { movie: m, score, reasons };
    });

    setResult(pickWinner(computed));
    setStage("result");
  }

  function resetAll(toLanding = true) {
    setAnswers(initialAnswers);
    setStep(0);
    setResult(null);
    setStage(toLanding ? "landing" : "quiz");
  }


  /** -------- Result Screen -------- */
  if (stage === "result" && result) {
    const m = result.movie;

    const poster = tmdbPoster(m.poster_path, "w500");

    const isPopularPick = !!m.tmdb_id && TOP300_TMDB_IDS.has(m.tmdb_id);

    return (
      <main className="relative min-h-screen bg-zinc-950 text-zinc-50">
        <CinemaBackground />
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6 shadow-sm backdrop-blur">
  <div className="grid gap-6 sm:grid-cols-[180px_1fr]">
    {/* Poster */}
    <div className="mx-auto w-[180px] sm:mx-0">
      <div className="aspect-[2/3] overflow-hidden rounded-2xl border border-white/10 bg-black/30 shadow-sm">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster}
            alt={`${m.title} poster`}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-end p-3 text-sm text-zinc-300">
            No poster yet
          </div>
        )}
      </div>

      {isPopularPick && (
        <div className="mt-3 flex justify-center sm:justify-start">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">
            ⭐ Popular pick
          </span>
        </div>
      )}
    </div>

    {/* Details */}
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-2xl font-semibold">
            {m.title}{" "}
            {m.year ? <span className="text-zinc-300 font-normal">({m.year})</span> : null}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Badge>Vibe: {m.tone}</Badge>
            <Badge>Intensity: {m.intensity}</Badge>
            <Badge>Runtime: {m.runtime}</Badge>
            <Badge>Ending: {m.ending}</Badge>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200">
          <div className="text-zinc-400">Score</div>
          <div className="text-lg font-semibold text-zinc-50">{result.score}</div>
        </div>
      </div>

      <div className="mt-6">
        <div className="text-sm font-semibold text-zinc-100">Why this pick</div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-200">
          {(result.reasons.length ? result.reasons : ["It best matched your answers."])
            .slice(0, 6)
            .map((r) => (
              <li key={r}>{r}</li>
            ))}
        </ul>
      </div>

      <div className="mt-7 flex flex-wrap gap-3">
        <button
          onClick={() => alert("Next step: add streaming links here.")}
          className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
        >
          Watch now (placeholder)
        </button>
        <button
          onClick={() => resetAll(false)}
          className="rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-white/5"
        >
          Pick again
        </button>
        <button
          onClick={() => resetAll(true)}
          className="ml-auto rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-white/5"
        >
          Back to home
        </button>
      </div>

      <p className="mt-4 text-xs text-zinc-400">
        Tip: most people watch on their TV — this is just the “what should we watch?” part.
      </p>
    </div>
  </div>
</div>
      </main>
    );
  }
  
/** -------- Landing Screen -------- */
if (stage === "landing") {
  return (
    <main className="relative min-h-screen bg-zinc-950 text-zinc-50">
      <CinemaBackground />

      <div className="relative mx-auto max-w-6xl px-6 py-14">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          {/* LEFT */}
          <div>
            <div className="mb-4 flex flex-wrap gap-2">
              <Badge>{String(movies.length)} movies</Badge>
              <Badge>6 questions</Badge>
              <Badge>1 pick</Badge>
            </div>

            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
              Pick a movie
              <span className="block text-zinc-200">without the 40-minute scroll.</span>
            </h1>

            <p className="mt-4 max-w-prose text-zinc-200">
              Tell us your vibe, your time, and who you&apos;re with. We&apos;ll give you one movie that fits tonight.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                onClick={start}
                className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
              >
                Start the quiz
              </button>

              <button
                onClick={() => {
                  setAnswers((prev) => ({ ...prev, mood: "laugh", time: "medium" }));
                  start();
                }}
                className="rounded-xl border border-white/10 bg-black/30 px-5 py-3 text-sm font-semibold text-zinc-100 hover:bg-white/5"
              >
                Quick pick: funny + normal length
              </button>
            </div>

            <div className="mt-8">
              <div className="text-xs font-semibold text-zinc-300">Pick a vibe</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  { label: "Feel-good", mood: "laugh" as const },
                  { label: "Turn brain off", mood: "escape" as const },
                  { label: "On edge", mood: "intense" as const },
                  { label: "Emotional", mood: "thoughtful" as const },
                  { label: "Surprise me", mood: "surprise" as const },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    onClick={() => {
                      setAnswers((prev) => ({ ...prev, mood: chip.mood }));
                      start();
                    }}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-6 text-xs text-zinc-400">
              Tip: once your dataset has <code className="text-zinc-200">poster_path</code>, this becomes a real poster wall.
            </p>
          </div>

          {/* RIGHT */}
          <div className="relative">
            <div className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-sm backdrop-blur">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">Poster wall</div>
                  <div className="mt-1 text-xs text-zinc-300">A slice from your collection</div>
                </div>
                <div className="text-xs text-zinc-400">Preview</div>
              </div>

              <PosterGrid items={posterWall} />
            </div>

            <div className="pointer-events-none absolute -inset-6 -z-10 rounded-[2rem] bg-white/5 blur-2xl" />
          </div>
        </div>
      </div>
    </main>
  );
}

/** -------- Quiz Screen (default) -------- */
return (
  <main className="min-h-screen bg-zinc-950 text-zinc-50">
    <CinemaBackground />
    <div className="mx-auto max-w-2xl px-5 py-10">
      <div className="mb-6">
        <p className="text-sm text-zinc-400">{progressText(step)}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Movie Picker</h1>
        <p className="mt-2 text-sm text-zinc-300">Answer 6 quick questions and I’ll pick one movie for you.</p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-6 shadow-sm backdrop-blur">
        <ProgressBar step={step} />
        <h2 className="mt-4 text-xl font-semibold tracking-tight">{q.prompt}</h2>

        <div className="mt-4 grid gap-3">
          {q.kind === "single" &&
            q.choices.map((c) => {
              const selected = answers[q.id] === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setSingle(q.id, c.id)}
                  className={[
                    "w-full rounded-xl border px-4 py-3 text-left text-sm transition",
                    selected
                      ? "border-zinc-200 bg-white text-zinc-950"
                      : "border-zinc-700 bg-zinc-950 text-zinc-100 hover:bg-zinc-900",
                  ].join(" ")}
                >
                  {c.label}
                </button>
              );
            })}

          {q.kind === "multi" &&
            q.choices.map((c) => {
              const selected = answers.nos.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => toggleNo(c.id)}
                  className={[
                    "w-full rounded-xl border px-4 py-3 text-left text-sm transition",
                    selected
                      ? "border-zinc-200 bg-white text-zinc-950"
                      : "border-zinc-700 bg-zinc-950 text-zinc-100 hover:bg-zinc-900",
                  ].join(" ")}
                >
                  {c.label}
                </button>
              );
})}
        </div>

        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={back}
            disabled={step === 0}
            className={[
              "rounded-xl border px-4 py-2 text-sm font-semibold transition",
              step === 0
                ? "cursor-not-allowed border-zinc-800 bg-zinc-950 text-zinc-500"
                : "border-zinc-700 bg-zinc-950 text-zinc-100 hover:bg-zinc-900",
            ].join(" ")}
          >
            Back
          </button>

          <button
            onClick={nextOrFinish}
            disabled={!canGoNext}
            className={[
              "rounded-xl px-4 py-2 text-sm font-semibold transition",
              !canGoNext ? "cursor-not-allowed bg-zinc-700 text-zinc-300" : "bg-white text-zinc-950 hover:bg-zinc-200",
            ].join(" ")}
          >
            {isLast ? "Finish" : "Next"}
          </button>

          <button
            onClick={() => resetAll(true)}
            className="ml-auto rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-900"
          >
            Home
          </button>
        </div>
      </div>

      {showDebug && (
        <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="text-xs font-semibold text-zinc-300">Current answers (debug)</div>
          <pre className="mt-2 overflow-auto rounded-xl bg-zinc-950 p-3 text-xs text-zinc-300">
            {JSON.stringify(answers, null, 2)}
          </pre>
        </div>
      )}
    </div>
  </main>
);
}
