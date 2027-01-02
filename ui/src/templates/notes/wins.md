# Which templates do winning connections use?

Research note, January 2027. It is meant to help decide which templates deserve a name.

The catalogue's "Recognized in wins" counts the templates in one proof of each win, and the script prefers the
proof with the cards taught first. Here a template counts if *some* winning connection goes through it.

## The words used here

- **Winning position:** the first position of a game where the solver sees, without searching, that the
  winner is connected.
- **Winning connection:** templates, pivots and ladders that join the winner's two edges one after the other. They share
  no empty cell, and none of them can be dropped. A template next to the connection does not count.
- **Used:** at least one winning connection goes through the template. It does not count if smaller
  links inside its cells do the same job.
- **No simpler:** used, and nothing with fewer empty cells joins the same stones in a winning connection. That other
  link is usually a template. It may also be a pivot, a ladder or a pair of threats.
- **Used or in a threat:** also counts a template that is not on the board yet. It appears after one more move, in one of the
  winner's two threats, when the opponent can stop only one of them. This number depends on the threats the solver
  keeps, as it does not keep them all.

I took one in five of the human games with a winning position: 5,430 games. I stopped after 5,360, as one game on a
17x17 board had run for 20 minutes. The 70 left out are all on large boards. All percentages are shares of all human
games, 79% of which have a winning position. The standard error is 0.1 point around 0.5%, and 0.5 point for the largest.

## Edge and interior templates

After each name: no simpler, used, used or in a threat. The list follows the first number. It shows every template with
at least 0.4% there, and ten others worth knowing about.

- Bridge: 46%, 46%, 65%.
- Edge template II: 32%, 32%, 58%.
- Ziggurat: 24%, 25%, 41%.
- IV1a: 14%, 17%, 17%.
- V2a: 1.8%, 2.0%, 2.1%.
- IV2a: 1.6%, 1.7%, 1.9%.
- IV2d: 1.5%, 1.6%, 3.0%.
- III2e: 1.5%, 1.5%, 3.0%.
- V1a: 1.3%, 2.4%, 2.4%.
- IV2j: 1.3%, 1.6%, 1.6%.
- IV2i: 1.2%, 1.2%, 1.2%.
- IV1d: 1.1%, 3.4%, 3.5%.
- V-bridge: 1.0%, 1.0%, 1.1%.
- III2g: 1.0%, 1.0%, 1.4%.
- III2a: 0.8%, 0.9%, 1.1%.
- III2d: 0.8%, 0.9%, 4.2%.
- F-2: 0.8%, 0.8%, 2.0%.
- Crescent: 0.7%, 0.9%, 1.6%.
- Trapezoid: 0.7%, 0.7%, 1.2%.
- III2c: 0.7%, 0.8%, 1.6%.
- V2e: 0.6%, 0.6%, 0.7%.
- V2b: 0.6%, 0.7%, 0.7%.
- IV2b: 0.5%, 1.8%, 2.0%.
- King a5-13: 0.5%, 0.6%, 0.6%.
- IV2l: 0.5%, 0.5%, 0.6%.
- King a5-7: 0.5%, 0.6%, 0.6%.
- V2c: 0.4%, 0.5%, 0.5%.
- King a5-9: 0.4%, 0.5%, 0.5%.
- III1b: 0.3%, 8.5%, 17%.
- Interior ziggurat: 0.3%, 0.3%, 0.3%.
- III2b: 0.2%, 2.0%, 2.4%.
- IV1b: 0.1%, 5.7%, 5.9%.
- Span: 0.1%, 0.1%, 0.2%.
- V2l: 0.1%, 1.4%, 1.4%.
- IV2e: 0.06%, 0.9%, 9.4%.
- Parallelogram: 0.06%, 0.06%, 0.1%.
- V2d: 0%, 1.3%, 1.3%.
- Wheel: 0%, 0%, 0%.

**III1b and IV1b** are used often, but a simpler template nearly always does the job: the ziggurat for III1b, mostly
IV1a for IV1b. They matter mostly when the opponent has broken the simpler one. No number here shows that.

**Crescent and trapezoid.** Take their numbers as minimums. The solver often needs them only in a threat, and it does not keep
every threat.

**David King's templates.** None stands out. The best, a5-13, a5-7 and a5-9, have about 0.5% or less in the first column.

## Why "Recognized in wins" differs

It also counts templates seen in a threat, so do not compare it with "used". It has two other flaws:

- **It counts some interior templates that use the edge of the board as a stone.** That explains nearly all of the
  parallelogram's count: in 23 of 29 games it was really a template on the edge.
- **Some of the stored proofs are out of date.** I looked at 113 games, on boards up to 14x14, where "recognized" has a crescent and this count has
  none. In 30 of them, today's proof has no crescent either. In 66, the crescent or the pair of
  threats it belongs to touches the winner's edge. In the other 17 it does not. So the edge explains only a part.

## Is any template indispensable?

I removed one template at a time, in 530 of the games, and asked whether the position was still a win without searching.
Edge template II was indispensable in 82 games, IV1d in 9, the bridge and V1a in 7 each, and no other edge or interior
template in more than 3. The ziggurat never was, probably because its smaller parts and the threats they make
replace it. So this count says what the solver can rebuild, and not what a player needs to know. I would not use
it to choose names.

## What it cannot see

- **Whether the player knew the template,** or used it. The position allows it, no more.
- **How many connections compete.** A big template counts even if the winner had five other ways.
- **Fights before the win,** and templates that lost games.
- **Wins that rest only on threats,** with no connection yet: 93 of the 5,360. For 36 of them I took the next position
  after a move of the winner that has a connection. The other 57 count as using no template.
- Templates whose stones are joined outside the diagram are not in the solver. I counted them when other links
  join their stones, but did not test whether they are indispensable.

## Running it

The games are PlayHex's export of 2026-11-15 (https://playhex.org/export-data/). From `ui/`, in about 15 minutes
for the first 5,360 games, then stop it:

    npx esbuild src/templates/notes/relevance/wins.ts --bundle --platform=node --outfile=build/wins.cjs
    node build/wins.cjs playhex-games-2026-11-15.json.gz wins.jsonl 5 1 10
    uv run python src/templates/notes/relevance/wins.py wins.jsonl edge-templates interior-templates

Without the two categories, the last command lists pivots, ladder creation templates and ladder escapes too.
