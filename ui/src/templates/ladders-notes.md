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
- **The trainer's cards** state this, with B for "a" and one more case: Blue may have the lower gap cell if Red has the upper one, as the ladder back has then been pushed by one. So the statement holds exactly when Red connects with a red stone right above the ladder stone: on 13 switchbacks I compared the two on every answer to the first blocks, at distances 0 and 1 where the solver was fast enough, and they agree.
- **Blue in the ladder back's way first:** it does not help Blue. If Blue plays a stone there, Red can answer with one right above the ladder stone, or beside it. With the red stone that stops the ladder back 5 columns behind, the solver finds that Red still connects all 13.
- **A lone stone on the 5th row** is a switchback of both kinds at any distance, which proves the template "two stones on the fifth row" for every gap: see `two-stones-on-the-fifth-row.md`.
- **A blue stone in the way, or a floor of red stones that goes up or down,** often raises a ladder by a row or two instead of stopping it: see `notes/ladder-prices.md`.
- **Use:** a switchback's value is the ladder back, between the incoming ladder's stones (the top group, an inland edge at row 2) and the stone on "a" (the bottom group). Using it needs ladders against an inland edge.

### Foldback (my definition, a choice for the owner)

HexWiki only describes foldbacks ("a ladder changes direction and turns into a ladder closer to the edge"). The definition below has the shape of Selinger's switchback, so that it gets a finite test and a use.

- **Statement:** P is a k-to-(k−2) foldback (k = 4 or 5) if, for every n, in L_k + n + P with Blue to move, Red either connects the ladder stone, or gets a *returning ladder*: a red stone F on row k−2 joined to the ladder stone, Blue to move, the cells of L_{k−2} for a ladder going back (left) empty, and the cells of rows 1 to k−2 left of F untouched. The returning ladder counts only if Blue has not played outside L_k + n + P (pass-robust, as for creation templates), because Blue's moves there are on the cells the returning ladder will cross.
- **Finite test for 4-to-2 (a proposed analogue of Selinger's theorem 6, not proven on the wiki):** if L2 + ↑ + ↑ + P and L3 + ↑ + P are virtual connections (P escapes the ladders Blue can yield to), and L4 + P and L4 + 1 + P satisfy the statement, then every n does. Theorem 6's case analysis carries over: each Blue move in L4 + (n+1) + P loses at once, yields to a ladder that ↑ + P or ↑ + ↑ + P escapes, or blocks, after which Red's push gives L4 + n + P with the extra column's rows 1 and 2 untouched. A Blue move on a cell the smaller position does not have is a pass, which is why the statement must be pass-robust. 5-to-3 foldbacks have no such test yet (theorem 9's proof would need the same care), so they would hold at the distances tested only.
- **Use:** an incoming ladder into a foldback, plus a left-going row k−2 escape Q behind it, with rows 1 to k−2 empty between Q and P: the returning ladder runs back over the corridor, which the incoming ladder left untouched below its blocks, into Q.
- **Alternatives:**
  - a foldback as a pivot, like the switchback cards: "connect the ladder stone, or play F and join it". Simple, but the returning ladder's cells are not part of the statement, so the lemma cannot be used;
  - a foldback as an escape whose carrier includes the space under the incoming ladder and an escape for the returning ladder: a plain escape, but one pattern per combination of foldback and returning escape;
  - only the move sequences HexWiki shows, as sequence cards.
- **In the catalogue:** the A3 and A5 foldbacks (4th to 2nd row, 5th to 3rd row), the 6th-to-4th row one and the D5 foldback are stated this way, like ladder creation templates with a ladder going left, with the ladder stone at one distance. The player also runs three of them in full, from up to one column further left: see "Foldbacks" below. All but the 6th-to-4th row one are also pass-robust, so the solver uses them as lemmas. C4 foldback is the introduction, as a sequence card.

### Bridge ladder

HexWiki defines it as a move sequence whose outcome depends on a second edge or an acute corner ("whichever player is closer to the long diagonal wins"). Along Red's edge alone, Red's bridges reach row 1 and Red connects, so there is nothing to state with one edge. A bridge ladder lemma needs regions with two edges, which the trainer does not have.

### What is left

In order; each step stands alone and can be measured with `prove-catalogue`, `check-proofs` and `test-solver`.

- **Every join:** give the solver the sub-solver join only where the chain finder fails and the position is near a leaf, or cache joins across the search, until the 6th row cards are no slower than 1.5 times; then make `checkProof`, the proof walkers (`explain-proofs.ts`) and the trainer treat a ladder with its join as a link (the trainer plays the join with the ladder's cells dimmed, rather than letting Blue take a ladder cell), and drop the lower bound in `test-solver.ts`.
- **Lower-row use of every escape:** for each escape and each row j below its own, find the smallest n0(j) at which the row j test passes on n0 + ↑^(k−j) + P (lemma 3's jump), store it with the pattern, and let `escapeLinks` accept row j ladders from that distance. Then the creation templates that need two rows (see "Use as a lemma") can be links too, checked pass-robust on all their rows at once.
- **Inland ladders, flanks, switchbacks, then foldbacks:** see "One statement for every ladder" below. The owner agreed to it, and it is being built in steps (see "Decisions" there).
- **Parallel ladders:** theorem 17 for the 2-4 parallel escapes, and an OR rule over their second-player connections.
- **Bridge ladders,** once regions with two edges exist.

## One statement for every ladder (design, partly built)

The question: edge ladders, ladders along one's own stones, HexWiki's capped flanks, switchbacks and foldbacks look like one idea. Can one statement cover them, so that the solver has one rule and the player one thing to learn? Yes. I checked the 2nd row by exhaustive play and most of the switchbacks with the solver (see "What I checked").

### The statement

A ladder is a fight between two red groups: the **runner** A, whose stone P leads, and the **floor** F, which P runs along. The board's edge is a red group like any other. Red wants to join A and F.

- **Live 2nd row ladder:** Blue to move, and one empty cell x touches both P and F. Red threatens x. Nothing else is asked: not that F is straight, nor that it is the edge.
- **Live ladder on row 3 to 5:** Selinger's L_k, where each cell of its bottom row touches F. That is the condition the solver now uses for edge templates.
- **Piece:** a pattern with an entry (a live ladder, or just A's stones), and perhaps exits (live ladders). Its statement: with Blue to move at the entry, Red joins A and F inside the piece, or reaches an exit. If Blue passes once, Red must join them ("pass-robust", as for creation templates).
- **Chain of pieces:** put each piece's entry on the exit before it. If the pieces share no cell but the ladder's own, and the last has no exit, then A and F are connected, whatever the number of pieces. Proof: Red answers in the piece Blue plays in. A Blue move in a later piece is a pass in the current one, so Red joins at once. With no pass, the ladder reaches the next piece untouched.

An exit names its runner, floor, row and direction. What we have today differs only in its entry and its exits:

- **Plain template:** no ladder in, none out.
- **Ladder creation template:** A's stones in, a ladder out.
- **Empty column along the edge:** a ladder in, the same ladder out one column further. This is why a ladder may have any length.
- **Flank piece** (HexWiki's F1, F2, F3): the same, along red stones. F1 is the empty column. F2 and F3 follow a floor that climbs by a bridge.
- **Ladder escape, or cap** (C1 to C4): a ladder in, none out.
- **Switchback:** a ladder in, and a ladder out that runs back two rows higher. Runner and floor swap: the new leading stone is joined to the old floor, and runs along the old runner's stones.
- **Foldback:** a ladder in, and a ladder out that runs back two rows lower. Runner and floor stay, only the row and the direction change.

So the owner's reading of the switchback holds: it is an escape and a creation in one. The distance of the incoming ladder needs no proof of its own, since the empty columns are pieces. The returning ladder runs over the stones the first one left, and needs a cap: a place where the old runner's group rises across the two rows above its ladder. A ladder that started from a stone on the 4th row or higher often has one at its start. Without a cap the switchback connects nothing.

**From the 3rd row up, Blue can drop the ladder to a lower row.** An exit is then a set of ladders, and the next piece must hold for each. Selinger's theorems 5, 8 and 11 do this for empty columns along a straight floor, so today's escape proofs stay as they are, and they also hold along a straight row of red stones. I know of no theory for 3rd row ladders along a floor that climbs.

**Not covered:** parallel ladders (two entries at once), and bridge ladders, whose outcome depends on a second edge.

### What I checked

- **2nd row pieces, by exhaustive play with no template:** F1, F2 and F3 take a ladder in and give it out, and need every cell of their diagrams. C1, C2 and C3 cap it. C4 caps it only if the cell between its two floor stones (b3 in HexWiki's diagram) is not Blue's. F2 fails if Blue already owns both cells of its bridge.
- **Switchback templates, with the solver:** all twelve hold as a ladder in and a ladder out, and so do the A3 switchback, which has the same smallest cells as 3-to-5 (1), and C5 without c1. B3 without c1 holds for the shortest ladder, and is undecided within 30,000 positions for the next one.
- **The distance, with the solver:** 2-to-4 (1) to (7) also hold 1, 2 and 3 columns away, as theorem 12 says, and so does C5 without c1. 2-to-4 (8) holds 1 column away, and is undecided beyond.
- **Foldbacks, with the solver:** the longer ladder needs the row above it empty too, between the ladder stone and the foldback. Then D5 and the 5th to 3rd row one hold from up to 3 columns further left, and so does the 4th to 2nd row one of A3 and A5 from 1 column. The 6th to 4th row one holds one and two columns further left only with two more cells at the edge, in the column of its red stones. Without the row above, the solver does not decide D5 within 40,000 positions.
- **What is behind both:** in each, the ladder out runs below or above the ladder in, and the piece ends there. A red stone that stops the ladder out makes it a connection: above the ladder's start for a switchback, near the edge behind it for a foldback. The full runs are that.

### How often it occurs

I replayed 25,895 games between humans on 9x9 to 19x19 boards, those of `static-wins-humans-games.jsonl`. It keeps only games that end in a static win, so these are shares of decided games. A push counts if Blue answers at once in the one cell between the stone and the floor. Only 2nd row ladders are counted.

- **Ladders played, 3 pushes or more:** 5.3% of games along the edge, 3.3% along the player's own stones. With 2 pushes or more, 11% and 28%; with 4 or more, 2.7% and 1.0%.
- **Floors that bend or climb:** 0.7% of games with 3 pushes or more. The straight floor is the common case.
- **Capped flanks on the board** (leading stone, floor and cap in place, every cell empty): 18% of games have one of at least one piece, which the crescent and the trapezoid already cover, 5.0% one of two or more, 1.8% of three or more, 0.3% of five or more. This says that the pattern stood there, not that it mattered.

So from 3 pushes up, ladders along one's own stones are played about half as often as edge ladders. This supports the owner's impression. I looked at four runs of 4 or 5 pushes, and they are real ladders. A run of two pushes may be a chance exchange, so the 28% is an upper bound.

### What the solver needs

- **The pieces as data:** F1 to F3 and the caps as entries with their claims, proven and checked like creation templates (`robustSetupOf` already adds the pass). Switchback claims name their exit.
- **Built: 2nd row ladders along red stones** (`runLinks`). The floor may go on along any red group a bridge away from it, and the ladder stone may step or jump by a bridge to follow: F1, F2 and the caps C1 and C2 are cases of this. It is a walk of its own, since `escapeLinks` walks back from escapes proven at the edge.
- **Tried and left out: ladders on rows 3 to 5 along red stones.** I placed the escapes and creation templates in all 12 directions, with any red group as their floor, as edge templates are. In 9,956 positions of 1,736 games between humans on 10x10 to 14x14 boards (every 8th move from the 24th, both players' views), such a ladder was the only link between two groups in 2 games. For comparison, ladders on rows 3 to 5 along the edge were in 204 games, and 2nd row ladders along red stones in 142. The ten slow cards took 19% longer, and the one profiled searched as many positions.
- **Built: ladders turned back by a switchback** (`switchbackLinks`). The ladder stone runs to the switchback through empty columns, and Blue chooses between its two results: the ladder stone joined to the edge, or B. So a group is joined to the edge only if it is joined to the ladder stone, and B would join it too. On 921 positions that only this link decides, a search without it always agrees, and each switchback passes Selinger's tests without the two gap cells. "Two stones on the fifth row" then takes 713 positions, when a search without the link did not finish in 20,000.
- **Later, one walk instead of both:** start from each stone with a live ladder, or from a creation template's exit, try the pieces whose entry fits, and go on from their exits, never using a cell twice, until a piece without an exit. The result is one link that joins A and F and needs every cell walked. Floors are matched as edge templates are now, in all 12 directions.
- **Floors of two groups:** the stones of a climbing floor are a bridge apart, and a piece's bottom row may need both groups, as in the second interior ziggurat. A template that joins the two groups through cells the piece does not use makes them one floor. I tried this for edge templates and removed it, since it named that card's connection but changed almost no search. Climbing floors need it.
- **Stones not yet on the board:** after a switchback the floor includes the stones the first ladder will have placed. The walk adds them, and Blue's blocks, before it goes on.
- **Limits:** at most one switchback or foldback per walk, and 2nd row ladders only along climbing floors.
- **Checks:** extend the ladder part of `scripts/test-solver.ts` (links against a plain minimax) to walks of up to three pieces, and time it with `bench-solver`. A walk should be cheap to reject, since few stones have a live ladder, but this is not measured.

### What the player would do

- **Run a ladder** (built: the card "Ladder along your own stones", `flanks.ts`): a flank of three pieces drawn at random, at most one of them a bridge, its cap, and the leading stone just placed. Blue moves, the player defends. The player learns to run along any floor rather than one diagram.
- **Does it run?** The same diagram, sometimes with the cap missing or a blue stone on the way. The player says whether the stone is connected. This drills the lack of an escape.
- **Place the cap:** Red to move, find the cells where a stone makes the ladder run (the c10 move of HexWiki's usage example).
- **Switchback:** a ladder comes in from a random distance. First drill: connect, or turn the ladder back. Second drill: the whole run, with a cap at the start, or without one and the question of whether it connects.

### Decisions

- **One idea:** a ladder runs along a floor; the edge is one floor. Flank, cap and switchback stay as names of pieces.
- **Floors:** straight floors on rows 2 to 5 and climbing floors on the 2nd row were to come first. Only the 2nd row is built: rows 3 to 5 cost more than they give (see "What the solver needs"). 3rd row ladders on climbing floors need new theory.
- **Switchback cards** promise the ladder back (the piece), from a random distance: built, see `ladders.ts`. The full run is a second exercise: the same position with a red stone above the ladder's start, which the ladder back reaches.
- **Fixed-size cards:** the crescent and the trapezoid stay cards. The long crescent, the long trapezoids, the scooter and the bicycle gave way to the random exercise.
- **Foldbacks,** like switchbacks, are minimal templates with a ladder in and a ladder out, and a full run as a second exercise: built, except the runs of the 6th to 4th row one and of the A3 and A5 one from the 4th to the 2nd row.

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

- **Foldback definition:** the returning-ladder definition above, since it is the only alternative that gives a lemma.
- **4-to-2 and 5-to-3 foldback tests:** not proven or sought now, because no lemma needs a foldback at every distance yet. Check the 4-to-2 test with the solver up to some n before relying on it.
- **Finite test for creation templates:** pass-robustness is the test. It is sufficient, all 25 proven templates pass it with all their rows at once (fewer one row at a time, see "Use as a lemma"), and the lemma needs exactly that property. A test that is also necessary would not change any card.
- **General join:** not implemented. It made the 6th row cards 3 to 4 times slower and proved nothing new. The chain-of-four join stays, with the lower bound in `test-solver.ts`. Revisit only if a card fails to prove because of a join the chain finder misses.
