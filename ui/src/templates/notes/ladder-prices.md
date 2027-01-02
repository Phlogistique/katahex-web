# What a blue stone in the way costs a ladder

An exploratory note. Red runs a ladder to the right along her edge at the bottom. HexWiki and Selinger's "Theory of ladder escapes" say when a ladder with a clear path connects. This note is about a path that is not clear, or a floor that goes up or down. I did not find these rules there, which does not mean nobody knows them.

**Rows are numbered from Red's edge**, in the text and in the diagram: row 1 is the edge row. Blue moves first everywhere. The distances searched are in brackets after each rule.

## The idea

**An obstacle does not always stop a ladder. Often it raises it by a row or two, and Red then needs a better escape.** To measure this, put a red wall further along, standing on the floor. With a clear path, a ladder on row k needs a wall of k − 1 stones (k = 2 to 4). If Red needs a wall of three after an obstacle, I say that the ladder is now worth a 4th row ladder.

This is only a price. What Red gets is often a terraced ladder (two rows of her stones with a gap between), which is weaker than a real 4th row ladder, and some 4th row escapes fail against it. Trust only the escapes named here.

## One blue stone on the 1st row costs two rows

**A 2nd row ladder that meets a blue stone on the 1st row still connects if there is a lone red stone on the 3rd row further along.** [red stone 1 to 6 columns past the blue one]

It is Blue's move. The blue stone in the way is c1, and the red stone ahead is g3.

```
   a b c d e f g h
 4  . R . . . . . .
  3  R R . . . . R .
   2  R R . . . . . .
    1  B . B . . . . .
```

Red needs the cells of the diagram: rows 1 to 4 clear, with one clear column to the right of g3. If her ladder is longer, rows 3 and 4 must also be clear above its stones, back to where her group rises to row 4. Row 5 may be all Blue's.

Blue blocks at b1, and his stones now reach c1. Red must not push to c2, which loses. **Red jumps to d2.** Then:

- **Blue c2:** Red d4.
- **Blue d1:** Red e2.
- **Blue e2:** Red e3.
- **Blue f2:** Red f3.

These answers work if the red stone is four columns past the blue one, as here, or five. Closer up:

- **Three columns (f3):** the same, but answer f2 with e2.
- **Two columns (e3):** jump to d2. Answer c2 with d4, d1 with f2, and e2 or f2 with d1.
- **One column (d3):** jump to **e2**, since d2 loses. Answer c2 with d4, d1 with e1, e1 with d1, and d2 with e3.

If the blue stone is further away, push until Blue's stones touch it, then jump.

**Other escapes past a blue stone at c1:**

- **A lone stone on the 2nd row** works only one or two columns past it, at d2 (which needs two clear columns to its right) or e2. [1 to 6]
- **A lone stone on the 1st row** does not work. [1 to 6]
- **A wall of three** works. A wall of two works only close up: d1, d2 or d1, e2 or e1, e2, but not e1, f2. [1 to 6]

**For the defender:**

- **Block on the 2nd row if you can.** The 3rd row stone then works only exactly two columns past the block: against a blue c2, e3 saves Red, but d3, which is closer, does not. [1 to 6]
- **A second blue stone on the 1st row** defeats the 3rd row stone if it is at most one column past it: with g3, up to h1. At i1 it is too late. [red stone 1 to 5 past the first blue one]
- **A 3rd row ladder is more fragile.** With Red's front stone on c3 and Blue to move, a blue stone on d1 defeats any lone red stone on the 3rd row. [d3 to i3] With the blue stone elsewhere on the 1st row, some red stones do save Red (f3 against b1, g3 against f1), and I have no general rule. A blue stone on the 2nd row leaves only the red one exactly two columns past it. [1 to 5]

## The same prices along your own stones

The floor can also be a row of Red's own stones. "One step" means that the next floor stone touches the last one, and "a bridge" that it is a bridge away, with Blue already in the bridge on the ladder's side and Red's answer below. The walls measured here lean away from the ladder (each stone up and to the right). [wall 1 to 5 columns after the last stone of the step or bridge; 1 to 4 for the 3rd row ladder over a bridge]

- **2nd row ladder, one step up:** connects at once (known).
- **2nd row ladder, up by a bridge:** still a 2nd row ladder (known).
- **2nd row ladder, one step down:** 3rd row. Two steps: 4th. Three steps: 5th.
- **2nd row ladder, down by a bridge:** 4th row, if Blue's stone in the bridge is at least one column past Red's front stone. If it is in the same column, a wall of three is no longer enough from two columns on. Two bridges: 5th row at best.
- **3rd row ladder, one step up:** 2nd row.
- **3rd row ladder, one step down:** 4th row.
- **3rd row ladder, up by a bridge:** 4th row. This is the surprise: a floor that comes up to meet the ladder makes it worse, because of the blue stone in the bridge.

A wall that stands on the bridge's own last stone is the exception: two stones are enough there, for both ladders over a bridge that cost a 4th row.

**In a game:** if your chain falls away from the ladder, count one row for each step and two for each bridge. Past the 4th row, look for something else.

**If the other player cuts a bridge from below instead,** Red's answer is on the ladder's side, and the bridge becomes a step. If the chain climbs, a 2nd row ladder connects there at once, so Blue should not make that cut. If it falls, the ladder goes up one row and not two: Red needs a wall of two. [wall 1 to 4 columns after]

## How sure this is

- **Two programs that share no code** agree on everything in `ladder-prices.cpp`, a plain search. It has the diagram, the jump, every answer listed, the pushes and jumps said to lose, and each rule above up to three or four columns away. It does not have the chains with more than one step or bridge, or the 3rd row ladder over a step.
- **One program,** a faster search that I did not keep, covers the distances in brackets.
- **A red stone up to 14 columns past the blue one** also works, by an argument that joins several searches of the faster program with Selinger's theorems. I expect it to hold at any distance, but have no proof.
- **By hand:** that the blue stone may be at any distance (Blue has to answer each push), and the clear rows above a longer ladder.
- **Only a conjecture:** that prices add up for any mix of obstacles.
- **"Does not work"** means that Red cannot connect inside the space searched, where everything from row 5 up (row 6 for a 3rd row ladder) is Blue's. More room or other stones may still save her.

## Open question

A 3rd row ladder along a chain of bridges that climbs all the way: with little room above, Blue stops it within two bridges. With more room, Red won as far as I could search, between three and four bridges. So there is no rule to teach yet.
