# Notes on ladders and their definitions

Working notes for the "connect or get a ladder" exercises of the ladder creation templates. Red attacks the bottom edge, and the ladder goes right unless stated otherwise. Cell names (d2, c3...) are those of each template's HexWiki diagram: the letter is the column, the number counts rows from the top of the diagram.

## Vocabulary

- **Row k:** the row at distance k from Red's edge; row 1 touches the edge.
- **P (push stone):** Red's last stone in the ladder, on row k.
- **B (block cell):** the cell just under P, in the direction of the ladder, where Blue normally blocks.
- **Push:** for Red, play the next cell of the same row; for Blue, block on B.
- **Yield:** Blue blocks elsewhere and lets Red go down one row; the ladder goes on, on a lower row.
- **Ladder "in hand" (Red to move):** Red can push, and the push forces Blue to answer.
- **"Live" ladder (Blue to move):** Red has just pushed and Blue must answer. Two live ladders at once are impossible: they would be two threats to connect, so a connection.

## Selinger's definition (HexWiki, "Theory of ladder escapes")

The only rigorous definition found. It is a wiki page, not a reviewed paper, written mostly by Peter Selinger from an analysis by Wccanard (2016). I checked the theorems cited here against the text of the page.

- **A ladder is a pattern, not a sequence of moves.** L_k is a red "ladder stone" on row k, Blue to move, plus cells that must be empty under it and in front of it. The stone's connection to Red's group is assumed. Cells behind are not required: blue stones on row 1 to the left are allowed.
- **Required empty cells:**
  - row 2: 1 cell, under P to the right;
  - row 3: the triangle of 3 cells under P (B and its template II);
  - row 4: the triangle of 6 cells under P;
  - row 5: the triangle of 10 cells plus 3 cells to its left, 13 in all.
  The page shows that filling a single one of these cells can be enough to stop the ladder.
- **Row 6 and up:** there is no ladder in the usual sense. The "switchback from row 2 to row 6" stops Red from pushing on, even with unlimited empty space.
- **Ladder escape:** a pattern P is a row k escape if, for every n ≥ 0, "L_k, then n empty columns of height k, then P" is a virtual connection (one that Red keeps even if Blue moves first) between the ladder stone and the edge, Blue to move. Blue playing in front of the ladder is covered automatically.
- **Finite tests (theorems of the page):**
  - row 2: distance n = 0 is enough (theorem 1);
  - row 3: n = 0 and n = 1, necessary and sufficient (theorem 5);
  - row 4: n = 0 to 6, necessary and sufficient (theorem 8); a shorter test, with reduced patterns for the yields to rows 3 and 2, is sufficient (theorem 6);
  - row 5: only sufficient tests (theorems 9 and 11). Lemma 10 shows that the usual proof technique fails.
- **"A lower ladder is better" is not always true:** lemma 3 shows that a row 3 escape escapes row 2 ladders only from a distance of 2 columns; the page gives a counterexample at distance 0.

## Ladder creation templates

- **HexWiki's definition (informal):** "a kind of edge template that guarantees that the owner can either connect to the edge, or failing that, get one or more of the indicated ladders". The templates guarantee "at least the indicated ladder (or a better one)".
- **Diagram conventions:**
  - cells marked "→" and "←" must be empty;
  - grey cells are not part of the template, and Blue may own them;
  - stones marked "↑" are assumed connected upwards;
  - two ladders shaded the same colour: Red gets both; different colours: Red chooses one of them.
- **Hint of a formal definition:** in "Theorems about templates", the proof of theorem 6 uses "B creates a row 2 ladder if and only if B', with a red stone on the ladder cell, is connected". So creating a ladder implicitly means: the template followed by any escape is a connection.
- **Proposed definition (mine, not in the literature):** T is a creation template for row k if, for every row k escape P and every n ≥ 0, T + n + P is a virtual connection, Blue to move. It handles the choice of row, yields, early blocks and Blue playing in front, with no board size. It lacks a finite test, like Selinger's tests for escapes.

### Two-sided templates: three cases

- **Red gets both ladders:** Blue to move; after any Blue move, Red connects, or is to move with a ladder in hand on each side. In practice Blue must answer a live ladder on one side; after that answer, Red can go on with that side or start the other. One exercise.
- **Red chooses the side:** for each side separately, Red forces a connection or a live ladder on that side. Two proofs, two exercises.
- **Blue chooses the side:** Red forces a connection or a live ladder on one side, without choosing which. One proof. HexWiki has no drawing convention for this case.

## The trainer's definitions

Every ladder concept below is a pattern with a statement, a finite test that proves the statement, and a way the solver uses it once proven. Where a definition was a choice, the alternatives follow it. Notation (Selinger's): P + Q glues two patterns along a column; n + P adds n empty columns of P's height in front of P; ↑ + P removes P's top + cell.

### Ladder

- **Live ladder L_k:** a red ladder stone on row k (2 to 5), Blue to move, the cells of L_k under and in front of it empty. This is Selinger's pattern, unchanged (`L_K` in `solver.ts`).
  - Each L_k is a card (`ladder-row-k` in the catalogue) whose exercise is to paint its cells, with no defence: Blue blocks or yields, and Red pushes. The point is to notice when a stone is about to land on those cells.
  - In the statistics, L_k is needed while no template connects its stone (`scripts/occurrence.ts`), and `scripts/static-wins.ts` counts it in a game whenever the game's first static proof uses a ladder link of row k.
- **Ladder in hand:** an empty cell next to a red stone of the group, where a red stone would be a live L_k (its L_k cells not Blue's).
- **Joined:** the ladder stone is joined to a group of red stones if Red, with Blue to move, connects them when every empty cell the ladder needs (its L_k cells, and the arrowed cells it still needs) is Blue's. Any connection counts, not only a chain of templates: the ladder's own play uses only the ladder's cells, so the join and the ladder never need the same cell. Red stones on the ladder's cells may help the join, since a red stone never harms a ladder.
  - The solver finds a join only as a chain of up to four links (templates, OR links, ladder links) that avoid the ladder's empty cells. That is sound but misses some joins, such as the choice of two routes to two groups that `scripts/test-solver.ts` found near 5th row (f). A sub-solver per ladder sees every join. Measured on the 25 creation templates at the trainer's budget, it proves nothing more, and it makes the 6th row cards 3 to 4 times slower (6th row (b): 7.9 s to 24 s, with a cache and 300 positions per join); charging its positions to the budget instead makes 6th row (b) fail. The section "What is left" gives the plan.
  - Alternative rejected (owner's decision): defining a ladder by what it leads to ("a position that connects once an escape is added"). A ladder is a pattern; only its join is a connection.

### Ladder escape

- **Statement (Selinger):** P is a row k escape if L_k + n + P is a virtual connection for every n ≥ 0. The ladder stone stands on P's top + cell when n = 0, and n columns before it otherwise.
- **Finite test:** theorems 1 (row 2: n = 0), 5 (row 3: n = 0, 1), 8 (row 4: n = 0 to 6) and 11 (row 5, with a shift s: L5 + 0 to s + 2, L4 + ↑ + s and s + 1, L3 + ↑ + ↑ + s, L2 + ↑ + ↑ + ↑ + s). `escapeOf` in `ladders.ts` builds exactly those positions; theorem 9 is theorem 11 with s = 0.
- **Use:** a red stone on row k joins the edge if its L_k cells and the columns between it and a proven escape are empty (`Solver.escapeLinks`).
- **Minimality:** the + cells are the ladder's, not P's (Selinger deletes them when gluing), so only P's other cells are tested.

### Ladder creation template

- **Statement:** Blue to move, Red forces a connection, or a joined live L_j along the arrowed cells: the ladder stone on an arrowed cell of row j, or just before one with that cell and the arrowed cells under it empty. Red has won the moment such a position arises.
  - Dropped: "one push away, just outside the diagram". It counted a stone on an arrowed cell whose block cell Blue had taken, if Red could push once more beyond the diagram. That was not a pattern, and all 25 proven templates hold without it.
- **Red gets both ladders** (two arrows shaded alike): Blue to move, one joined live L_k on one side and one L_k in hand on the other, using no common cell. Blue must answer the live one inside its cells (on rows 2 and 3, ignoring it lets Red connect), which leaves the other intact for when an escape appears on that side. Two live ladders at once are a connection on rows 2 and 3, so no template can promise them.
- **Red picks the side** (shaded differently): one claim per side.
- **Use as a lemma:** T + n + P is a virtual connection for every row j escape P, if one of T's ladders is *pass-robust on row j*: with that ladder alone and on row j alone, Red keeps the statement even if Blue may also play outside T at any time, a ladder counting only while Blue has not done so. Proof: Red treats a Blue move in the corridor or in P as a pass and answers inside T. With no pass, the row j ladder arises with the corridor and P intact, and the escape connects it; after a pass, T ends in a connection. T's cells may meet the corridor and P only on the ladder's cells. Pass-robustness is sufficient, not necessary.
  - **Check:** `prove-catalogue` tries each ladder of each claim on each row of its arrowed cells, with one Blue "pass" cell that is a clear cell of every ladder alternative (`robustSetupOf` in `engine.ts`), and stores the proofs, which `check-proofs` checks. One pass cell is enough: after Blue's first move outside T, Red must connect inside T, and Blue's later moves outside only give Red tempo. The ladders that pass go to `data/creations.json`, and `Solver.escapeLinks` starts a ladder at such a template's arrowed cell when it walks back from an escape of the same row.
  - **The row matters:** a template that promises a row 3 ladder "or a better one" may need the lower row against some intrusion (in 4th row (b), Blue d2 leaves Red only a row 2 ladder), and a row 3 escape does not always escape a row 2 ladder (Selinger's lemma 3). With all rows at once, all 25 proven templates are pass-robust, as the quality campaign's judge found. One row at a time, 21 have a pass-robust ladder, each on the top row of its arrowed cells (and 5th row (e)'s left ladder on row 2 too). 4th row (b), 5th row (b), 6th row (b) and (d), and 5th row (c)'s right ladder need two rows at once, so they wait for the lower-row use of escapes ("What is left"). 5th row (f) joins two stones outside its diagram, so it is no lemma, like the other such templates.
  - The (a) diagrams are pass-robust on their top row but add no link: they are L_k plus a column, which the walker already follows from the ladder stone.
- **Results** at the trainer's budget: 25 of 27 proven.
  - 4th row (e) fails against d3 and b4 (see the entry's `suspect` field).
  - 6th row (c) exceeds the budget (31 empty cells).
  - The (a) diagrams are L_k themselves, followed by the empty arrowed column, so Red already has the ladder and they have no defence exercise.

### Switchback (Selinger)

- **Statement:** P is a 2-to-4 switchback if, in L2 + ↑ + ↑ + n + P for every n, Red connects the ladder stone, or plays the switchback cell "a" (row 4, two columns ahead of the ladder stone) connected to the edge without using the gap cells "b" (the column between, rows 3 and 4) or anything left of them. Theorem 12: n = 0 suffices; theorem 13: n = 0 and 1 for 3-to-5 switchbacks.
- **The trainer's cards differ:** they are pivots, A the ladder stone in a column before the + column, B the upper gap cell, with the weak pivot goal. That is a sound statement but not Selinger's, and it holds at one distance only.
- **A lone stone on the 5th row** is a switchback of both kinds at any distance, which proves the template "two stones on the fifth row" for every gap: see `two-stones-on-the-fifth-row.md`.
- **Use:** a switchback's value is the ladder back, between the incoming ladder's stones (the top group, an inland edge at row 2) and the stone on "a" (the bottom group). Using it needs ladders against an inland edge.

### Foldback (my definition, a choice for the owner)

HexWiki only describes foldbacks ("a ladder changes direction and turns into a ladder closer to the edge"). The definition below has the shape of Selinger's switchback, so that it gets a finite test and a use.

- **Statement:** P is a k-to-(k−2) foldback (k = 4 or 5) if, for every n, in L_k + n + P with Blue to move, Red either connects the ladder stone, or gets a *returning ladder*: a red stone F on row k−2 joined to the ladder stone, Blue to move, the cells of L_{k−2} for a ladder going back (left) empty, and the cells of rows 1 to k−2 left of F untouched. The returning ladder counts only if Blue has not played outside L_k + n + P (pass-robust, as for creation templates), because Blue's moves there are on the cells the returning ladder will cross.
- **Finite test for 4-to-2 (a proposed analogue of Selinger's theorem 6, not proven on the wiki):** if L2 + ↑ + ↑ + P and L3 + ↑ + P are virtual connections (P escapes the ladders Blue can yield to), and L4 + P and L4 + 1 + P satisfy the statement, then every n does. Theorem 6's case analysis carries over: each Blue move in L4 + (n+1) + P loses at once, yields to a ladder that ↑ + P or ↑ + ↑ + P escapes, or blocks, after which Red's push gives L4 + n + P with the extra column's rows 1 and 2 untouched. A Blue move on a cell the smaller position does not have is a pass, which is why the statement must be pass-robust. 5-to-3 foldbacks have no such test yet (theorem 9's proof would need the same care), so they would hold at the distances tested only.
- **Use:** an incoming ladder into a foldback, plus a left-going row k−2 escape Q behind it, with rows 1 to k−2 empty between Q and P: the returning ladder runs back over the corridor, which the incoming ladder left untouched below its blocks, into Q.
- **Alternatives:**
  - a foldback as a pivot, like the switchback cards: "connect the ladder stone, or play F and join it". Simple, but the returning ladder's cells are not part of the statement, so the lemma cannot be used;
  - a foldback as an escape whose carrier includes the space under the incoming ladder and an escape for the returning ladder: a plain escape, but one pattern per combination of foldback and returning escape;
  - only the move sequences HexWiki shows, as sequence cards, which is what the catalogue has now.
- **The catalogue's foldbacks are game diagrams near Blue's edge** (the right edge), not patterns: each needs its + cells chosen by hand before any of this applies.

### Bridge ladder

HexWiki defines it as a move sequence whose outcome depends on a second edge or an acute corner ("whichever player is closer to the long diagonal wins"). Along Red's edge alone, Red's bridges reach row 1 and Red connects, so there is nothing to state with one edge. A bridge ladder lemma needs regions with two edges, which the trainer does not have.

### What is left

In order; each step stands alone and can be measured with `prove-catalogue`, `check-proofs` and `test-solver`.

- **Every join:** give the solver the sub-solver join only where the chain finder fails and the position is near a leaf, or cache joins across the search, until the 6th row cards are no slower than 1.5 times; then make `checkProof`, the proof walkers (`explain-proofs.ts`) and the trainer treat a ladder with its join as a link (the trainer plays the join with the ladder's cells dimmed, rather than letting Blue take a ladder cell), and drop the lower bound in `test-solver.ts`.
- **Lower-row use of every escape:** for each escape and each row j below its own, find the smallest n0(j) at which the row j test passes on n0 + ↑^(k−j) + P (lemma 3's jump), store it with the pattern, and let `escapeLinks` accept row j ladders from that distance. Then the creation templates that need two rows (see "Use as a lemma") can be links too, checked pass-robust on all their rows at once.
- **Inland ladders:** let ladder links run along a row of red stones, as `inland` does for templates, and let pivot joins use any chain. That makes switchbacks useful.
- **Switchbacks per Selinger, then foldbacks:** re-encode the switchback cards with the switchback condition, certify them with theorems 12 and 13, and walk through them as transformers; then the foldbacks above.
- **Parallel ladders:** theorem 17 for the 2-4 parallel escapes, and an OR rule over their second-player connections.
- **Bridge ladders,** once regions with two edges exist.

## Earlier trials (definition 22)

Before the trainer's definition, a working copy tried "definition 22": Blue to move; red P in the arrowed column, on row j, joined to the terminals; B empty; Red playing B would connect by the row j − 1 template placed on B (template II, ziggurat, IV1a, V1a), straight or mirrored, with no blue stone in its carrier; the same for each later push, on an empty board beyond the arrowed column.

- **Necessary fix:** P must be allowed a virtual join to the terminals, by templates whose carriers avoid the ladder's cells. Otherwise Blue plays B before Red has closed its bridge.
- **Result:** 22 proven, 4 failed (4th row a and e, 5th row a and f), 6th row c undecided.
- **Early block (4th row (a) against d3):** Blue plays B before Red pushes. Red pushes anyway (d2), the push forces Blue through the other cell under it (c3 towards the edge), and the row 3 ladder goes on one column further, outside the diagram (e2, f2...). In Selinger's sense d2 is not a ladder (d3 is in its triangle); Red gets L3 on e2. The trainer's definitions do not count this line, and 4th row (a) holds against d3 without it.
- **Blue blocking somewhere other than B is a yield:** for example in 4th row (a), Blue c2, Red d1, Blue e3; Red plays e2 and gets a row 3 ladder.
- **Widened board:** widening the diagram by a few empty columns and moving the arrows there fixes some cases and breaks others, depending on the width. The width becomes part of the question, which makes this test unreliable.

## Other sources

- **Go (Crâşmaru and Tromp, "Ladders are PSPACE-complete", 2000):** a ladder is a restricted game where the attacker only plays moves that threaten an immediate capture. Carried over to Hex: Red only plays moves that threaten to connect at once. This is narrower than Selinger, who also allows jumps and pivots.
- **Benzene (University of Alberta's Hex program):** precomputes ladders as "start, empty columns, end", for each board size. A finite version of L_k + n + P.
- **Informal only:** Anshelevich (hierarchical virtual connections), Henderson (2010 thesis), van Rijswijck (2000 master's thesis), Seymour ("Hex: A Strategy Guide"), HexWiki pages "Ladder", "Ladder handling", "Ladder escape".
- **Not read:** Browne, "Hex Strategy" (chapter 7, on ladders); Hayward and Toft, "Hex: The Full Story".

## Decisions (2026-12-11)

The owner delegated these questions to the quality campaign's lead, to be revisited later, possibly with a second opinion. Each decision keeps the trainer as it is and defers work that has no use yet.

- **Foldback definition:** foldbacks stay sequence cards, as in the catalogue now. The returning-ladder definition above is the intended one once foldbacks become patterns, since it is the only alternative that gives a lemma. Nothing uses a foldback as a lemma before inland ladders and Selinger's switchbacks exist ("What is left"), and the catalogue has a single foldback card, a game diagram.
- **4-to-2 and 5-to-3 foldback tests:** not proven or sought now, for the same reason. When foldbacks become patterns, check the 4-to-2 test with the solver up to some n before relying on it.
- **Finite test for creation templates:** pass-robustness is the test. It is sufficient, all 25 proven templates pass it with all their rows at once (fewer one row at a time, see "Use as a lemma"), and the lemma needs exactly that property. A test that is also necessary would not change any card.
- **+ cells of foldback diagrams:** none, since foldbacks stay sequence cards.
- **General join:** not implemented. It made the 6th row cards 3 to 4 times slower and proved nothing new. The chain-of-four join stays, with the lower bound in `test-solver.ts`. Revisit only if a card fails to prove because of a join the chain finder misses.
