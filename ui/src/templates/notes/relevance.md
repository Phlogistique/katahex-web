# Do players lose their templates in real games?

Research note, January 2027. The trainer uses none of this.

**One result in words.** When someone attacks a ziggurat and the owner answers inside it, weak players get it
wrong about 1 time in 9, and strong players about 1 time in 28. After a wrong answer, weak players' stones are
connected at the end of the game much less often than after a right one.

No number here says what a template is worth: losing one may not matter in the game.
`wins.md` looks at how often winning connections use each template.

## The words used here

- **Attack:** the opponent plays inside a template, and no simpler template connects the same stones.
  I leave out the attacks that need no answer, because the stones stay connected even if the owner passes.
- **Answer inside:** the owner's next move is in the template's empty cells.
- **Wrong answer:** after it, the opponent can cut the stones, and no other template connects them. An exact
  solver decides. It sees the template and two rows of cells around it as they are in the game.
  It also knows which of the owner's stones are already connected further away.
- **Range:** the solver gave up on some positions. "10 to 13%" means that the share is 10% if they all
  go one way and 13% if they all go the other way.
- **Cost:** how much less often the stones are connected at the end of the game after a wrong answer than after a
  right one, when the same cell was attacked. In percentage points, for weak players, in games played to the end,
  give or take one standard error.
- **Weak and strong:** the lowest and highest thirds of the games of players with at least 10 games, by a
  strength fitted on all their results: 1,620 weak players and 703 strong ones.

The games are all 32,894 games between humans on 11x11 to 14x14 boards.

## What I found

After each name: the share of wrong answers among the answers inside, weak players then strong.

Weak players are wrong more often, and it costs them the connection:

- **Ziggurat:** 10 to 13%, 3 to 4%. Cost 42 ± 3.
- **Crescent:** 17%, 1%. Cost 62 ± 10.
- **III2d:** 24%, 3%. Cost 55 ± 7. Only 66 strong answers.
- **IV2b:** 35 to 49%, 5 to 9%. Cost 33 ± 13.
- **Ladder creation, 2nd row (a):** 25%, 3%. Cost 9 ± 3.
- **Ladder creation, 2nd row (b):** 31%, 16%. Cost 13 ± 5.
- **Ladder creation, 3rd row (a):** 23%, 6%. Cost 16 ± 3.
- **Ladder creation, 3rd row (b):** 18%, 12%. Cost 53 ± 4.

In a ladder creation template, a wrong answer only loses the promise of a ladder.

Weak players are wrong more often, but I cannot tell whether it costs them anything:

- **III1b (the cyclops ziggurat):** 21 to 50%, 2%. Strong players know it: 3 wrong answers in 199.
- **III2b:** 43%, 5%.
- **III2e:** 28%, 6%.
- **IV2d:** 24%, 5%.

"More often" means by over two standard errors, in the least favourable case of the ranges. I found these errors by
drawing the players again at random 1,000 times, each with all their games.

No clear difference, or too many positions the solver gave up on: IV2a, III2c, III2f, IV1b, IV2c, IV2i, IV2j, IV2l, V2a,
the V-bridge, IV1a clipped left, the interior ziggurat, King a5-10, and ladder creation, 4th row (a).
Too few answers: III2a and III2g.

**I tried no other template this way.** IV1a is the main one missing: the solver is too slow on it.

Many attacks need no answer: at least 21% of those on the ziggurat, 46% on III1b and 76% on III2b.

## What it cannot see

- Whether losing the template mattered, or playing elsewhere was right.
- Templates that a player failed to make.
- Help from three or more cells away, unless those stones are already connected.
- Whether weak players answer wrongly more often where the position is already bad.

## Next step

Price the wrong answers: for a few hundred per template, how much worse is the answer than the best one that
keeps the template? KataHex reads the whole board, so it could say. It needs a rented graphics card.

## Running it

The scripts are in `relevance/`. The games are PlayHex's export of 2026-12-27 (https://playhex.org/export-data/).
From `ui/`:

    for s in attacks verdicts; do npx esbuild src/templates/notes/relevance/$s.ts --bundle --platform=node --outfile=build/$s.cjs; done
    node build/attacks.cjs games.json.gz attacks.jsonl
    node build/verdicts.cjs attacks.jsonl verdicts.json 120 ziggurat iii-1b iv-2a iv-2b iv-2d edge-template-iii2b edge-template-iii2d edge-template-iii2e crescent ladder-creation-template-2nd-row-a ladder-creation-template-2nd-row-b ladder-creation-template-3rd-row-a ladder-creation-template-3rd-row-b ladder-creation-template-4th-row-a iii-2a edge-template-iii2c edge-template-iii2f edge-template-iii2g edge-template-iv2c edge-template-iv2i edge-template-iv2j edge-template-iv2l iv-1b edge-template-iv1a-large-clipped-left edge-template-v2a interior-ziggurat king-a5-10 edge-template-v-bridge
    node build/verdicts.cjs attacks.jsonl verdicts.json 1200 ziggurat
    node build/verdicts.cjs attacks.jsonl verdicts.json 600 iii-1b iv-2b iv-2a
    uv run --with numpy python src/templates/notes/relevance/lost.py games.json.gz attacks.jsonl verdicts.json lost.json

The number is how many seconds the solver may spend on each template's answers, then again on its passes. The next
runs only retry what it gave up on. Allow about 3 hours. The ranges depend on the machine's speed.
