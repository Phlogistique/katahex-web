# Judge report: architecture of the solver

Scope: `ui/src/templates/solver.ts` and what it depends on or what depends on it (`walls.ts`, `ladders.ts`, `pivots.ts`, `template.ts`, `engine.ts`, `cards.ts`, `worker.ts`, `ui/scripts/*`). Read-only review. Experiments ran from `/tmp/claude-0/s/872789366222/scratchpad/exp/` (esbuild bundles of small scripts that import the real modules); no tracked file was changed.

## Verdict in one paragraph

The core is sound and well matched to the domain: placed template instances are virtual connections, the chain finder is the AND rule over links with disjoint carriers (`linkPath`, solver.ts:288), `orLinks` is the OR rule, Blue's mustplay is the intersection of Red's threat carriers, Red's mustplay comes from Blue's walls built with the same calculus (walls.ts), and the search on top is a depth-first proof-number search with stored, replayable proofs. The ladder link rests on Selinger's finite tests, which is the right theory. What is weak is everything around that core: a link kind is a bag of optional fields that each consumer filters by hand, the ladder idea is encoded three times in three files with no shared type, the static evaluation has no public API so five callers re-derive it, the "known" solver is configured along three unrelated axes (one of them a mutable public array) while the engine re-implements the OR and AND rules above it, and solver objects are expensive to build and rebuilt per goal. One concrete bug comes from that coupling (finding 1). The owner's two suspicions are confirmed, with a nuance: ladders are not one concept in the code, and foldbacks are not lemmas, but switchbacks are lemmas only through the pivot workaround, which does not model their "ladder back" at all.

## Findings, ranked by impact

### 1. Bug: the known solver misses a lemma when the engine replaces an older one

- **What.** `Solver.lemmas` is documented as "only ever added to" (solver.ts:427-431). `placeLemmas` (solver.ts:435-440) relies on that: it places `lemmas.slice(lemmasPlaced)` and returns early when `lemmasPlaced === lemmas.length`. But `CardEngine.learn` removes superseded lemmas from the same shared array with `splice` before pushing the new one (engine.ts:436-441). If one lemma replaces one, the length is unchanged, so every already-built known solver never places the new lemma and keeps the removed one's instances. If two are replaced by one, `lemmasPlaced` ends above the length and the next lemma is skipped as well.
- **Evidence.** `/tmp/claude-0/s/872789366222/scratchpad/exp/lemma.ts`: a solver with one lemma, then the array spliced and a lemma joining the two stones pushed. Output: `after replacing it by lemma 2, which joins the stones: false`, `a fresh solver with the same lemmas: true`.
- **Impact.** Not unsound (every recorded lemma was checked), but the trainer's known solver can fail to end a line with a lemma the player has proven. README's open item "on Tom's move, lemmas are recorded but end no line" might be partly this. That is a hypothesis to test, not a conclusion.
- **Commit.** Make the lemma store versioned instead of append-only by convention: give `LemmaBook` a `version` counter that `learn` bumps on every change, and have `placeLemmas` re-place all lemmas (and clear the chain cache) when the version differs. About 10 lines in solver.ts and engine.ts, plus a test in `scripts/test-solver.ts` that replays the splice scenario above.

### 2. Ladders are three encodings, not one concept (owner's suspicion confirmed)

- **Three encodings of Selinger's L_k.** `ladderPattern` (template.ts:77-81) builds the L_k triangle for ladders going right; `BEHIND` plus "the cells below it" (ladders.ts:46, 78-82) builds the same set for ladders going left, by columns; `Solver.ladderLinks` (solver.ts:687-719) rebuilds it a third time from `step`, `down` and `behind` vectors at link time. I checked by hand that rows 3 and 5 give the same 3 and 13 cells in all three, so today they agree, but nothing enforces it. If `needs` in ladders.ts and the column walk in solver.ts diverge, a ladder link claims a carrier that the escape's stored proof positions never covered, and the stored proofs would not catch it.
- **Three roles with no shared type.** A ladder is (a) a goal target in a creation template, written as goal alternatives with "clear" cells (template.ts:107-151, `bothGoals` relies on positional layout: `alternative[n]` is the ladder stone); (b) a link into an escape (`Pattern.ladder`, solver.ts:60); (c) implicitly, the "ladder back" of a switchback, which is not represented at all (see finding 3).
- **Name clash.** `ladderLinks` (solver.ts:249, the clear cells of a creation template's ladder goal, pattern name `'ladder'`) and `Solver.ladderLinks` (solver.ts:687, a ladder running into an escape, pattern name = the escape's id) are two different things with the same name. `scripts/test-solver.ts:54` tests `link.pattern === 'ladder'`, which only means the first.
- **Hard-coded threats.** `THREATS` (template.ts:84-88) copies the hexboards of edge template II, the ziggurat and IV1a instead of taking them from the library.
- **What a good model looks like.** One type `Ladder { row, stone, direction }` in ladders.ts, one function `ladderCells(row, direction)` for L_k and one `runCells(from, to)` for the empty columns, used by the escape proof positions, the escape link and the creation goals. Then the ladder rules are edges of a small graph over ladder states: an escape takes `L_k` to the edge; a creation template takes its stones to "the edge or `L_k`"; a switchback takes `L_k` to "the edge or `L_{k+2}` going back"; a foldback takes `L_k` to "the edge or `L_{k-2}` going back"; a bridge ladder is another ladder kind with its own step and its own L pattern. The chain finder would resolve a ladder state by walking the run to the first rule whose arrival matches, with a small depth bound and disjoint cells.
- **Theory gap to close before the code.** Composing these rules is not just plumbing. Selinger's escape definition covers Blue moves anywhere in the run because the ladder already exists (Blue to move). For "creation template, then run, then escape", Blue can play in the run before the ladder exists; whether Red always has an answer is exactly the owner's "proposed definition" in ladders-notes.md, which has no finite test yet. The README's 91 failed fixed compositions are consistent with this. The same question applies to switchback and foldback turns. So the order should be: prove the composition rule (or find a finite test), then add the link.
- **Commits.**
  1. Move L_k and the run geometry into ladders.ts as one function each, used by `ladderGoals`, `escapeOf` and `Solver.ladderLinks`; add a test that the three call sites yield the same cells for rows 2 to 5 both ways. Pure refactor.
  2. Rename `ladderLinks` (solver.ts:249) to `clearLinks` and its pattern name to `'ladder-goal'`, and the method to `escapeLinks`.
  3. Replace `THREATS` with lookups of `edge-ii`, `ziggurat` and IV1a's pattern from the library.
  4. (Research first) write down the composition rule for creation + escape and for turns in ladders-notes.md, with its proof obligation, before adding `Pattern` kinds `creation` and `turn`.

### 3. What the solver can use as a lemma, and what it cannot (owner's foldback suspicion confirmed, switchbacks are a workaround)

- **Measured.** Of the proven template, pivot and escape cards, `lemmaOf` (engine.ts:90-102) returns null for 31: the 25 ladder creation templates and 6 templates with several stones on one side (`edge-template-iv2r`, `king-a4-8`, `king-a4-11`, `king-a5-9`, `king-a5-24`, `king-a5-27`). Script: `/tmp/claude-0/s/872789366222/scratchpad/exp/excl.ts`.
- **Foldbacks.** None of the four catalogue foldbacks gets a card: they are numbered sequences, and `cardOf` drops numbered diagrams (cards.ts:220). The one written foldback is a `sequence` card. So no foldback has a proof, and none can be a lemma. Expressing one needs the escape-style proof positions of ladders.ts (a ladder arriving, Blue to move) with a creation-style ladder goal (template.ts `ladderGoals` with `←`) instead of `[[stone, EDGE]]`. Both pieces exist; they cannot be combined today because the escape setup and the goal builder live in different files with different conventions (finding 2).
- **Switchbacks.** The ten proven switchback templates are pivot cards. As links they go through `pivotLinks` (solver.ts:659-679), which joins A's group to the edge only if a stone on B joins A's group by touching or by one plain template, outside the pivot's cells. The switchback's real content, the ladder two rows higher running back, is not modelled; the link fires only when B happens to sit next to A's group. In the static-wins data they appear in 14 games (`switchback-template-3-to-5-3` 7, `-2-to-4-4` 5, `-2-to-4-2` 2) against 398 for the 5th row pivot (a). I checked the pivot link's soundness with a one-template join under the weak pivot goal: it holds, because Red can answer Blue's intrusions in the join template as if B were already red, and if B ends Blue, the pivot connects A.
- **Several stones on one side.** README says these are left out because "a pattern cannot say" the stones are one group. It can: `Pattern.grounded` already says "these stones must be in the edge's group" for escapes (solver.ts:62, 694). Generalising it to `sameGroup: Hex[][]` (each list must already be one red group) makes the 6 templates usable.
- **Commits.**
  1. Generalise `grounded` to `sameGroup` and let `lemmaOf` emit the 6 multi-stone templates; rerun `test-solver.ts` and `check-proofs.ts`.
  2. After finding 2's research step: a `turn` pattern kind (switchback and foldback), proven with escape-style arrivals and a ladder goal, resolved by the ladder graph. Keep the pivot reading of switchbacks until then.

### 4. A link kind is a bag of optional fields, stored in four collections with different coverage

- **What.** `Pattern` (solver.ts:37-63) and `Instance` (solver.ts:125-137) carry `pivot?`, `ladder?`, `grounded?`, `nearEdge?`, `helpers?`, `top?`; the kind is "which optional field is set". Every consumer filters by hand: solver.ts:389-391 splits patterns into instances, pivots and ladders; solver.ts:417 gives Walls those `!p.helpers?.length && !p.pivot && !p.ladder`; solver.ts:156 decides inland placement with `p.edge && !p.pivot && !p.ladder`; engine.ts:90-102 decides what may become a pattern.
- **Consequence: uneven coverage.** Templates are in a bitset index used by both `links` and the OR rule's `attachments` (solver.ts:632-652). Lemmas live in `lemmaInstances`, checked by a separate slow loop (solver.ts:556-559), and are absent from `attachments`, so a lemma can never be one side of an OR threat nor B's join in a pivot. Pivots and escapes are absent from `attachments` too, so no OR threat can use them. `CardEngine.completed` (engine.ts:291) reads `known.instances` only, so "Completed: X" never names a pivot, an escape or a lemma. None of these gaps is documented as a decision; they follow from where each kind happens to be stored.
- **Target.** A discriminated union `Pattern = Template | Pivot | Escape | Lemma` with `kind`, and one interface per kind for what the chain finder needs: `links(state, groups)` and `attachments(cell, state, groups)`. Lemmas are templates with `nearEdge`, so they can join the bitset index (re-indexed on the version bump of finding 1).
- **Commits.** (a) Add `kind` and switch the filters to it, no behaviour change. (b) Put lemmas in the bitset index and in `attachments`; rerun the golden test (counts will change only for known solvers, which do not search). (c) Optionally let `completed` read all link kinds.

### 5. The static evaluation has no public API, so callers re-derive it

- **What.** `Solver.expand` (solver.ts:842-896) is the heart of the solver: outcome if static, else mustplay and move order. It is private and returns `boolean | number[]`, so the reason for a static outcome is lost. Callers reconstruct it:
  - `connected(s) ? … : chain(s)` appears at solver.ts:884, engine.ts:547 and 564, pivots.ts:115, scripts/see-also.ts:38, scripts/explain-proofs.ts:247 and scripts/static-wins.ts:90, with three different answers for the connected case (`exposed(s)`, `reachedChain(s)`, or an empty carrier). They agree today only because the goals that have clear cells never reach the callers that use an empty carrier.
  - `scripts/see-also.ts:28-32` casts the solver to reach the private `expand`, `child` and `filled`.
  - Blue's mustplay is re-implemented in `engine.ts:550-555` (`settled`), `pivots.ts:109-126` and `scripts/static-wins.ts:86-100`.
- **Target.** Public `threat(state): Chain | null` (connected or chained, with exposed clear cells), public `threats(state)` and `blueMustplay(state)`, and `evaluate(state, toMove): Verdict` where `Verdict` says `connected | chain | redThreat | emptyBlueMustplay | cut | bridgeCut | wall | emptyRedMustplay | open(moves)` with its evidence. The search, `checkProof`, `explain-proofs.ts`, `see-also.ts`, `static-wins.ts` and the engine all read the same verdict.
- **Commits.** (a) Add `threat()` and replace the seven call sites. (b) Add `evaluate()`, implement `expand` on top of it, and drop the private-member cast in see-also.ts.

### 6. The "full" vs "known" split: three axes, and AND/OR rules rebuilt above the solver

- **What.** A known solver differs from a full one by its library (constructor), by `orRule = false`, which also turns off double links (solver.ts:386, 561), and by lemmas, assigned after construction through the public mutable `lemmas` field (engine.ts:231, 540). The known solver is never searched; it only answers `connected`, `chain` and threats.
- **The engine re-implements rules.** With the OR rule off in the solver, `CardEngine.settled` adds a restricted OR rule ("direct fork", engine.ts:551-552), and `statusOf` / `links2` (engine.ts:334-359) add an AND rule over a middle red group, two levels deep, each sub-goal with its own new `Solver`. `settledLink`, `splitPlan` and `learn`'s `cuts` do the same AND split again with full solvers. These are the chain finder's own AND and OR rules, parameterised by what the player has earned.
- **Target.** A `Rules` object passed to the solver: `{ library, or: 'off' | 'direct' | 'templates', doubles: boolean, lemmas: LemmaBook }`. The trainer's policy (only direct forks count, double links only as bridges) becomes values of that object, and `knownStatus` becomes a call to the chain finder plus the split explanation. The split modes in the trainer still need the engine to pick the middle group, but not to re-check connectivity.
- **Commits.** (a) Replace the `orRule` boolean and the `lemmas` field with a constructor `Rules` argument, no behaviour change. (b) Add `or: 'direct'` and remove the fork code in `settled`, checking with the defence-length measurements in README that the counts do not move.

### 7. Building solvers costs seconds, and the work is redone per goal

- **Measured** on this machine (`/tmp/claude-0/s/872789366222/scratchpad/exp/ctor.ts` and `prof.ts`): one `Solver` takes 0.1 s (ziggurat) to 0.7 s (Tom's move, 1,620 instances); one `CardEngine` takes 0.2 s to 1.7 s. For V2g, after warm-up: `allPatterns()` 62 ms, `placePatterns` 147 ms, `Walls` 153 ms.
- **Why.** `allPatterns()` (engine.ts:87) reparses every card's hexboard on every call and is called for `full`, `anyStone`, `allStones` and every `fullSolver(goal)` (engine.ts:216-231, 529-533). Placement depends only on the region and the library, not on the goal, yet each goal gets a new `Solver` with a new placement: `learn` → `shrink` → `fullSolver([ends])` per cut, `splitPlan`, `settledLink`, and `PivotChecker` builds three solvers on one region (pivots.ts:43-45). Only `Walls` depends on the goal (its stone).
- **Target.** Memoise `allPatterns()`. Split `Solver` into a `PlacedLibrary` (instances, bitsets, `byStone`, `byCell`, pivots, escapes), cached per region and library, and the goal-specific part (alternatives, walls per stone, transposition table, caches).
- **Commits.** (a) Memoise `allPatterns` (3 lines). (b) Extract `PlacedLibrary` and cache it in `CardEngine`. Measure the worker's `open` and `learn` before and after with `bench-solver.ts`.

### 8. The proof checker trusts the same pruning as the search

- **What.** `checkProof` (solver.ts:808-823) lets the loser try only "every move the static mustplay leaves open", via the same `expand`. So `check-proofs.ts` re-verifies the search's moves but not the mustplay, the walls, the bridge cut or the ladder link carriers; a bug there would pass both. Only `test-solver.ts`'s minimax on positions up to 12 empty cells is independent.
- **Target.** Shrink the trusted base: in `checkProof`, let the loser try every empty cell, and accept a move outside the stored proof only if the resulting position is a static win for the winner (`evaluate` gives `chain` or `redThreat` for Red; `cut`, `bridgeCut` or `wall` for Blue). The trusted base is then the link rules and the static cuts, not the mustplay.
- **Commit.** One change in `checkProof`; expect `check-proofs.ts` to be several times slower than its 100 s, which is fine offline.

### 9. Goals are encoded in signed integers and positions in arrays

- **What.** `Goal = number[][]` with `EDGE = -1` and `clear(i) = -2 - i` (solver.ts:27-34). `alternativeOf` decodes it inside the solver, but `engine.ts:602` decodes it again by hand, `bothGoals` (template.ts:141-151) relies on "the stones, then the ladder stone at index n, then the clear cells", and `goalOf` dedupes by sorting the encoded numbers (template.ts:172).
- **Target.** `Goal = { nodes: number[]; clear: number[] }[]`, the type `Alternative` already used inside the solver (solver.ts:230). It is plain data, so the worker RPC (`focus(link: Goal)`) still works.
- **Commit.** Type change and the five construction sites (template.ts, engine.ts setupOf and links2, ladders.ts arrivals, pivots.ts).

### 10. Library building is scattered and misnamed

- **What.** The code that turns cards into solver patterns is in template.ts (`patternOf`), engine.ts (`lemmaOf`, `patternsOf`, `allPatterns`, `choiceOf`, `patternOfLemma`), ladders.ts (`escapeOf(...).pattern`) and cards.ts (`PROVEN`, `PROVEN_OFFLINE`, `SILENT_ESCAPES`, `problemById`). `lemmaOf(card)` returns a library pattern, while `Lemma` (engine.ts:166) means a connection the player proved: two meanings of one word in one file. Every script that needs the library imports the trainer's `engine.ts` (and through it cards and the catalogue).
- **Target.** A `library.ts` with `patternOfCard(card)` (renamed from `lemmaOf`), `fullLibrary()` (memoised) and `knownLibrary(ids)`.
- **Commit.** Move and rename, no behaviour change.

### 11. Dead and misplaced code

- `Solver.winningMoves` (solver.ts:1053-1064) has no caller. `Solver.redWins` without a budget is only used by it and by `tryRedWins`; it could become private.
- `pivots.ts` is an offline research checker used only by `scripts/check-pivots.ts`, and it duplicates `OutOfBudget` (pivots.ts:31). It belongs under `ui/scripts/` (same for any other module the trainer bundle does not import).
- `Region.topRow` and `Region.top` (solver.ts:81-94), the half-turn placement (solver.ts:139-140, 161-164) and `Solver.side` (solver.ts:529-531) exist only for `scripts/static-wins.ts`'s whole-board run. That is a reasonable feature, but it threads through the hot path of the trainer's solver; if it grows, a "two-edge region" subclass or a region option documented in one place would keep it contained.
- **Commit.** Delete `winningMoves`; move pivots.ts to scripts/.

## What a good architecture would look like

- **`region.ts`:** `Region`, red groups, cut and bridge-cut tests.
- **`goal.ts`:** the `Goal` type (finding 9).
- **`library.ts`:** the `Pattern` union (template, pivot, escape, later creation and turn), built from cards, memoised; `PlacedLibrary` per region.
- **`ladders.ts`:** the ladder state, L_k cells, run cells, escape proof positions, and the ladder-resolution graph.
- **`rules.ts`:** the virtual-connection calculus: links of each kind, the AND rule (`linkPath`), the OR rule with its policy, threats, Blue's and Red's mustplay, and `evaluate()` with evidence.
- **`walls.ts`:** Blue's side, as today.
- **`search.ts`:** the proof-number search over `rules.ts`, with the transposition table and budget, and `proofOf`.
- **`check.ts`:** `checkProof` with the smaller trusted base.
- **`engine.ts`:** trainer policy only: which `Rules` count as known, lemma learning, splits for display.

## Order of the small steps

1. Fix the lemma bookkeeping (finding 1).
2. Memoise `allPatterns`, delete `winningMoves`, move pivots.ts to scripts (findings 7a, 11).
3. Add `threat()` and replace the seven call sites (finding 5a).
4. Add `kind` to `Pattern` (finding 4a), then move library code to library.ts (finding 10).
5. One L_k and run geometry in ladders.ts, rename the two `ladderLinks` (finding 2, commits 1-3).
6. `Goal` as objects (finding 9).
7. `PlacedLibrary` cache (finding 7b), then `Rules` object (finding 6a).
8. Lemmas in the bitset index and OR attachments (finding 4b); `sameGroup` for multi-stone templates (finding 3.1).
9. `evaluate()` and the stricter `checkProof` (findings 5b, 8).
10. Research, then ladder creation and turn links (findings 2.4 and 3.2).

Each of steps 1 to 9 should keep `scripts/test-solver.ts` and `scripts/check-proofs.ts` passing, and steps 2 to 7 should leave `solver-golden.json` unchanged (they do not change what the solver knows).

## Memory

No memory note bore on this task.
