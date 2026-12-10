# Judge report: the theory behind the solver's "at a distance" reasoning

Scope: `ui/src/templates/` (README sections on the solver, "Ladder creation templates", "Ladders and 3-terminal positions"; `ladders-notes.md`, `ladders.ts`, `pivots.ts`, and the ladder, pivot, switchback and foldback parts of `solver.ts`, `template.ts`, `walls.ts`, `engine.ts`, `cards.ts`). Primary source: Peter Selinger's "Theory of ladder escapes" on HexWiki (raw text fetched today), plus HexWiki "Theorems about templates", "Ladder creation template", "Switchback", "Foldback", "Bridge ladder". Experiments were run with scratch scripts against the repository's own solver (read-only; scripts under `/tmp/claude-0/s/872789366222/scratchpad/exp/`).

## Summary verdict

**What is solid.** Every distance lemma the solver actually uses is sound. The one distance lemma it uses, "a ladder of any length runs into a proven escape" (`Solver.ladderLinks`), rests on true theorems: Selinger's Theorem 1 (2nd row), an argument of the author's own for the 3rd row (I checked it and it is correct), Selinger's Theorem 8 (4th row) and Theorem 9 (5th row). The pivot link is sound with the trainer's weak pivot goal. I found no case where the solver claims a connection that does not exist.

**What is wrong or weak.**

1. **The escape convention is off by one column.** Selinger's `+` column is where the ladder stone itself stands. `ladders.ts` puts the ladder stone one column before the `+` column, so every escape is proven, and used, as Selinger's `1+P` (P with one more empty column in front). This is sound but under-claims everywhere: the solver never recognises the escape when the ladder has reached it (Selinger's distance 0). For 21 of the 57 proven escapes the chain finder then sees no connection at all, though one exists. The same mistake also explains the "spare cells" the minimality proofs report for escapes, and it puts the ladder one column too far back in the defence exercises.
2. **The 5th row test is stricter than Theorem 9.** For its lower-row positions, the code makes the in-between columns only as high as the lower ladder, and it also makes the `+` cells above that row Blue's. Theorem 9 asks for neither. Its "theorem 11 does not help" conclusion for escapes 6 and 7 comes from this, and those two escapes end up as links for short ladders only (`SHORT`). Selinger lists both as full 5th row escapes, and I confirmed with the solver that both pass Theorem 11 (finding 5).
3. **An escape only serves ladders on its own row.** Selinger's Lemma 3 and Lemma 7, and the reduced patterns his theorems use (`↑+P`), mean that a 4th row escape also escapes 3rd row ladders from some distance on, and so on down. The solver does not use any of this.
4. **Every other distance concept is not a lemma at all, or not a usable one.** Ladder creation templates are cards but not links. Switchbacks are pivots fixed at one distance, and the "ladder back" that gives them their value is not modelled, so they almost never fire. Foldbacks have no definition. Bridge ladders do not exist in the code, and they are a two-edge (corner) phenomenon anyway. Parallel ladders are not implemented.

**The owner's impressions, checked.**

- "Not sure the theory and implementation are well thought out": half right. The core escape theory is thought out and sound, and the README is honest about what it proves. But it was rebuilt next to Selinger's page rather than on it. The column convention and the 5th row positions diverge from the theorems they cite, and the composition questions (creation template plus escape, switchback plus ladder back) were never posed.
- "Bridge ladders are not implemented": true. They are the lowest priority of the missing concepts (section 2.8).
- "Foldbacks have no rigorous definition and can't be used by the solver like switchbacks": the first half is true. The second half is too generous to switchbacks: the solver cannot really use switchbacks either. Section 3 gives one definition that covers both.

## 1. Notation

- **Row k:** the row at distance k from Red's edge (row 1 touches it). **Column:** a HexWiki letter column, the line of cells that `ladders.ts` calls a column (`step` moves along a row, `down` moves down within a column).
- **L_k:** Selinger's ladder pattern: a red ladder stone on row k, Blue to move, and these cells empty: 1 on row 2; a triangle of 3 on row 3; of 6 on row 4; on row 5, a triangle of 10 plus 3 cells to its left (13 in all). The stone's connection upward is assumed.
- **P:** a candidate escape: a pattern open on the left, whose `+` cells (a column of height h ≥ k) mark where it is glued.
- **n + P:** P with n empty columns of height h added in front, its `+` column moved n columns left. **↑ + P:** P with its topmost `+` cell removed (that cell becomes Blue's).
- **L_j + Q:** the position where L_j's stone stands on Q's `+` column. In Selinger's own example (Theorem 1 section) the ladder stone "1" sits on the top `+` cell.
- **Escape:** P is a row k escape if L_k + n + P is a VC (virtual connection: Red connects with Blue to move) for every n ≥ 0.
- **SC:** semi-connection, Red connects with Red to move.

## 2. Each distance concept: statement, truth, implementation

### 2.1 Escapes and the ladder link (`ladders.ts`, `Solver.ladderLinks`)

**Statement the code relies on.** If a red stone S on row k has its L_k cells empty, the m columns ahead of it on rows 1..k are empty, and a proven escape instance follows, then S's group is virtually connected to the edge. The carrier is those cells plus the escape's carrier. With `reach = Infinity` this holds for any m.

**Is it a theorem?** Yes, for the escapes as the code proves them. The definition quantifies over all n, and monotonicity (a red stone is never worse for Red than an empty cell) lets a real position with more red cells, or Blue stones outside the carrier, inherit the VC. The finite tests:

- Row 2: Theorem 1 (the n = 0 test suffices). The code tests one position. Sound.
- Row 3: the code tests three positions: an L_3 stone at its distances 0 and 1, and a dropped 2nd row ladder (2nd row stones in the two columns behind, 3rd row above them empty). The comment proves "all lengths" by its own induction instead of citing Theorem 5. I checked the induction. Blue's three triangle moves are block, drop ahead and drop behind; the two drops reduce to the same forced 2nd row ladder, which reaches the third position; any other Blue move lets Red play the block cell with edge template II inside the triangle. It is correct. By Theorem 5 the third position is redundant (two positions suffice), but it costs only proof time.
- Row 4: Theorem 8 (distances 0 to 6, necessary and sufficient). The code tests exactly those 7. Sound.
- Row 5: Theorem 9. Sound but stricter than the theorem (finding 5). Escapes 6 and 7 are kept as links up to distance 2 only, which is sound.

`scripts/test-solver.ts` also cross-checks ladder links of up to 3 columns against a plain minimax search, and the minimax does not use escape links. Good.

**Finding 1: the column convention is off by one.** Selinger glues L_k + P by putting "the ladder or rightmost column of vacant hexes onto the hexes marked +". His worked example has the ladder stone on the top `+` cell. The catalogue escapes are copied from his page with his `+` cells. `escapeOf` instead sets `stone = add(plus.find(h => h.r === row)!, 1, step)`, one column before the `+` column, and puts the `+` cells into the carrier as empty cells. So what the code proves and uses is Selinger's `1+P`, never P. The README and the `ladders.ts` header state the wrong reading ("`+` marks the column a ladder enters", "the ladder stone sits on row k in the previous column").

Consequences:

- **Under-claim in the solver.** If the ladder stone stands on the `+` column, which happens every time a ladder is pushed all the way, `ladderLinks` finds the cell behind the stone, which is red, and the cells under it, which hold Blue's block. So it rejects the link. I checked all 57 proven escapes at Selinger's distance 0, with the solver's search at 100,000 positions: every one is a VC, as Selinger says. With the full library, the chain finder recognises the ladder at distances 1 and 2 for every proven escape, and at distance 0 for none of them. For 21 escapes it finds no other chain either (2nd row 8, 10, 11, 12; 3rd row 5, 6, 7, 8, 12, 16; 4th row 3, 4, 5, 8, 9, 13, 14, 15; 5th row 2, 3, 5). For the other 37 it finds some other template that happens to cover that position. Outputs: `exp/n0.txt`, `exp/chain.txt`.
- **The "spare cells" in the minimality findings are very likely an artefact of this.** In 4th row escape 10, the four "spare" `+` cells are, in Selinger's convention, the ladder stone's own column, so their being spare is the convention mismatch made visible. Selinger states all his examples are minimal under his definition. The other two cases (3rd row escapes 6 and 18) I did not re-run.
- **The trainer teaches the wrong geometry.** The escape defence exercise and its prose put the ladder stone "in the column before the + cells", one column further back than HexWiki's diagram means. That is a harder, valid exercise, but the card's note and the diagram then disagree with the source.

**Finding 2: the ladder stone must have a cell of the region behind it.** In `ladderLinks`, `behind.forEach((count, b) => cells.push(...column(at(hexes[stone], b + 1, step), row - count)))` anchors each column behind the stone at its row-k cell. If that cell is outside the region, `at` returns -1 and the link is refused, even though that cell is never required. In a game the cell exists, so this only matters in puzzle regions that end just behind the ladder stone. It is a minor under-claim; I hit it while building test positions.

**Finding 3: same-row only.** An escape instance is placed only as an escape for ladders on its own row. Selinger's Lemma 3 says any 3rd row escape escapes 2nd row ladders from distance 2 on. His Lemma 7 says any 4th row escape escapes 3rd row ladders from distance 3 on. His Theorem 9 proof notes that ↑+P, ↑+↑+P and ↑+↑+↑+P escape 4th, 3rd and 2nd row ladders. Selinger also lists, for each 5th row example, from which distance it escapes each lower row. A ladder on the 2nd row heading for a 4th row escape gets no link today.

**Finding 4: Blue's walls ignore ladders and pivots** (`walls.ts` takes `!p.pivot && !p.ladder`). That only weakens Red's mustplay pruning. It is sound, noted for completeness.

**Finding 5: the 5th row test is stricter than Theorem 9.** Theorem 9 asks for L5+P, L5+1+P, L5+2+P, L4+↑+P, L4+↑+1+P, L3+↑+↑+P and L2+↑+↑+↑+P. In `escapeOf` (`positions.push(...[[4, 0], [4, 1], [3, 0], [2, 0]]...)`), the code's version of each lower-row position differs from the theorem in two ways, both of which help Blue:

- `needs(m, k)` builds the in-between columns with height k, the lower ladder's row. In Theorem 9 they come from the shift, so they are as high as the escape's boundary, which is 5.
- `blue: plus.filter(h => h.r > k)` makes the escape's `+` cells above the lower ladder's row Blue's. Under the code's own convention (its escape is `1+P`, whose `+` column is the code's column 0), those cells are part of the escape's carrier, so Theorem 9 does not remove them.

So the positions are sound but stronger than needed. The README's "starting the dropped ladders further back (theorem 11) does not change a 2nd row ladder" cannot be a test of Theorem 11 if it was run on positions built like `escapeOf`'s, which keep those Blue cells. In Theorem 11 the shifted columns are full height and empty. The code of that trial is gone, so this is an inference. Selinger's page lists escape 6 as escaping 2nd row ladders "at distance 1 or greater" and escape 7 "at distance 2 or greater", both proven by Theorem 11.

**Experiment.** I built Theorem 11's positions literally, in Selinger's convention, and solved them with the solver's own search (200,000 positions, template library without ladder links). Output: `exp/t6.txt`, `exp/t7.txt`.

- **Escape 6, shift 1:** L5+0 to L5+3, L4+↑+1, L4+↑+2, L3+↑+↑+1 and L2+↑+↑+↑+1 are all VCs. L2+↑+↑+↑+0 is not, as Selinger says ("2nd row ladders at distance 1 or greater").
- **Escape 7, shift 2:** L5+0 to L5+4, L4+↑+2, L4+↑+3, L3+↑+↑+2 and L2+↑+↑+↑+2 are all VCs. L2+↑+↑+↑+0 and +1 are not, again as Selinger says.

By Theorem 11, both are 5th row escapes at every distance. The `SHORT` set therefore wrongly limits them to ladders starting at most 2 columns before (3 in Selinger's count). The solver's Theorem 11 positions took 1 to 200 seconds each, so this fits in `prove-catalogue`'s offline budget. Escape 8 is still open (the solver's search at distance 1 ran out of budget at 100,000 positions).

### 2.2 Ladder creation templates (`template.ts` `ladderGoals`, `bothGoals`)

**Statement.** With Blue to move, Red forces either a connection or an instance of L_k whose stone is joined to the terminals and sits on, or just before, the arrowed column. The L_k cells must be "clear" (not Blue's). There are also three special cases: the one-push-outside variant, the two-sided shading rules, and the "both ladders" goal.

**Truth.** This is HexWiki's own definition ("connect, or failing that, get the indicated ladder"). As a static statement it is exactly what the solver proves, and it is sound. The variants are sound too: a stone on the arrowed cell is the same L_k one push later, and the clear cells model the triangle correctly.

**What is unproven, and what I proved.** The useful property is composition: T + n + P is a VC for every escape P and every n. In this formula, T is the creation template and P an escape for its row. Composition does not follow from the static definition. During the creation fight Blue may play in the corridor or in P, and if Red answers inside T, Blue then gets the ladder position with Blue to move and a damaged corridor. A sufficient condition that the solver can check:

- **Pass-robust creation.** Red has a strategy in T against a Blue who may also "pass" (play outside T) any number of times, such that the end is a connection inside T, or an L_k position reached with no Blue pass so far.
- **Composition theorem.** If T is pass-robust for L_k, then T + n + P is a VC for every escape P and every n ≥ 0.
- **Proof.** Red answers Blue's moves in T with the pass-robust strategy, and treats each Blue move in the corridor or P as a pass, answering it inside T. If Blue ever played outside T, the strategy ends in a connection inside T. Otherwise it ends in L_k with Blue to move and the corridor and P untouched, which is a VC by the escape definition. Cells of T outside the L_k triangle do not matter, by monotonicity.
- **Check.** I added D dummy cells, where D is the number of empty cells plus 1 (so Blue never runs out of passes), and made them clear cells of every ladder alternative. A Blue stone on any dummy then kills the ladder outcomes. The solver's dead-cell filling already skips clear cells, and the mustplay already counts open clear cells as part of a threat's area, so the machinery needed no change. As a sanity check, with the connection alternative removed, the check fails as it should (2nd row (b), 3rd row (c), 4th row (c)).
- **Result.** All 25 proven creation templates are pass-robust, on every side, at 200,000 positions: rows 2 to 6, plus the four ziggurat and III1b ladder templates (`exp/creation.txt`). Each check took seconds. One caveat for building links on this: the variant "one push outside the diagram" lets its goal count cells beyond the arrowed column as empty. So the composite's corridor must start at the most advanced column any goal alternative uses, and the escape's distance must be counted from there.

So creation templates can soundly become links ("T, then a ladder, then an escape"), which the README's open item asks for. Today they are not links (`lemmaOf` excludes templates with arrows), so no unsoundness exists.

**Smaller remarks.**

- The 4th row (e) failure and the 6th row (c) budget overrun are as documented.
- The "Blue chooses the side" case in `ladders-notes.md` has no implementation. That is fine, since HexWiki has no diagram convention for it.
- The proposed definition in `ladders-notes.md` (T + n + P a VC for every escape P and n ≥ 0) is the right one. Pass-robustness is the finite test the notes ask for, though it is only sufficient, not necessary.

### 2.3 Pivots as links (`Solver.pivotLinks`, `pivots.ts`)

**Statement.** If pivot (A, B) is proven with the weak goal (Blue first; A connects, or B is played and connected), and a Red stone on B would join A's group by touching it or by one template J whose carrier avoids the pivot's, then A's group is virtually connected to the edge. The carrier is the pivot's plus J's.

**Truth.** Sound, and the weak goal is all this use needs. Red answers Blue's moves in J's carrier with J's strategy for "B red", which never plays on B and never leaves J's carrier. So "B red implies B joins A's group" holds throughout, and the pivot provides "A connects, or B red and connected". Demer and Selinger's stronger pivoting (Def. 6.1) matters for the pivot exercise's pedagogy, not for this link. `pivots.ts` checks it directly.

**Under-claims.**

- The join is only by touching or one template. The README already notes that the OR rule and chains would help.
- If B is already red but in another group, the link is skipped.

### 2.4 Switchbacks

**Selinger's definition.** A 2-to-4 switchback P satisfies, for every n, the switchback condition on L2 + ↑ + ↑ + n + P: the ladder stone connects, or Red occupies the switchback cell "a" with a stone connected to the edge without using the gap cells "b" or anything to their left. Here "a" is two columns ahead of the ladder stone on row 4, and the gap cells are the column between, rows 3 and 4. Theorem 12 says testing n = 0 suffices; Theorem 13 says n = 0 and 1 for 3-to-5 switchbacks. The definition does not claim a connection: "even if the switchback doesn't connect, Red has just created a parallel edge".

**What the trainer proves.** The catalogue diagrams are L2 + ↑ + ↑ + 1 + P (the README's "A in a column added before the + column", the same off-by-one as finding 1). B is "the + column's cell two rows above the ladder", which is one column before Selinger's "a": it is the upper gap cell. The goal is the plain pivot goal, with no gap condition. So:

- **The statement is a sound pivot, but not Selinger's switchback.** B, one column to the right of A on row 4, is a bridge away from A. Selinger's condition implies the trainer's, after Blue's forced block in the lower gap cell and Red's reply on B, but not the other way round. The switchback card teaches a cell that HexWiki's diagrams do not mark.
- **It is proven at one distance only.** The solver uses it only when the ladder stone is exactly on A. Theorems 12 and 13 would give every distance, but the trainer's goal is not the switchback condition, so they do not apply as is.
- **It almost never works as a link.** Its value is the ladder back: Red's 4th row stones run left over the 2nd row stones, which are connected to the top, and Blue blocks on row 3. The pivot link can join B to A's group only by touching or one template outside the pivot's carrier. In a real switchback the only outside cell next to both B and A's group is the row 3 cell above the previous ladder stone. One cell is not a virtual connection, so the link fails, unless that cell is already red. `data/static-wins.json` records switchback pivots in 14 of 16,933 static-win proofs (switchbacks 2-to-4 (2) and (4), and 3-to-5 (3)). Ladder escapes appear about 1,700 times, and the 5th row pivot (a) 398 times.

### 2.5 Foldbacks

There is no definition: catalogue entries only, one written `sequence` card (`foldback-c4`) whose line nothing checks, and no link. The owner's impression is right. Section 3 gives a definition of the same shape as Selinger's switchback.

### 2.6 Bridge ladders

Not implemented. HexWiki defines a bridge ladder only as a move sequence. Its outcome depends on a Blue edge or acute corner ("whichever player is closer to the long diagonal wins"). Along Red's edge alone, Red's bridges reach row 1 and Red wins, so there is nothing to lemmatise in the one-edge regions the trainer and the template proofs use. A bridge ladder lemma only makes sense with two-edge regions (corners). The solver has none ("Corner templates are dropped"), except implicitly on the whole board in `static-wins.ts`. Low priority, and not part of the ladder-escape theory.

### 2.7 Parallel ladders

Not implemented (README: "need two ladder stones advancing together and an 'either one' goal"). Selinger defines them with Red to move, so they are SC (semi-connection) objects, not VCs. His Theorem 17 is a finite necessary and sufficient test for 2-4 parallel escapes (distances 0, 1, 2). Theorem 18 says every 2-to-4 switchback is a 2-4 parallel escape, and Theorem 19 gives a sufficient test for 3-5 parallel escapes. Tom's move is the classic example.

### 2.8 Rows 6 and up

`template.ts` says "There is no ladder above the 5th row". This matches Selinger (the 2nd-to-6th switchback trick defeats the usual notion), so the restriction is right.

## 3. A unified framework

One idea covers every concept above: **a ladder interface and lemmas that consume or produce one.**

**Ladder interface.** I = (E, k, d, X): an edge E, a row k relative to E, a direction d, a column X. E can be Red's real edge, the top edge (whole board), or an inland edge: a straight row of red stones of one group. The solver already places edge templates inland against such a row (`inland` in `solver.ts`). L_k(I) is Selinger's pattern at X. The corridor C(I, n) is the n columns ahead, of height h. Everything is placed with `EDGE_SYMMETRIES` along E, as now.

**Lemma kinds.** Each kind has a precise statement, a finite certificate, and a typed outcome.

- **Escape** P for (k, n0): L_k + ↑^(h−k) + n + P is a VC for every n ≥ n0. Certificate: Theorem 1 / 5 / 8 / 9-or-11, applied to n0 + (↑^(h−k) + P). Outcome: VC link (stone's group to E) over the L_k cells, the corridor and P. One catalogue escape yields one such lemma per lower row j ≤ k, with its own n0(j). Lemma 3 and Lemma 7 bound n0(j) from above; the search gives the exact value.
- **Creation template** T yielding L_k(I) or a connection. Certificate: pass-robust proof (section 2.2). Outcome: composed with an escape lemma for I, a VC link from T's stones to E.
- **Transformer** (switchback, foldback) P: an incoming L_k(I) at any distance n ≥ n0 gives a connection, or an outgoing L_k'(I') with its required cells and outgoing corridor empty and untouched. Certificate: Theorem 12/13-style finite tests, plus pass-robustness with respect to the outgoing corridor. For a 2nd row incoming ladder Blue has no free tempo during the ladder itself, which is why Selinger's proofs work there. Composition: transformer + outgoing corridor + escape for I' is an escape for I.
  - **Switchback 2-to-4:** I' = (E' = the incoming ladder's row-2 line, which belongs to the top group; the outgoing ladder stone belongs to the bottom group; row 2 relative to E'; direction reversed). Joining the two groups is the connection. Its "escape" is wherever the top group rises across rows 3-4 behind the ladder's start. That is a property of the position, found by the same corridor walk.
  - **Foldback k to k−2:** I' = (E, k−2, reversed), with the outgoing ladder stone in the incoming group. Its corridor is the space under the old ladder, which L_k does not guarantee, so the walk must check it.
- **Pivot** (A, B): outcome "A connected, or B red and connected", joined by any VC from B to A's group with a disjoint carrier: a template, a chain, an OR-rule pair, or a ladder link (which covers switchbacks with a real ladder back).
- **Parallel ladder escape:** SC outcome (Theorem 17/19). SC lemmas feed an OR rule over lemmas: two SCs between the same groups with disjoint carriers make a VC. That is Anshelevich's H-search algebra, of which the solver already implements the single-cell-threat special case.

**Solver interface.** Everything becomes a `Link` (groups, carrier) for `linkPath`, or a threat area for the mustplay. A new corridor walker generalises `ladderLinks`. From a red stone with L_k cells empty, it walks columns while they are empty. On an escape it emits the link. On a transformer it continues on I' to a bounded depth (say 2). On a Blue stone or the region's border it stops. Its carrier is the union of what it walked through. Soundness is by induction on the chain of lemmas, each step being one of the composition theorems above.

## 4. What it would take, in order

Each step stands alone and can be measured with the existing scripts (`prove-catalogue`, `check-proofs`, `test-solver`, `static-wins`).

1. **Fix the escape convention (small, high value).** Put the ladder stone on the `+` column in `escapeOf`. Prove rows 2-4 with Theorems 1, 5 and 8 on P itself. For row 5, build Theorem 9 and Theorem 11 positions literally: in-between columns of the escape's height, no extra Blue `+` cells. Let `ladderLinks` start at distance 0. Re-prove the escapes; the minimality "spare cells" should disappear and `SHORT` may disappear (finding 5). Update the defence exercise placement and the README and `ladders.ts` prose. Add the distance-0 positions to `test-solver.ts` as regressions.
2. **Lower-row use of every escape.** For each escape and each j < k, search the smallest n0(j) at which the Theorem 1/5/8 test passes on n0 + ↑^(k−j) + P (capped at, say, 4). Store it with the pattern, and let `ladderLinks` accept row-j ladders from distance n0(j). This needs no new theory.
3. **Creation templates as links.** Add the dummy-pass check to `prove-catalogue` and keep the templates that pass. In the walker, start a ladder at T's arrowed column. This gives "template, ladder, escape" links, the README's first open item under ladders.
4. **Inland ladders.** Let ladder links be placed against an inland edge (a row of red stones, as `inland` does for templates). Let pivot joins use any chain (the OR rule, or ladder links). That makes switchbacks useful: B joins A's group through a ladder back.
5. **Switchbacks per Selinger.** Re-encode the switchback cards with the switchback condition ("a", the gap cells, the ladder stone on the `+` column), certify them with Theorem 12/13, and treat them as transformers. Then add foldbacks with the definition of section 3, certified the same way (an analogue of Theorem 12 has to be proven or tested per row pair; until then, finite n per template, like `SHORT`).
6. **Parallel ladders and SC lemmas.** Use Theorem 17 for the 2-4 parallel escapes in the catalogue, and an OR rule over SC lemmas.
7. **Bridge ladders,** only once regions with two edges (corners) exist.

## 5. Other things noticed

- **`*` cells in escape diagrams.** The catalogue meaning says "Cells marked * are outside the pattern". In the 5th row escape 6 and 8 diagrams, the `*` labels sit on invisible or nonexistent cells (for example `d1`, `d2` on a 3-column board), so they change nothing. It is worth a lint so that a visible `*` cell never silently enters a carrier.
- **3rd row escape 17 is missing from `proved.json`.** The README says "All 21 hold", but `proved.json` and `data/proofs/` have no entry for it, probably because its diagram exceeds `MAX_EMPTY`. In Selinger's convention it is a VC at distances 0 and 1 (`exp/n0.txt`), which by Theorem 5 makes it a valid escape.
- **Proof budget.** Escapes are proven at `MINIMALITY_BUDGET` (200,000 positions) while being used as lemmas in the trainer. That is fine, but `proved.json` mixes trainer-budget and larger-budget proofs for escapes without saying so in the file.
- **README claim to fix.** "On the 4th and 5th rows Blue can drop the ladder on any row below the block. Selinger's theorems 8 and 9 reduce..." is right. "Starting the dropped ladders further back (theorem 11) does not change a 2nd row ladder" is contradicted by the Theorem 11 experiment in finding 5.

## 6. Experiments run

Scripts in `/tmp/claude-0/s/872789366222/scratchpad/exp/`, bundled with the repository's esbuild and importing the repository's solver unchanged.

- `selinger.ts` builds Selinger's L_j + ↑^(k−j) + n + P exactly, with the ladder stone on the `+` column, everything else Blue, and the `↓` stones grounded by `escapeOf`'s paths. Its modes:
  - `n0`: VC at distances 0 and 1 (`n0.txt`).
  - `chain`: what the chain finder sees at distances 0, 1 and 2 (`chain.txt`).
  - `thm11`: the Theorem 9 and Theorem 11 positions for 5th row escapes (`t6.txt`, `t7.txt`).
- `creation.ts`: the pass-robust check of ladder creation templates (`creation.txt`). `creation_sanity.ts`: the same check without the connection alternative, to show the dummy mechanism bites.
