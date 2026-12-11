# Judge report: soundness of the template solver

Scope: `ui/src/templates/solver.ts`, `walls.ts`, `ladders.ts`, `engine.ts` (the trainer's judgements),
`template.ts` (goals), and the scripts that check them. All experiments ran read-only from
`/tmp/claude-0/s/872789366222/scratchpad/fuzz/` (scripts `fuzz1.ts` to `fuzz4.ts`, `patterns.ts`,
`ladderlong.ts`, `inferior.ts`, `lemma.ts`, `probe*.ts`, bundled with the repository's esbuild and
run with node). The machine was shared with other judges, so runs were smaller than planned.

## Verdict

I found **no position where the solver claims Red connects and Red does not**, and none where it
misses a win, in roughly 40,000 independent comparisons covering every static rule the owner
listed. The owner's impression ("plenty of soundness bugs") is not supported by what I ran. What I
did find are structural gaps in how soundness is *checked* (findings 1 and 2), one goal-semantics
point worth a decision (finding 3), and two unconfirmed suspicions (findings 4 and 5).

## What was run (all confirmed by execution, 0 disagreements)

The reference everywhere is an independent minimax that I wrote (`common.ts`): it knows no
templates, uses only `region.graph` connectivity, and ends the game as soon as Red reaches a goal
alternative. For ladder goals I used the same semantics as `scripts/test-solver.ts` (see finding 2).

- **Random regions vs minimax** (`fuzz3.ts`, seeds 21 to 23): random connected regions of 12 to 27
  cells with an edge, up to 12 empty cells, goals "stone to edge", "two stones and edge" and the
  pivot shape "A or B to edge", full solver and OR-rule-off solver. Per position it checks:
  `redWins` for both movers; `chain()` non-null implies Red wins with Blue to move;
  `bridgeCut()`/`blueChain()` (walls) non-null implies Blue wins with Red to move; `fillDead` does
  not change the value; and when the mover wins, `expand`'s mustplay list keeps at least one winning
  move (Blue's and Red's mustplay). 16,000 checks, 0 bad. `fuzz1.ts` (smaller regions, also
  edgeless goals) ran partially with no disagreement.
- **Catalogue diagrams vs minimax** (`fuzz2.ts`): every template, pivot, puzzle and escape
  defence position in `CARDS` and the catalogue (unproven entries included), random stones added
  down to 10 empty cells, both solvers, same static checks. 13,360 checks, 0 bad.
- **Every library pattern, independently** (`patterns.ts`): each of the 199 patterns of
  `allPatterns()` with at most 13 carrier cells (117 of them) is valid by pure minimax, and every
  edge template is also valid **inland** in all 12 symmetries with a red wall standing for the edge,
  as `inland()` (solver.ts:146) places it. 432 checks, 0 bad. The solver's chain finder also finds
  each inland placement. 82 larger patterns were not checked this way.
- **Medium positions vs a pattern-free exact search** (`fuzz4.ts`, seeds 31 and 32): regions of
  22 to 40 cells, up to 16 empty cells, full solver against `new Solver(region, goal, [], false)`
  (exact search with no templates, OR rule, pivots or ladders). 3,000 checks, 0 bad, 158 positions
  whose chain used a link other than bridge, edge template II, double link or OR rule.
- **Long ladders into escapes** (`ladderlong.ts`): for 2nd and 3rd row escapes, a ladder stone 2 to
  5 columns before the escape, the columns behind it Blue except the cells `BEHIND` requires
  (stricter than `test-solver.ts`, which stops at 3 columns and leaves more cells empty), random
  stones added; whenever the chain uses the escape's ladder link, an exact search without ladder
  patterns must agree. All 9 proven 2nd row escapes and 21 proven 3rd row escapes: 168 positions joined by
  a ladder link, 0 bad, 0 undecided. 4th and 5th row ladders (Selinger's theorems 8 and 9) were not
  checked: too large for an independent search.
- **Dominated-answer verdicts** (`inferior.ts`): for every first intrusion of every ladder creation
  card, each winning Red answer that `CardEngine.inferior` calls dominated: the dominating cell must
  win too. 993 winning answers, 0 bad. The same run on all other cards had reported no bad
  answer when I stopped waiting for it (it was still running, slowed by the shared machine).
- **Lemma placements** (`lemma.ts`): on the King cards (two stones marked ↑, joined outside the
  diagram) and the other cards up to 20 empty cells, lemmas learned from the start position for the
  card's goal and for each stone-to-edge and stone-to-stone goal; every placement of every lemma
  (all symmetries, inland) is checked by the full solver in its canonical position. 375 placements
  on the King cards and 1,784 on the other cards, 0 bad.
- **Library provenance** (`libcheck.ts`): all 199 patterns the full solver uses have a proof file in
  `data/proofs/`, written templates included.

## Findings

### 1. `checkProof` and `check-proofs.ts` cannot catch an error in the static rules (confirmed by reading)

`Solver.checkProof` (solver.ts:808) settles every position with `this.expand` (solver.ts:813),
the same function the search uses: chain finder, OR rule, pivot and ladder links, dead-cell
filling, bridge cuts, walls, and both mustplays. A leaf is accepted if the chain finder says so,
and the losing side only tries the moves the mustplay leaves. So a stored proof "checks" whenever
the rules that produced it are self-consistent. README, "Stored proofs", and the docstring of
`scripts/check-proofs.ts` present it as a check; it is a replay. If a static rule were wrong, every
proof built on it would still pass. Impact on cards today: none found, because the rules
themselves passed the independent tests above. Impact on process: a future bug in a static rule
would pass `check-proofs.ts`. A cheap fix is an independent leaf check: at each leaf, re-verify the
claimed chain's links with a pattern-free search, or replay small proofs with a minimax.

### 2. `test-solver.ts` trusts the solver for ladder goals, and ladder-creation validity depends on it (confirmed by execution)

The reference minimax in `scripts/test-solver.ts:57` counts a position as won when
`solver.chain(s)?.links.some(link => link.pattern === 'ladder')`, that is, when the solver's own
chain finder joins the ladder stone to the template's stones by templates, OR links, pivots or
ladders, avoiding the clear cells. This is the documented goal ("a red stone there, joined to it",
README "Ladder creation templates"), but it means the ladder-goal rule is never compared with an
independent oracle, and neither are the links it uses there.

Concrete position: `ladder-creation-template-4th-row-b`, start position (Red stone at (5,4), 9
empty cells), Blue to move. The solver says Red wins (`probe1.ts`). A minimax in which the ladder
stone must be *physically* joined to the stones says Blue wins; with test-solver's rule it says Red
wins. Red's line after Blue (5,2) ends with a ladder stone joined only by a bridge and edge template
II (`probe2.ts`). So this card, and likely others of its kind, is valid only under the "joined by
templates" reading. I believe that reading is sound (Blue's intrusion into a joining template is
answered inside it, and the ladder threat survives), but nothing in the repository tests it.

### 3. "Red gets both ladders" accepts a ladder plus a one-move threat (confirmed by execution; a semantics question, not a solver bug)

Same card. After Blue (5,3), Red (6,3), the solver counts the goal reached (`probe3.ts`): the
alternative is a 3rd row ladder going right from (6,3), plus a left ladder that is "one red move
away" (stone on (6,2), with (6,2), (6,1), (5,2), (5,1) clear). With Blue to move, Blue plays (6,2)
and Red has one ladder. That matches `bothGoals` (template.ts) and the card's goal sentence ("one,
and the other too or one move away from it", cards.ts `goalText`), but the catalogue meaning says
"gets both a ladder going right and a ladder going left". The owner should decide whether HexWiki's
"both" means this. Cards affected: the ladder creation templates whose two ladders are shaded alike
(`bothLadders`), for example 4th row (b).

### 4. Suspicion, not reproduced: `inferior` ignores ladder clear cells

`CardEngine.inferior` (engine.ts:258) exempts goal terminals (line 264) but not clear cells, which
are encoded as `-2 - i` and so never match `includes(move)`. Neighbourhood domination is valid for
connection, but a clear cell is also a cell Blue must not take: if Red answers on a clear cell x and
a neighbour y "dominates" x, Red on y leaves x for Blue, which can kill the ladder alternative. The
trainer would then say "the cell ringed in green ... is never worse" about a cell that loses. I did
not find an instance: 993 winning answers to first intrusions on ladder creation cards were clean.
Deeper positions in a defence were not tested. Fix if wanted: also return null when `move` is a
clear cell of some alternative.

### 5. Suspicion, not reproduced: lemmas learned in a region with joined stones

On cards whose stones marked ↑ are joined outside the diagram (`king-a4-8`, `king-a4-11`,
`king-a5-9`, `king-a5-24`, `king-a5-27`), `Region.graph` has an edge between those stones. A lemma
proven there (`CardEngine.learn`) may rely on that edge, but `patternOfLemma` (engine.ts:500) turns
it into a pattern placed anywhere it fits, where its helper stones are not joined. Only placements
in the same card's region happen (lemma books are per card, worker.ts:72), and none of the 375
placements I tested on the King cards was unsound, so this needs a geometry that did not occur.

## Areas reviewed by reading and found sound

- **OR rule** (`orLinks`): threats whose cell sets have an empty common intersection form a full
  connection; helper attachments are not combined with others, which is right.
- **Pivots as links** (`pivotLinks`): with the weak pivot goal, Red answers in the pivot or in the
  join to B, which are disjoint, so the link holds.
- **Bridge cuts** (`bridgeCut`): sound whatever the cells p and q are, since Blue answers x with y.
- **Bottlenecks** in Red's mustplay: two separators of the non-Blue graph stay separators whatever
  Red adds.
- **Mustplay with walls**: a Red stone outside the wall's carrier cannot affect the wall.
- **Transposition keys** (`keyOf`): 14 bits per character, fixed length per region, no collisions;
  `placeLemmas` clears only the chain cache, which is fine because lemmas only add true facts.
- **Instance deduplication** (solver.ts:194) ignores helpers, pivot cell and ladder direction:
  this can drop a valid placement (lost strength), never add a wrong one.
- **Settling ✓ marks** (`settleOthers`): a Blue try outside the chain's carrier leaves the chain
  intact, since a chain never depends on a cell being Blue.

## Modelling choices that can make the solver miss wins (not unsound for Red)

- Every cell outside the region is Blue, including the push cell and the cells under it in the
  "one push away" ladder alternative (`ladderGoals`): the alternative itself assumes Red can play
  there. Dead-cell filling, bridge cuts and walls use the Blue assumption meanwhile, so they can
  only be pessimistic for Red there.
- A stone "connected upwards" is modelled with the outside above Blue: Red never routes through
  the top.
