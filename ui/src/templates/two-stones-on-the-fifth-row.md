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
  - Selinger's theorem 12 reduces k = 2 to B one column ahead, and theorem 13 reduces k = 3 to one and two columns ahead. The three positions are checked by search.
  - **Why the 5th row cells change nothing:** both proofs are inductions on the distance. Blue must block or yield, which moves the ladder stone one or two columns. By induction Red then has "a" one or two columns too far. Blue must fill the cell between it and the ladder, and Red steps back on the same row, where the cells were clear. So the added cells are only used where the induction starts, at B. A reviewer redid this induction and agrees.
- **The way back.** Red keeps the ladder and the cells on A's side apart. Blue alone decides when the switchback ends, and which of its two results Red gets. Red wins if A connects with both results, and can answer every Blue move on A's side before the end, on A's side. So no theory of inland ladders is needed.
- **Search near A.** The search draws the cells of the gap of three only. Everything beyond is one cell that Blue may take, after which Red must connect without B. A ladder wins if it passes the test above. Red wins, so the same strategy works for every gap from three up.

## What is checked, and how

- **Every gap from three up:** `notes/two-stones-on-the-fifth-row.cpp` searches the three switchback positions, then all of Blue's first moves against the replies above, then Red's second moves above against all of Blue's. The example after c5 and the switchback moves are searched apart. It also checks that it rejects the losing line d2 d3 e2. It uses neither the trainer's solver nor its templates, and takes about a minute. The trainer's solver, with such ladders added as links, finds the same result in 189 positions.
- **Gap of three:** also the stored proof, by the solver without the switchback link (1,392 and 1,480 positions, one proof per stone).
- **Gap of two:** only the trainer's solver vouches for it, in 28,827 positions without the switchback link and 1,541 with it. Not stored. The C++ program does not cover it, and nobody has checked that the strategy above explains it. After Blue d5 the line is long, because B is too close for the 2nd row switchback.
- **Gap of one:** the solver finds that Blue wins.
- **By reasoning, not by program:** the induction of the switchback lemma, and the argument of "The way back".

## Open

- Whether Red can always get a 3rd row ladder or better, as HexWiki says. The searches did not decide it after Blue e2 or d3.
- Whether the diagram is minimal for gaps other than three.

## For the trainer

- **Worth a card:** yes, for gaps of three or more. The first two moves follow one rule, bridge down, and the rest is ladders and two switchbacks the player can learn first. The solver now proves it within the trainer's budget of positions, but judging the answers takes too long (below).
- **The solver has the link** (`switchbackLinks` in `solver.ts`), from every switchback card. It searches 713 positions for the gap of three, in about 5 s, and it also proves gaps of 2, 4, 5 and 6, in 1,541, 325, 246 and 266. The link needs the clear columns and the switchback, but leaves the two cells between the ladder stone and "a" to the ladder back.
  - It joins A to the edge only if other links join A to the ladder stone, and would join them to "a" as well, all through cells apart. That is stricter than the test of "The way back", where Red may also answer by search.
  - Two losing positions are tests, in `switchbacks.test.ts`: Blue d2, Red d3, Blue e2, where A only reaches "a", and one where A only reaches the ladder stone.
  - **Still no card:** for three of Blue's first moves, the trainer took 1 to 5 minutes to judge every answer.
- **To state the family itself,** a region with one "beyond" cell, like the pass cell of the ladder creation templates (`robustSetupOf` in `engine.ts`).
