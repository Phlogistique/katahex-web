# How relevant is a template to real games?

Research note, January 2027. The trainer uses none of this.

## What to trust

- **No number here says what a template is worth.** That needs the price of losing it, which we do not have.
- **"Attacked" and "needed" count chances to use a template.** That is one part of relevance. A high
  count does not say that players get it wrong. A low count does not say it is useless: nobody is
  attacked in a template they do not know how to make.
- **The count of templates lost per 100 games is reliable as a count.** It is not a count of
  mistakes: most of the time the owner played elsewhere, often on purpose.
- **IV1a is a mistake that both weak and strong players make.** Of their answers inside it, 18% lose it, and
  the mistake costs them the connection more often. No other template that simply connects is lost more often by a
  wrong answer inside: 4.8 times per 100 games, against 3.6 for the ziggurat.
- **Some templates are mistakes that strong players have learned to avoid.** The clearest that connect are the
  ziggurat, the crescent, III2d, V2a and IV1a with large corner clipping (left). Four ladder creation templates
  are also in that group, below. For III1b and IV2a, the wrong answers show no cost.
- **Do not change the card order because of this.** The new count would leave the start as it is.

## Templates lost per 100 games

The opponent plays inside a template, and no simpler template connects the same stones. The owner
replies, inside or elsewhere. The exact solver says on the template's own diagram whether the reply
keeps it. If not, and if no other template connects the same stones, the template is lost.

I ran it on all 32,894 human games on 11x11 to 14x14 boards. "Per 100 games" means 100 games of one
player. "Weak" and "strong" are the lowest and highest thirds of the games of players with at least
10 games, by a strength fitted on all their results: 1,620 weak players and 703 strong ones. The
ranges are 95% intervals, from drawing the games again at random 1,000 times.

Lost per 100 games, all players, then weak and strong:

- Bridge: 41.6 (40.6 to 42.5). Weak 28.8, strong 57.8.
- Ziggurat: 14.7 (14.4 to 15.1). Weak 12.7, strong 16.7.
- IV1a: 12.7 (12.4 to 13.0). Weak 8.6, strong 21.4.
- Edge template II: 5.2 (5.0 to 5.5). Weak 6.5, strong 3.4.
- V1a: at least 2.8. The solver could not judge 32% of the replies.
- IV2b: 2.0 (1.9 to 2.1). Weak 2.5, strong 1.0.
- IV2a: 1.6 (1.5 to 1.7). Weak 1.5, strong 2.1.
- III1b: 1.4 (1.3 to 1.5). Weak 1.2, strong 1.0.
- IV2d: 0.9 (0.9 to 1.0). Weak 0.9, strong 0.7.
- 5th row pivot (second): at least 0.7, with 58% of the replies not judged.
- 6th row pivot (first): unknown. The solver could not judge a single reply.

Ladder creation templates on rows 2 to 5 also rank high, up to 32.7 for the 5th row (a). There, "lost"
only means that the owner gave up a promise of a ladder.

**It does not measure ignorance.** Strong players lose twice as many bridges per game as weak ones,
because they are attacked in them more often. Over all templates, 77% of the losses come from a
reply elsewhere. And in games played to the end, the stones were connected anyway in 47% of the losses:
84% for III1b, 27% for the bridge. The opponent did not cut, or other stones helped.

## What strong players do better

Shares are of the replies that the solver could judge.

**Giving up a template after an attack.** I compared the 70 templates with at least 50 replies from weak
players and 50 from strong ones. Strong players give up 36 less often and 10 more often. For IV2b it is 77%
for weak players and 38% for strong ones. For IV1a it goes the other way, 32% and 41%.

**Answering inside, and wrongly.** Here the owner was at least playing there. Of the 56 templates with at
least 50 replies inside from each side, strong players are wrong less often in 29 and more often in 5.

A difference counts if it is over two standard errors, from the same random drawings of games. With 56
comparisons, one or two in each direction can be luck.

Part of this is general skill. As a control, I took the same templates with one cell already held by Blue, where
that stone breaks them. There too, strong players do better in 18 of 44, and worse in 8.

**Does the wrong answer cost anything?** I compared wrong and right answers to an attack on the same cell, in
games played to the end: how much less often were the weak players' stones connected at the end after a
wrong answer? That is the cost, in percentage points, give or take one standard error. Each cell
of the template gives one difference. In their average, a cell counts more if it has many answers of both kinds
(its weight is wrong x right / (wrong + right)), and not at all if it has only one kind.

The cost sorts the 29 templates. After each name: the share of wrong answers, weak then strong, then the cost.

Supported, a cost over two standard errors:

- Crescent: 19%, 3%. Cost 61 ± 9 (only 28 wrong answers).
- III2d: 25%, 3%. Cost 50 ± 7.
- IV1a with large corner clipping (left): 40%, 27%. Cost 47 ± 12.
- Ziggurat: 13%, 5%. Cost 34 ± 2.
- V2a: 16%, 9%. Cost 26 ± 8.
- Ladder creation templates, where a wrong answer loses the promise of a ladder:
  - 3rd row (b): 18%, 14%. Cost 46 ± 4.
  - 4th row (a): 37%, 23%. Cost 12 ± 2.
  - 2nd row (a): 26%, 4%. Cost 6 ± 2.
  - 3rd row (a): 29%, 9%. Cost 6 ± 2.

Possible:

- III2b: 39%, 8%. Cost 26 ± 13, just short of the rule.
- IV2b: 40%, 11%. Cost 10 ± 10. It depends on the weights: 34 ± 13 if each cell counts by its wrong answers alone.
- IV2d: 22%, 5%. Cost 12 ± 8.
- 4th row pivot (second): 58%, 31%. Cost 3 ± 7.
- Ladder creation, 2nd row (b): 32%, 18%. Cost 7 ± 5.
- Ladder creation, 6th row (d): 35%, 12%. Cost 11 ± 7.
- Ladder creation from the ziggurat (left): 48%, 17%. Cost 23 ± 14.
- V1a (16%, 9%, cost 28 ± 7) and IV1d (12%, 8%, cost 44 ± 10) would be supported, but the solver did not judge
  32% and 46% of the replies.
- IV1b, IV2i, the interior ziggurat and V2e: too few cases for a cost (under 20 wrong or 20 right answers).

No sign of a cost:

- III1b: 73%, 40%. Cost -7 ± 12.
- IV2a: 50%, 20%. Cost -4 ± 7.
- III2e: 23%, 7%. Cost -12 ± 6.
- V2b: 39%, 18%. Cost -12 ± 17.
- 3rd row pivot (second): 54%, 39%. Cost -5 ± 7.
- 4th row pivot (third): 37%, 19%. Cost -7 ± 9.
- Ladder creation, 4th row (e): 44%, 20%. Cost 0 ± 6.

"No sign" does not prove that there is no cost: for V2b and III1b the uncertainty is large. Other
stones nearby may connect, outside the template's diagram. I did not check.

Strong players are wrong more often in five: King a4-8 (44%, 61%), a5-9 (21%, 39%), a5-24 (19%, 40%), and the 5th
row ladder creation templates (a) (38%, 41%) and (f) (30%, 52%). The three King templates show no clear cost, so
these players may have wanted something else.

**IV1a is in none of these groups**, because strong players are no better: 18% wrong for both. The cost is 25 ± 3
for weak players and 19 ± 3 for strong ones.

The same attacked cell is still not the same position: the stones around it differ, and a player may
answer wrongly more often where the position is already bad.

## What it gives for the card order

I put the new count in place of "attacked" in `order.py`, without saving, and compared with the order it
prints today.

- The first 13 measured cards stay the same, in the same order: bridge, edge template II, ziggurat, III1b, IV1a,
  and so on to the 5th row ladder creation template (a). They are held there mainly by your choices, by what
  other cards need, and by how many proofs use them.
- Later, Tom's move and IV1d would move about 20 places back. Do not act on it: the solver could not
  judge 46% of the replies in IV1d. V2a would move back 6 places.
- III2c, III2d and the interior ziggurats would move forward.
- With the weak players' numbers only, the order is almost the same.

Counting only wrong answers inside would also push the ladder creation templates of rows 2 to 4 back,
by up to 29 places, which fits what you would expect of a promise that is easily given up.

## What it cannot see

- Whether losing the template mattered, or leaving it was right.
- Templates a player failed to make, and moves wasted on a template that was safe.
- Resignations just after the attack.
- A connection through several templates, or through stones outside the diagram. Such a template
  counts as lost though the stones are still connected.
- The largest templates. Besides V1a, IV1d and the pivots of rows 5 and 6, several 5th and 6th row
  ladder creation templates are mostly not judged, so their numbers are too low.
- Ladder escapes and inferior cells. I left them out.
- Players as individuals. I drew games again, not players, and a few people play very many games, so the true
  uncertainty for strong players is larger than the ranges say.

One attack can lose several templates at once, so the counts must not be added up.

## What does not work

Comparing each template with a "false twin", the same shape one row higher, is not a fair control: the twin
still connects to row 2, and playing inside it is often useful.

Two measures made with KataHex do not hold either:

- **Templates that KataHex makes and the human misses.** KataHex does not make the best known templates more
  often. In the sample, only KataHex's move made a ziggurat in 11 positions, and only the human's in 17. For
  IV1a it was 7 and 7. IV1d, the one success, came only from moves 2 to 12 of the games: probably
  KataHex's taste in openings.
- **Moves wasted inside a safe template.** In open positions such a move cost no more than any other move
  KataHex would not play (15 points against 22).

## Next step

Price a sample of the losses: for a few hundred per template, how much worse is the reply than the
best move that keeps the template? That separates "left it on purpose" from "did not know", and needs
KataHex on a rented graphics card. I would do it for the
supported group and IV1a, and for III1b as a check, since its wrong answers seem to cost nothing.

## Running it

The scripts are in `relevance/`. The games are PlayHex's export of 2026-12-27
(https://playhex.org/export-data/). From `ui/`, without an engine:

    for s in attacks verdicts; do npx esbuild src/templates/notes/relevance/$s.ts --bundle --platform=node --outfile=build/$s.cjs; done
    node build/attacks.cjs games.json.gz attacks.jsonl
    node build/verdicts.cjs attacks.jsonl verdicts.json 60
    uv run --with numpy python src/templates/notes/relevance/lost.py games.json.gz attacks.jsonl verdicts.json lost.json

It took about 7 minutes, an hour and a half, and 2 minutes here, on a busy machine. The 60 is the number of seconds
the solver may spend on each template. I gave V1a, IV1d and the 5th row pivots (first) and (second) 500.
`lost.py` prints every template with its control, then the groups.
