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
- **After one more move:** the template is not on the board yet. It appears in one of the winner's two threats, when
  the opponent can stop only one of them. The solver keeps only some of the threats, so these numbers are too low.

I took one in five of the human games with a winning position: 5,430 games. I stopped after 5,360, as one game on a
17x17 board had run for 20 minutes. The 70 left out are all on large boards. All percentages are shares of all human
games, 83% of which have one. The standard error is 0.1 point around 0.5%, and 0.5 point for the largest.

## Edge and interior templates

Used in wins, then the old "recognized" count in the same games:

- Bridge: 48%, 61%.
- Edge template II: 33%, 21%.
- Ziggurat: 26%, 35%.
- IV1a: 18%, 15%.
- III1b: 9.0%, 3.4%.
- IV1b: 6.0%, 0.7%.
- IV1d: 3.6%, 1.5%.
- V1a: 2.5%, 2.6%.
- V2a: 2.2%, 0.5%.
- III2b: 2.1%, 0.3%.
- IV2b: 1.9%, 0.8%.
- IV2a: 1.8%, 0.3%.
- IV2d: 1.7%, 1.2%.
- IV2j: 1.7%, 0.1%.
- III2e: 1.6%, 0.8%.
- III2d: 1.0%, 0.6%.
- Crescent: 0.9%, 2.9%.
- Trapezoid: 0.7%, 1.5%.
- Interior ziggurat: 0.4%, 0.5%.
- Span: 0.2%, 0.2%.
- Parallelogram: 0.1%, 0.5%.
- Wheel: never, never.

**With a threshold at 0.5% of games, 24 of these 154 templates move up and none moves down.** 42 pass instead of 18.

- Clearly above: III2b, IV2a, IV2j, V2l, V2d, IV2i, the V-bridge, III2g, IV2e, III2a, III2c, IV2k and F-2.
- Too close to the threshold to be sure: V2b, IV1c, IV2r, IV2o, V2m, IV2l, V2c, and King a5-10, a5-7, a5-13 and a5-9.

**Crescent and trapezoid.** They are mostly seen after one more move: that adds at least 0.8% and 0.7% of games.
"Recognized" also counted some where the edge of the board played the part of a stone. That
explains nearly all of the parallelogram's old count: in 23 of 29 games it was really a template on the edge.

**David King's templates.** None stands out. The four most used, a5-10, a5-7, a5-13 and a5-9, are at 0.6 to
0.7%, and the other 28 at 0.4% or less.

## Is any template indispensable?

I removed one template at a time, in 530 of the games, and asked whether the position was still a win without searching.
Only edge template II is often indispensable (13% of games). Then come IV1d (1.4%), the bridge and V1a (1.1%). The
ziggurat never was, probably because its smaller parts and the threats they make replace it. So this count says what the
solver can rebuild, and not what a player needs to know. I would not use it to choose names.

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
