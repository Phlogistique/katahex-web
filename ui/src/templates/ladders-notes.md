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

## The trainer's definition

The trainer uses a static version: Red forces a connection or an instance of L_k along the arrowed cells. The section "Ladder creation templates" of the README gives the details. It proves 25 of the 27 creation templates within the trainer's budget:

- **4th row (e) fails** against d3 and b4 (see the entry's `suspect` field). Against b4 the solver first found a win, but only because the ladder stone could sit just before an arrowed cell that Blue already owned; once those arrowed cells had to be clear, it failed again.
- **5th row (f)** failed against d3 and b5 while its two ↑ stones were separate goals for the solver: a stone joined to "c1 or e1" by different cells did not count as joined. Since the solver joins the ↑ stones into one group, it is proven.
- **6th row (c)** exceeds the trainer's budget (31 empty cells).
- **The (a) diagrams are L_k themselves**, followed by the empty arrowed column, so Red already has the ladder and they have no defence exercise.
- **"Red gets both ladders"** is proven as: with Blue to move, a ladder on one side, and on the other a ladder too or one red move away from one, the two needing different cells. All 7 templates shaded alike pass.
- **The ladder stone may be joined by templates**, as long as their carriers avoid the ladder's cells. The solver's reference minimax in `scripts/test-solver.ts` counts such a join too.

## Earlier trials (definition 22)

Before the trainer's definition, a working copy tried "definition 22": Blue to move; red P in the arrowed column, on row j, joined to the terminals; B empty; Red playing B would connect by the row j − 1 template placed on B (template II, ziggurat, IV1a, V1a), straight or mirrored, with no blue stone in its carrier; the same for each later push, on an empty board beyond the arrowed column.

- **Necessary fix:** P must be allowed a virtual join to the terminals, by templates whose carriers avoid the ladder's cells. Otherwise Blue plays B before Red has closed its bridge.
- **Result:** 22 proven, 4 failed (4th row a and e, 5th row a and f), 6th row c undecided.
- **Early block (4th row (a) against d3):** Blue plays B before Red pushes. Red pushes anyway (d2), the push forces Blue through the other cell under it (c3 towards the edge), and the row 3 ladder goes on one column further, outside the diagram (e2, f2...). In Selinger's sense d2 is not a ladder (d3 is in its triangle); Red gets L3 on e2. The trainer's definition covers this with the "one push away, just outside the diagram" case.
- **Blue blocking somewhere other than B is a yield:** for example in 4th row (a), Blue c2, Red d1, Blue e3; Red plays e2 and gets a row 3 ladder.
- **Widened board:** widening the diagram by a few empty columns and moving the arrows there fixes some cases and breaks others, depending on the width. The width becomes part of the question, which makes this test unreliable.

## Other sources

- **Go (Crâşmaru and Tromp, "Ladders are PSPACE-complete", 2000):** a ladder is a restricted game where the attacker only plays moves that threaten an immediate capture. Carried over to Hex: Red only plays moves that threaten to connect at once. This is narrower than Selinger, who also allows jumps and pivots.
- **Benzene (University of Alberta's Hex program):** precomputes ladders as "start, empty columns, end", for each board size. A finite version of L_k + n + P.
- **Informal only:** Anshelevich (hierarchical virtual connections), Henderson (2010 thesis), van Rijswijck (2000 master's thesis), Seymour ("Hex: A Strategy Guide"), HexWiki pages "Ladder", "Ladder handling", "Ladder escape".
- **Not read:** Browne, "Hex Strategy" (chapter 7, on ladders); Hayward and Toft, "Hex: The Full Story".

## Open questions

- Find a finite test for the proposed definition.
- Compare our escape proofs (`escapeOf` in `ladders.ts`) with Selinger's finite tests.
- Switchbacks and foldbacks: mark the "ladder back" cells by hand, or skip these exercises.
