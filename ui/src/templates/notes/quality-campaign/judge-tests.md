# Judge report: tests (template trainer, `ui/src/templates/`)

Read-only review. Every run below used bundles built into the scratchpad, and every script that
writes data ran with its working directory in a scratch copy of `data/`, so no tracked file
changed. All results are for commit `6c775f9`, the head when I started; other sessions pushed
10 more commits during the review (among them `6cf03da`, which fixes a lemma bug in `solver.ts`
and adds a regression case to `test-solver.ts`, see finding 6). The machine has 4 CPUs and
was shared with other judges (load average 12 to 14 during the long runs), so wall times are inflated; CPU times are given where they matter.

## 1. Verdict

The solver has real correctness tests (a minimax cross-check, pivot and ladder link checks, a
golden file, a stored-proof replayer), and they are thoughtful. But **nothing runs them
automatically**: the only CI job that touches the trainer (`.github/workflows/pages.yml`) runs
`npm ci` and `npm run build:web` and deploys. There is no test framework, no `test` script in
`ui/package.json`, and no typecheck in CI. With several agent sessions pushing straight to
`main` and merging each other's work, the generated data has already drifted from the code
(finding 4), which is exactly what an automated regeneration check would have caught.

## 2. Inventory: what exists and how it is run

All scripts live in `ui/scripts/`, are run by hand from `ui/` with
`npx esbuild scripts/X.ts --bundle --platform=node --outfile=/tmp/X.cjs && node /tmp/X.cjs`,
and are not referenced by any `package.json` script or workflow.

- **`test-solver.ts`** (the only real test suite). Four parts:
  - *exhaustive*: on catalogue and written diagrams with at most 20 empty cells, random stones
    are added until at most 12 cells are empty, and `Solver.redWins` must agree with a plain
    minimax search, for both sides to move. Seeded random generator, so deterministic.
  - *links*: positions that the chain finder joins with a pivot link must be wins for Red by
    minimax.
  - *ladders*: one hand-built 3rd row ladder fact, and positions joined by a ladder link into
    each proven escape (ladders up to 3 columns) must be wins by minimax.
  - *golden*: for each stored template whose validity proof takes at most 1,000 positions
    (190 templates in `scripts/solver-golden.json`), the result, the node count, a hash of the
    proof, the minimality results and a hash of the known solver's chains must match the file.
    This is a regression detector, not a correctness check: `--update` rewrites it.
  - Exits 1 on any failure. Good.
- **`check-proofs.ts`**: replays every stored proof in `data/proofs/` (231 files, 105 MB)
  without search: the winner plays the stored move, the loser tries every move the static
  mustplay leaves, leaves are settled by static rules. **It always exits 0**, even when it
  prints failures, so it cannot gate anything as written.
- **`check-pivots.ts`**: checks stored pivots against Demer and Selinger's pivoting definitions
  (`pivots.ts`). Prints verdicts only; no pass/fail, no exit code.
- **`bench-solver.ts`**: timings and node counts. Not a test (no thresholds).
- **Generators that also check**: `prove-kills.ts` throws if a kill proof does not check;
  `see-also.ts` throws if a stored proof loses; `explain-proofs.ts` replays the graph it builds
  and throws if it does not win. These are assertions, but they only run when someone
  regenerates.
- **`prove-catalogue.ts`**: the prover (about an hour). The ground truth for `proved.json`,
  `proved-offline.json` and `data/proofs/`.
- **No tests at all** for: `srs.ts`, `cards.ts` (card generation and order), `hexboard.ts` /
  `template.ts` (diagram parsing), `CardEngine` in `engine.ts` (the trainer's judging), `kill.ts`
  outside the generator, `TrainerApp.vue` (the defence loop, grade capping, learning failure),
  the worker RPC (`worker.ts`, `client.ts`), and the three pages.
- **Checks claimed in the README but not kept as scripts** (README "Correctness checks"): the
  walls against the plain cut test on 12,000 random positions; the solver against naive search
  on 4,352 positions up to 16 empty cells (the kept test goes to 12); the "dominated answer
  always lost nothing" measurement over 222 answers. Nothing protects these claims from
  regression.
- **Tooling**: `ui/package.json` has scripts `build`, `build:web`, `dev`, `typecheck` and no test
  runner. `playwright` is a devDependency but no file in the repository uses it. `esbuild` is
  only a transitive dependency of vite in `ui/` (the root `package.json` lists it directly and
  already has the conventions `test:engine` and `check:export`, which is a precedent to follow).
  `tsconfig.json` includes only `src/**`, so **`ui/scripts/` is never typechecked**.

## 3. What I ran, results and times

- **Bundling** every script with `ui/node_modules/esbuild/bin/esbuild`: all build, under a
  second each. (In this container `ui/node_modules/.bin` is missing, so `npx esbuild` from the
  README does not resolve here; calling the binary directly works.)
- **Catalogue and data invariants** (a scratch probe, not in the repository): 387 catalogue
  entries, 242 cards, 329 problems, 231 proof files, 213 proof-page graphs. No duplicate ids, no
  unknown prerequisite, every diagram parses, every card comes after its prerequisites, every id
  in `proved.json` and `proved-offline.json` has a proof file, no orphan proof file, every id in
  `kills.json`, `see-also.json` and `explained/` is known. **0.3 s.** All pass today.
- **`prove-kills.ts` regenerated in scratch**: identical to the committed `kills.json`.
  **Under 1 s.**
- **`see-also.ts` regenerated in scratch**: **differs from the committed `see-also.json`**
  (21 s). See finding 4.
- **`explain-proofs.ts --write` regenerated in scratch**: stopped by my 30-minute cap: it
  wrote 39 graphs in the first few minutes (slowest 120 s), then spent the rest on the next
  template. Of the first 39 graphs it rewrote, 2 differ from the committed
  ones (`trapezoid`, `edge-template-iv2r`). See finding 4.
- **`test-solver.ts`**: exhaustive 2,712 positions in 139 s; links 51 positions; ladders 171
  positions; golden 190 templates in 1,138 s. **All passed, exit 0, 1,691 s wall
  (28 minutes)** under a load average of 12 to 14; the process got 60 to 85% of a CPU, so about
  20 minutes of CPU time.
- **`check-proofs.ts`**: **did not finish.** A first run printed nothing in 30 minutes (the
  script prints only failures and a final total). I reran a scratch copy that prints each
  template's time: after 33 minutes of wall time (24 of CPU) it had checked **51 of 231
  templates, with no failure**, and was 10 minutes into the 52nd; I stopped it there. Slowest so
  far: `edge-template-iv1c` 666 s (one of the templates proven with the offline budget),
  `edge-template-v1a` 189 s, `edge-template-iv1d` 106 s, `edge-template-v2g` 31 s. The full run
  likely takes over an hour on this machine.
- **`npm run typecheck`** (`vue-tsc --noEmit`, run via `node node_modules/vue-tsc/bin/vue-tsc.js`):
  fails with one error, `../src/cpuModel.ts: Cannot find type definition file for 'vite/client'`,
  in 10 s. `cpuModel.ts` lives outside `ui/`, so its `/// <reference types="vite/client" />` is
  resolved from the repository root, which has no `node_modules` here. In CI only `ui/` is
  installed, so typecheck would most likely fail the same way there; nobody would know, since CI
  does not run it.
- **`vite build --mode web`** into the scratchpad: passes in 49 s (what CI does).
- **UI smoke probe** with the existing Playwright dependency and the headless Chromium in
  `/opt/pw-browsers`: served the build, opened `templates.html`, `catalogue.html` and
  `catalogue.html#proof/bridge`, no page error and no console error, then clicked "Learn: Bridge"
  and reached the card's introduction. **About 10 s** for the three pages. So a smoke test is
  cheap; the repository just has none.

## 4. Findings

1. **No automated test runs anywhere.** `pages.yml` builds and deploys on every push to `main`;
   a solver regression or a broken page deploys silently. Since the repository's rule is to
   push straight to `main` with no pull requests, CI cannot block a merge; it can only block the
   deploy and flag the commit. Both are worth having.
2. **README run times are stale.** The README says `test-solver.ts` takes about 2 minutes and
   `check-proofs.ts` about 100 s. Here, `test-solver.ts` took 28 minutes of wall time, about 20
   of CPU time (the golden phase alone 19 minutes of wall time), and `check-proofs.ts`
   had not finished after 33 minutes (51 of 231 templates). The proofs grew from the README's "69 MB" to 105 MB. A test that takes this long gets skipped by people and agents
   alike; the suite needs a fast tier.
3. **`check-proofs.ts` cannot fail.** It prints `N templates, F failures` and exits 0. One line
   (`process.exit(failures ? 1 : 0)`) fixes it, and it is a prerequisite for any CI use.
   `check-pivots.ts` has no verdict at all: it should compare against the expected verdict per
   pivot (true for every stored pivot, presumably) and exit non-zero otherwise.
4. **Generated data has drifted from the code that generates it.**
   - `see-also.json`: regenerating from the current `data/proofs/` gives 90 cards with links
     against 71 committed. 19 cards (all `ladder-creation-template-*`, the `ziggurat-ladder-*`
     cards, `iii1b-ladder-left`) have links the committed file lacks, and 16 others differ
     (mostly ladder escapes added, e.g. `king-a5-13` gains `ladder-escape-3rd-row-1` and
     `ladder-escape-2nd-row-2`; `king-a5-9` changes from `fork` to `pivot-iii-a`;
     `king-a5-24` loses `edge-template-iii2d` and `pivot-ii`). The file was last regenerated on
     2026-12-08 (`fb81b8a`), the proofs on 2026-12-10 (`a7cd458`, ladder escapes as links at any
     distance), and the README says to rerun `see-also.ts` after regenerating proofs. Nothing
     checks that it was done.
   - `explained/`: `trapezoid.json` and `edge-template-iv2r.json` differ from what the current
     `explain-proofs.ts` writes (the regenerated graphs have 3 and 11 nodes, the committed ones 2
     and 13). Both committed graphs date from `39cce5e` (2026-12-10 00:03); the script changed
     twice after that (`debc4e2`, `41771ac`), and later commits regenerated only some graphs
     ("Regenerate 10 proof page graphs..."), so the committed graphs come from several script
     versions. I compared only the 39 graphs my run reached; others may differ too.
   - `kills.json` is up to date.
   - All generators are deterministic (no randomness, no time in the output; checked by grep),
     so a byte-for-byte regeneration check is possible.
5. **The minimax reference is not fully independent of the solver.** The reference in
   `test-solver.ts` (`minimax`) is plain search, but its leaf test calls
   `solver.connected`, `solver.cut` (plain flood fills, fine) and also
   `solver.chain(s)?.links.some(link => link.pattern === 'ladder')`, i.e. the system under test's
   own chain finder decides ladder wins in the reference. It also shares `setupOf`,
   `Region` and the goal construction with the solver, so a diagram parsed wrongly is parsed
   wrongly on both sides. And it only reaches 12 empty cells: every template from IV1a up is
   covered only by the golden file (regression) and by `check-proofs` (whose leaves are settled
   by the same chain finder and template library as the solver, so a chain-finder bug like the
   README's "edge templates placed on the bottom row of diagrams without an edge" would pass
   it).
6. **The trainer's judging logic has no tests.** `CardEngine` decides what is a mistake
   (`redWins`, `redAnswers`), what is "provably inferior" (`inferior`, `betterAnswers`), when a
   line is settled (`knownStatus`, splits, forks) and which lemmas the player's lines prove
   (`learn`, `shrink`, `cuts`, `patternOfLemma`). Two of those are soundness-critical and
   untested: a `knownStatus` that says "settled" in a position Blue wins ends a line the player
   never defended, and a learned lemma that is placed (turned or mirrored, anywhere in the
   region) where it does not hold makes the known solver accept wrong answers later in the
   session. The lemma code has already had at least one such bug: `6cf03da` ("Fix chains missing
   a lemma that replaced a less general one"), pushed while I was reviewing, found that a solver
   built before `learn` replaced a lemma never placed the new one. `blueMoves` uses
   `Math.random()` when no known threat exists, so a test needs a seed or a property
   formulation.
7. **Grading logic sits in the component.** `srs.ts` (`review`, `gradeOf`) is pure and trivially
   testable, but the defence grade cap (`defenceGrade` in `TrainerApp.vue`: at most 3 after a
   wasteful answer), the "learning failure" rule (a failed card being learned goes back to the
   cards to learn) and `MAX_ANSWERS` live in the 53 KB `TrainerApp.vue`, where only a browser test
   can reach them.
8. **Typecheck is broken or at least unverified, and scripts are never typechecked** (section 3).
   The scripts import from `src/` heavily (`engine.ts`, `cards.ts`, `solver.ts`), so an API change
   in `src/` breaks them silently until someone runs one by hand.
9. **Unused Playwright, and no UI test** even though the trainer is a single-page app with a web
   worker whose RPC (`worker.ts`, `client.ts`) no Node test exercises.

## 5. What good coverage would be for this app

- **Solver soundness against an independent reference.** The solver claims "Red wins"; the
  trainer then marks answers right or wrong from it. A reference must share no code with the
  solver beyond the board graph: plain alpha-beta minimax with a transposition table and plain
  connectivity at the leaves (no chain finder, no ladder links), on positions up to about 16
  empty cells (the README says this was done once on 4,352 positions). For ladder links, the
  reference should play the ladder out explicitly on a long enough region rather than ask the
  chain finder. For larger templates, an external solver is the only truly independent oracle
  (MoHex's DFPN solver from the Benzene project); a one-off offline comparison on the catalogue's
  validity results would be worth doing once, not in CI.
- **Diagram parsing.** A golden file of parsed positions (cells, stones, terminals, edge) per
  catalogue entry, so a parser change shows as a diff a person reviews; plus a few hand-written
  assertions for the conversions the README documents (`c = x + y`, `r = rows - y + 1`, grey
  means outside).
- **Catalogue and card generation.** The invariants in section 3 (cheap, all pass today), plus a
  golden list of `(id, kind, category, prerequisites)` from `CARDS`, so a change to `cardOf` or
  `ordered` shows which cards appear, vanish or move.
- **Generated data consistency.** Regenerate `kills.json`, `see-also.json` and `explained/`
  from the committed proofs and compare byte for byte. `check-proofs` for `data/proofs/`.
  `proved.json` can only be checked by rerunning the prover (an hour): a manual or weekly job.
- **SRS and grading.** Unit tests of `review` (intervals 1, 6, then times easiness; the 1.3 floor;
  relearn after a grade under 3) and `gradeOf`, and of the defence grade cap once extracted.
- **Trainer judging (engine.ts).** Property tests on small cards against minimax, deterministic:
  `redAnswers` equals the minimax set of winning answers; every cell `inferior` names as better
  also wins (the README's 222-answer measurement as a test); whenever `knownStatus` reports a
  chain, fork or split with Blue to move, minimax says Red wins; every lemma `learn` records
  holds wherever its pattern is placed in a few other regions (minimax on the placed instance).
  Also a scripted defence: play the solver's first winning answer to every `blueMoves` until
  `knownStatus` settles, and check the line ends within `MAX_ANSWERS`.
- **UI smoke.** Build, serve, open the three pages, fail on any page error or console error,
  and run one card end to end (Learn the bridge, draw it, defend one intrusion) so the worker
  RPC is exercised.

## 6. Test plan, in priority order

1. **Wire what exists into CI (no new tests).** Make `check-proofs.ts` exit non-zero on
   failure. Add `esbuild` as an explicit devDependency of `ui/` and npm scripts in the root's
   style, e.g. `test:solver`, `check:proofs`, `check:data`. Add a `test` job to `pages.yml` that
   the `deploy` job `needs`, so a failing check stops the deploy. Per push, run only what is
   fast: the invariant checks, the data regeneration check for `kills.json` and
   `see-also.json`, and the fast tiers of items 2 and 3. Run the full `test-solver.ts` and
   `check-proofs.ts` in a scheduled or manual workflow (item 10), since today they take about
   half an hour and over an hour.
2. **Give the two slow scripts a fast tier.** `test-solver.ts`: keep the exhaustive, links and
   ladders parts (about 9 minutes here under load, likely 2 to 3 on an idle machine) and limit
   the golden phase (19 minutes) to a sample or a smaller `GOLDEN_NODES`, behind a flag.
   `check-proofs.ts`: take template ids or a time budget, and per push check only the templates
   whose proofs replay in a few seconds (most of the first 51 took under 1 s; a handful take
   minutes). Correct the README timings.
3. **Data regeneration check** (`scripts/check-data.ts`): regenerate `kills.json` and
   `see-also.json` in memory and compare with the committed files; same for `explained/` if the
   generation can be made fast enough, else for a fixed subset. Then regenerate the stale
   `see-also.json` and graphs so the check starts green.
4. **Catalogue and card invariants** as a test (the probe in section 3 already does it in 0.3 s),
   plus the golden card list.
5. **Independent reference for the solver**: remove the solver's chain finder from the
   reference's leaf test, raise the reach to about 16 empty cells with a transposition table and
   alpha-beta, and add an explicit ladder playout for ladder links. Restore the walls-versus-cut
   check the README describes.
6. **Engine property tests** (section 5, trainer judging), on the smallest cards so that minimax
   is fast: `redAnswers`, `inferior`, `knownStatus`, `learn`.
7. **Extract and test the grading rules**: move `defenceGrade` and the learning failure rule out
   of `TrainerApp.vue` into `srs.ts` (pure functions), and test them with `review` and `gradeOf`.
8. **Typecheck in CI**, after fixing the `vite/client` reference for an install of `ui/` alone,
   and add `scripts/` to what is typechecked (a second `tsconfig` or an `include` entry).
9. **UI smoke test** with the Playwright already in devDependencies: build, serve, three pages,
   one card end to end. `npx playwright install --with-deps chromium` in CI.
10. **Weekly or manual job**: rerun `prove-catalogue.ts` (about an hour) and fail if
    `proved.json`, `proved-offline.json` or `data/proofs/` changes; run `check-pivots.ts` with
    expected verdicts; optionally a one-off comparison with an external solver.

## 7. Minimal runner setup that fits the repository

Two options; I recommend the first.

- **Recommended: vitest for new unit and property tests, the existing scripts kept as scripts.**
  One devDependency (`vitest`). It reuses the vite config, so the `.js` import specifiers that
  point at `.ts` files, the JSON imports and the path aliases all resolve without esbuild. Tests
  would sit next to the code (`srs.test.ts`, `cards.test.ts`, `engine.test.ts`). The scripts
  that are long, write files or need the 105 MB of proofs stay esbuild scripts behind npm
  scripts. Sketch for `ui/package.json`:

      "test": "vitest run",
      "test:solver": "esbuild scripts/test-solver.ts --bundle --platform=node --outfile=build/test-solver.cjs && node build/test-solver.cjs",
      "check:proofs": "esbuild scripts/check-proofs.ts --bundle --platform=node --outfile=build/check-proofs.cjs && node build/check-proofs.cjs",
      "check:data": "esbuild scripts/check-data.ts --bundle --platform=node --outfile=build/check-data.cjs && node build/check-data.cjs"

  (`build/` is already ignored by the root `.gitignore`.)
- **Zero new dependencies**: write the new tests as more esbuild scripts in the style of
  `test-solver.ts` (`node:assert`, exit code), or as `node:test` files bundled with esbuild
  then run with `node --test`. Node 22's type stripping cannot run them directly, because the
  imports say `.js` for `.ts` files and import JSON without attributes. This fits the current
  style but gives no watch mode and no per-test reporting.

CI sketch (`pages.yml`): a `test` job with the same checkout, Node 22 and `npm ci` steps as
`build`, then `npm test`, `npm run check:data` and the fast tiers of `check:proofs` and
`test:solver`; and `needs: [build, test]` on `deploy`. A second workflow on `schedule` and
`workflow_dispatch` runs the full `test:solver`, the full `check:proofs`, the `explained/`
regeneration and, less often, `prove-catalogue.ts`.

Since every session pushes straight to `main`, also add one line to the repository's
`CLAUDE.md` naming the command to run before pushing a change to `ui/src/templates/` or
`ui/scripts/` (the fast tier), so agents run it without being asked.

## 8. Notes for the coordinator

- Scratch artefacts: bundles in `/tmp/claude-0/s/872789366222/scratchpad/build/`, logs
  `/tmp/claude-0/s/872789366222/scratchpad/test-solver.log`,
  `/tmp/claude-0/s/872789366222/scratchpad/check-proofs.log`,
  `/tmp/claude-0/s/872789366222/scratchpad/explain.log`, the invariant probe
  `/tmp/claude-0/s/872789366222/scratchpad/probe/invariants.ts`, the UI smoke probe
  `/tmp/claude-0/s/872789366222/scratchpad/probe/smoke.cjs` and its screenshots, and the
  regenerated data under `/tmp/claude-0/s/872789366222/scratchpad/regen/src/templates/data/`.
