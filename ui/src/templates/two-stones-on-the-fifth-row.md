# Two stones on the fifth row, at any distance

Cell names are those of the catalogue's diagram, where three empty cells separate the stones: A, the stone to connect, is e1, and B is i1. "The gap" is the number of empty cells between A and B. Blue moves first.

## Answer

- **The template holds for every gap of two or more.** One proof covers every gap from three up, and a separate one covers two. With a gap of one, Blue wins.
- **HexWiki is right about the 3rd row ladder.** If Red has a 3rd row ladder with every cell ahead clear up to B, Blue cannot stop the ladder back on the 5th row. This is a theorem (below).
- **HexWiki leaves out the 2nd row ladder.** In the lines we teach, Blue can hold Red to the 2nd row, and the way back is then on the 4th row. It still reaches A.

## Red's strategy, in words

For gaps of three or more.

1. **Bridge from A straight down to the 3rd row (d3).** If Blue takes half of that bridge (d2 or e2), take the other half. If Blue takes d3, bridge down toward B instead (f2).
   - After Blue d2, Red d3 loses to e2, and after Blue e2 it loses to d2 (checked for gaps of two to six).
2. **After d3,** if Blue's first move was far away, step straight down (c4), or d4 if Blue takes c4. If it was near, the answer depends on it: for example b4 after c5 d3 e5. If Blue takes half of the bridge, take the other half.
3. **From a stone on the 4th row, bridge down again, to the 2nd row:** c4 after e2 d2, d4 after d2 e2, e4 after d3 f2. If Blue takes half of a bridge, take the other half.
   - If Blue takes the end of that bridge, step down to the 3rd row: d3 after c4, e3 after d4, f3 after e4.
   - One exception: after d3 f2 e5, play f3. Whether e4 also wins there is undecided.
4. **Red then connects directly or gets a 3rd or 2nd row ladder toward B.** Push it until B is one column ahead of the ladder stone: f3 on the 3rd row or e4 on the 2nd, for B on i1.
5. **Switch back then, at once:** one more push loses the switchback.
   - From a 3rd row ladder, when Blue blocks f3 with f4, play h3 and go back along the 5th row from B. If Blue yields instead (f5, Red f4, Blue e5), play h4, on the 2nd row, then h3 if Blue answers g4.
   - From a 2nd row ladder, when Blue blocks e4 with e5, play g4, then g2 if Blue answers f4, and go back along the 4th row.

Each push on the way back threatens to join the ladder below. After a Blue move far from A, whenever Blue plays it, Red connects without B. A 4th row ladder is no use: B does not escape it, at least from one to three columns away with only the cells ahead clear.

## The proof for a gap of three or more

- **Switchback lemma.** Take a red stone on row k (2 or 3), Blue to move, everything to its right clear up to B, B one column ahead or more. Red connects that stone to the edge, or plays the cell two rows above it ("a") and connects that to the edge, without using the cells to the left. B alone is thus a 2-to-4 and a 3-to-5 switchback in Selinger's sense, except that the 2-to-4 one also needs the 5th row cell next to B.
  - **From one distance to the next:** on row 2, if the lemma holds with B at some distance, it holds one column further. On row 3, two distances in a row give the next one. These are the induction steps of Selinger's theorems 12 and 13. A program checks them for anything that may stand on the right, as long as Blue has neither of the two cells between "a" and the ladder stone where the induction starts (here they are clear). So the 5th row cells next to B need no argument of their own.
  - **Where it starts:** B one column ahead on row 2, one and two columns ahead on row 3. The three positions are checked by search.
- **The way back.** The ladder back runs two rows above the edge ladder, along Red's own ladder stones. A and the cells near it are its escape, an interior ladder escape. The lemma already brings the ladder back to "a", so the escape is only needed there.
  - **An escape is not enough.** Blue may also end the switchback by letting the ladder stone connect to the edge. So the same cells must also join A to the ladder stone. After Blue d2, Red d3, Blue e2, A escapes the ladder back but is cut from the ladder stone, and Red loses.
  - **The test:** the switchback becomes a choice between its two results, "the ladder stone is joined to the edge" and "a is joined to the edge". Blue takes one whenever he likes, and then moves again. A must connect whatever he does.
- **Search near A.** The search draws the cells of the gap of three only. Everything beyond is one cell that Blue may take, after which Red must connect without B. A ladder wins if it passes the test above. Red wins, so the same strategy works for every gap from three up.

## What is checked, and how

- **Every gap from three up:** `notes/two-stones-on-the-fifth-row.cpp` searches the three switchback positions, then all of Blue's first moves against the replies above, then Red's second moves above against all of Blue's. The example after c5 and the switchback moves are searched apart. It also checks that it rejects the losing line d2 d3 e2. It uses neither the trainer's solver nor its templates, and takes about a minute. The trainer's solver, with such ladders added as links, finds the same result in 189 positions.
- **The step from one distance to the next:** `notes/switchback-step.cpp`, in a few seconds, for Selinger's definition of a switchback and for the one the trainer's cards use. On row 3 the argument needs both distances: with only one as hypothesis, the program does not find the step. That does not show a pattern where one distance holds and the lemma fails. Selinger's definition also needs the condition on the two cells above, and the trainer's does not.
- **Gaps of one to four:** a separate solver that knows nothing of ladders, not kept, finds that Blue wins with a gap of one and Red with two, three and four. It also finds the lemma true with B one to seven columns ahead, on both rows.
- **Gap of three:** also the stored proof, by the solver alone (1,392 and 1,480 positions, one proof per stone).
- **Gap of two:** besides the separate solver, the trainer's finds it in 28,827 positions, over its budget of 20,000. Not stored. The C++ program does not cover it, and nobody has checked that the strategy above explains it. After Blue d5 the line is long, because B is too close for the 2nd row switchback.
- **Gap of one:** the solver finds that Blue wins.
- **By reasoning, not by program:** that a switchback may be replaced by Blue's choice. With Selinger's definition, which this proof uses, its cells and the others do not overlap, so Red answers each Blue move among the cells where he plays. With the trainer's, the two cells between "a" and the ladder stone belong to the switchback first, and to the others once "a" is joined to the edge. That is sound because Blue is then to move and the two cells are still free, or Blue has the lower one and Red the upper one. Both programs use this, once for each ladder stone. What remains besides is ordinary induction.

## Open

- Whether Red can always get a 3rd row ladder or better, as HexWiki says. The searches did not decide it after Blue e2 or d3.
- Whether the diagram is minimal for gaps other than three.

## For the trainer

- **Worth a card:** yes, for gaps of three or more. The first two moves follow one rule, bridge down, and the rest is ladders and two switchbacks the player can learn first. With the ladders as links the solver needs about 200 positions, so the trainer could judge the defence in its budget of positions. Each position then costs more (0.3 s or so, on a loaded machine), so that needs work.
- **What the solver needs from the inland ladder work,** for this family only:
  - a pattern kind "switchback, row k to k + 2": its boundary column, the cells it needs, and certification by theorem 12 or 13. B alone must be allowed one 5th row cell in the 2-to-4 case;
  - a link that joins A to the edge when a red stone on row k has clear columns up to such a switchback, and A passes the test of "The way back". Its cells are those the test uses, the clear columns and the switchback. It must not assume that a red stone already on "a" is joined to the edge, nor let Red choose between the two results or play "a" or the cell under the ladder stone as a move of her own. Otherwise the solver proves Blue d2, Red d3, Blue e2, which loses. Keep that line as a test;
  - only ladders under which Blue has no choice: row k + 2 over red stones on row k. Rows 3 and up above a red row are not needed.
- **To state the family itself,** a region with one "beyond" cell, like the pass cell of the ladder creation templates (`robustSetupOf` in `engine.ts`).
