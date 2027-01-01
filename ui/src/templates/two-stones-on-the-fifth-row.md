# Two stones on the fifth row, at any distance

Cell names are those of the catalogue's diagram, where three empty cells separate the stones: A, the stone to connect, is e1, and B is i1. "The gap" is the number of empty cells between A and B. Blue moves first.

## Answer

- **The template holds for every gap of two or more.** One proof covers every gap from three up, and a separate one covers two. With a gap of one, Blue wins.
- **HexWiki is right about the 3rd row ladder.** If Red has a 3rd row ladder with the two upper rows clear up to B, Blue cannot stop the ladder back on the 5th row. This is a theorem (below).
- **HexWiki leaves out the 2nd row ladder.** In the lines we teach, Blue can hold Red to the 2nd row, and the way back is then on the 4th row. It still reaches A. After Blue d3, Blue can even hold f1, so that no ladder along the 5th row could reach A. This may be what the earlier agent saw.

## Red's strategy, in words

1. **Bridge from A straight down to the 3rd row (d3).** This answers every first move of Blue except one on d3, even one next to B or outside the template.
2. **If Blue takes d3, bridge down toward B instead (f2).**
3. **If Blue takes e2**, half of the bridge to d3, the shorter answer is the other half (d2), then d3, or c3 if Blue takes d3. Playing d3 at once wins too.
4. **From there Red connects directly or gets a 3rd or 2nd row ladder toward B.** Push it until B is one column ahead of the ladder stone: f3 on the 3rd row or e4 on the 2nd, for B on i1.
5. **Then switch back.** From a 3rd row ladder, play the 3rd row cell two columns ahead (for a ladder stone on f3, h3), then go back along the 5th row from B. From a 2nd row ladder, play the 2nd row cell two columns ahead (from e4, g4), then the 4th row cell above the ladder stone that bridges to B (g2), and go back along the 4th row. Each push threatens to join the ladder below.

Why far Blue moves do not matter: a Blue move in the gap is a tempo for Red, and A with d3 then connects without B. Red never needs to push A along the 5th row. A 4th row ladder is no use: B does not escape it, at least from one to three columns away with only the cells ahead clear.

## The proof for a gap of three or more

- **Switchback lemma.** Take a red stone on row k (2 or 3), Blue to move, everything to its right clear up to B, B one column ahead or more. Red connects that stone to the edge, or plays the cell two rows above it ("a") and connects that to the edge, without using the cells to the left. B alone is thus a 2-to-4 and a 3-to-5 switchback in Selinger's sense, except that the 2-to-4 one also needs the 5th row cell next to B.
  - Selinger's theorem 12 reduces k = 2 to B one column ahead, and theorem 13 reduces k = 3 to one and two columns ahead. The three positions are checked by search.
- **Small position for the way back.** By the lemma Red gets one of two things, so the whole right side can be replaced by two cells, both joined to the edge: one under the ladder stone, and "a". Red gets one of them. If A connects in that small position, the ladder wins at every distance, and no theory of inland ladders is needed.
- **Search near A.** The search draws the cells of the gap of three only. Everything beyond is one cell that Blue may take, after which Red must connect without B. A ladder wins if the small position does. Red wins, so the same strategy works for every gap from three up.

## What is checked, and how

- **Every gap from three up:** `notes/two-stones-on-the-fifth-row.cpp` searches the three switchback positions, then all of Blue's first moves against the replies above. It uses neither the trainer's solver nor its templates, and takes a minute. The trainer's solver, with such ladders added as links, finds the same result in 118 positions.
- **Gap of three:** also the stored proof, by the solver alone (1,392 and 1,480 positions, one proof per stone).
- **Gap of two:** the solver alone, in 28,827 positions, so over the trainer's budget of 20,000. Not stored. The first replies are the same, but after Blue d5 the line is long, because B is too close for the 2nd row switchback.
- **Gap of one:** the solver finds that Blue wins.
- **By reasoning, not by program:** that theorems 12 and 13 still hold with the 5th row cells added, and that the small position stands for the real one. Their case analysis carries over, since each step moves the ladder one or two columns and leaves the cells above it empty.

## Open

- Whether Red can always get a 3rd row ladder or better, as HexWiki says. After Blue e2 Red can (searched). After Blue d3 neither search decided: f2 does not give one within five more red stones.
- Whether the diagram is minimal for gaps other than three.

## For the trainer

- **Worth a card:** yes, for gaps of three or more. The first move is one rule with one exception, and the rest is ladders and two switchbacks the player can learn first. With the ladders as links the solver needs about 100 positions, so the trainer could judge the defence in its budget of positions. Each position then costs more (0.2 s or so, on a loaded machine), so that needs work.
- **What the solver needs from the inland ladder work,** for this family only:
  - a pattern kind "switchback, row k to k + 2": its boundary column, the cells it needs, and certification by theorem 12 or 13. B alone must be allowed one 5th row cell in the 2-to-4 case;
  - a link that joins A to the edge when a red stone on row k has clear columns up to such a switchback, and A connects in the small position above. The link's cells are those of the small position, the clear columns and the switchback;
  - only ladders under which Blue has no choice: row k + 2 over red stones on row k. Rows 3 and up above a red row are not needed.
- **To state the family itself,** a region with one "beyond" cell, like the pass cell of the ladder creation templates (`robustSetupOf` in `engine.ts`).
