# A ladder past a blue stone, at any distance

This note proves the main rule of `ladder-prices.md`: Red's 2nd row ladder meets a blue stone on the 1st row, and a lone red stone X on the 3rd row further along still connects it. Rows are numbered from Red's edge. d is the number of columns from the blue stone c1 to X.

```
   a b c d e f g h
 4  . R . . . . .
  3  . R . . . . R .
   2  . R . . . . . .
    1  . B B . . . . .       d = 4, Red to move
```

## Answer

- **It works at every distance d from one up.** There is no largest distance.
- **These cells are enough at every distance:** row 4 from c to X's column, rows 3 and 2 from c to one column past X, row 1 from d to one column past X. That is 4d + 5 empty cells, so each step further adds one column of four. Everything else may be Blue's, row 5 included.
- **The smallest shapes:** 7 empty cells at d = 1 (without c4 and d4), 13 at d = 2 and 17 at d = 3, so the shape above is exact at 2 and 3. Each is the only smallest one among the cells of the first 6, 5 and 5 rows. At d = 4, 19 cells are enough (without c4 and d4), but Red must then jump to d3: d2 loses there.
- **Red jumps to d2,** or to e2 if d = 1.

After the jump to d2, for d = 4 or more:

- **Blue d1:** Red e2, and the same position comes back one column closer to X.
- **Blue f2:** Red f3.
- **Blue c2, the cut:** Red d4, and she goes on along the 4th row.
- **Blue c3, d3, e3, c4, d4 or e4:** Red c2.
- **Blue anywhere else:** Red e3, on top of d2.

For d = 3 only one answer changes: after f2, Red plays e2. For d = 1 and 2, see `ladder-prices.md`.

## The proof

Blue is to move in each claim. The cells ahead are those to the right of the slanted line through Red's front stone, such as d2, e3 and f4. They are all clear, up to the shape above. n is the number of such lines from the front stone to X.

- **Ladders.** A front stone on row 2, 3 or 4, joined to Red's wall, connects to the edge for every n from one up.
- **State J, the position after the jump.** The front stone is on row 2 and not yet joined. Behind it, three things hold:
  - Blue can settle matters at any time, and then moves again. Either the front stone is joined to the wall, or Red has instead a stone two rows above it, joined to the wall.
  - Until then, Red can spend a move on "the cap", the cell on top of the front stone. Both are then joined to the wall.
  - The cells behind do not overlap those ahead, so Red answers behind when Blue plays behind.

  In state J Red connects for every n from one up. The jump to d2 gives state J with n = d − 2, so this covers every d from three up.

**Why state J holds behind the front stone, however many pushes Red has made.** If Blue cuts at c2, Red's d4 threatens to join the row of stones below it. Blue must block on row 3, Red goes on along row 4, and so on until she stands two rows above the front stone. If the cap is there, she runs into it and is joined. If Blue plays anything else behind, Red plays c2 or the cap.

**The induction on n.** The search draws only the first lines after the front stone. One extra cell stands for all the others: if Blue takes it, Red must connect without them. Red also wins as soon as she has a ladder or state J further along with everything ahead clear, since that is the same claim with a smaller n.

- **How many lines are enough:** one for a 2nd row ladder, two for a 3rd row one, four for a 4th row one, three for state J.
- **Where it starts:** smaller n are searched with X on the board. These searches also use the claims for a smaller n still, when every cell ahead is clear, X's surroundings included.
- **Order:** for each n, the ladders come before state J, which uses them.

So Blue's moves far away are not a difficulty: Red answers at e3, and has enough room to connect before she reaches them.

## What is checked, and how

- **By program:** `ladder-past-blue-stone.cpp`, in about ten seconds, checks the cells behind the jump, the cells behind after one more push, d = 1 and 2, every first case and every step, and the answers listed for d = 4 and more. It also checks that the steps fail with one line less, except for the 2nd row ladder, which needs only one. It uses neither the trainer's solver nor Selinger's theorems.
- **By a second program, not kept:** the same first cases and steps, with the same results.
- **On plain boards, without any of these ideas:** a third solver, not kept, agrees with the program on each first case with any one cell removed (164 cases, of which Red still wins 19). It also finds that the jump wins in exactly the shape above for d = 1 to 10, and that the answers listed, with the exception at d = 3, win for d = 3 to 8.
- **By reasoning only:**
  - that claims about cells that do not overlap can be combined, Red answering where Blue plays;
  - ordinary induction on n, and on the number of pushes;
  - that the blue stone may be further along the ladder: Blue has to answer each push before it. Rows 3 and 4 must then also be clear above the longer ladder, back to where Red's group rises. This was also searched with up to three more pushes, for the cells behind the jump.

## Open

- The smallest shape from d = 4 on.
- Whether X on another row works at every distance. `ladder-prices.md` has searches only.
