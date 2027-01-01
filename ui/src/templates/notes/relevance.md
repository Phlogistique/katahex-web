# How relevant is a template to real games?

Research note, January 2027. The trainer uses none of this. It replaces a first version whose main
argument was wrong (see "What I withdraw").

## What to trust

- **No number here says what a template is worth.** That needs the price of losing it, which we do not have.
- **"Attacked" and "needed" count chances to use a template.** That is one part of relevance. A high
  count does not say that players get it wrong. A low count does not say it is useless: nobody is
  attacked in a template they do not know how to make.
- **The new count, templates lost per 100 games, is reliable as a count.** It is not a count of
  mistakes: most of the time the owner played elsewhere, often on purpose.
- **The best sign that a template is worth teaching** is that weak players answer wrongly inside it
  and strong players do not. III1b, IV2a, IV2b, the crescent, the ziggurat and V2a show it clearly.
- **Do not change the card order because of this.** The new count would leave the start as it is.

## The new count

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

So I looked at the shares, and not at the counts.

**Giving up a template after an attack.** Of 67 templates with enough cases, strong players give up
37 less often than weak players, and 12 more often, beyond chance. For IV2b it is 77% of attacks for weak players
and 38% for strong ones; for III1b, 83% and 50%. For IV1a it goes the other way, 32% and 41%.

**Answering inside, and wrongly.** Here the owner was at least playing there. Of their replies inside,
this share lost the template, weak then strong:

- III1b: 73%, 40%.
- IV2a: 50%, 20%.
- IV2b: 40%, 11%.
- IV2d: 22%, 5%.
- Crescent: 19%, 3%.
- V2a: 16%, 9%.
- Ziggurat: 13%, 5%.
- IV1a: 18%, 18%. Strong players are no better.

Of 46 templates with enough cases, strong players do better in 24 and worse in 5.

**The control.** I took the same template in the same place, with one cell already held by Blue, where that
stone breaks it. There is no template to know here, so strong players should stand out less. They give up less
often in 20 of the same 67 and more often in 15; inside, they are wrong less often in 19 of 46 and more often in 8. So the
improvement on true templates is real, but part of it is general skill. III1b, IV2a, IV2b, the
crescent, the ziggurat and V2a improve clearly more than their own control. IV2d does not (32% to 19%
in its control).

Compare only these trends with the control, and not its levels. A template can be broken in many
places, so the broken ones are more numerous. And Blue's stone may sit on the very cell that the
right answer needs, so a wrong answer is more likely.

## What it gives for the card order

I put the new count in place of "attacked" in `order.py`, without saving, and compared with the order it
prints today.

- The first 13 measured cards stay the same, in the same order: bridge, edge template II, ziggurat, III1b, IV1a,
  and so on to the 5th row ladder creation template (a). They are held there mainly by your choices, by what
  other cards need, and by how many proofs use them.
- Later, Tom's move and IV1d would move about 25 places back. Do not act on it: the solver could not
  judge 46% of the replies in IV1d. V2a would move back 10 places.
- III2c, III2d and the interior ziggurats would move forward.
- With the weak players' numbers only, the order is almost the same.

Counting only wrong answers inside would also push the ladder creation templates of rows 2 to 4 back,
by up to 34 places, which fits what you would expect of a promise that is easily given up.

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

## What I withdraw

The first version compared each template with a "false twin", the same shape one row higher. That
is not a fair control: the twin still connects to row 2, and playing inside it is often useful. So it
did not show that "attacked" is worthless, nor that "attacked" is an upper limit.

It also put forward two measures made with KataHex. Neither holds:

- **Templates that KataHex makes and the human misses.** By my own test the ziggurat and IV1a failed, and
  the note did not say so. IV1d, the one success, came only from moves 2 to 12 of the games: probably
  KataHex's taste in openings.
- **Moves wasted inside a safe template.** On matched pairs the difference was 3.1 points, give or
  take 1.9. And in open positions such a move cost no more than any other move KataHex would not play
  (15 points against 22).

The other KataHex comparisons had 24 to 33 cases per template. They settle nothing either way.

## Next step

Price a sample of the losses: for a few hundred per template, how much worse is the reply than the
best move that keeps the template? That separates "left it on purpose" from "did not know", and needs
KataHex on a rented graphics card. I would do it for the templates at the top of the list above only.

## Running it

The scripts are in `relevance/`. The games are PlayHex's export of 2026-12-27
(https://playhex.org/export-data/). From `ui/`, without an engine:

    for s in attacks verdicts; do npx esbuild src/templates/notes/relevance/$s.ts --bundle --platform=node --outfile=build/$s.cjs; done
    node build/attacks.cjs games.json.gz attacks.jsonl
    node build/verdicts.cjs attacks.jsonl verdicts.json 60
    uv run --with numpy python src/templates/notes/relevance/lost.py games.json.gz attacks.jsonl verdicts.json lost.json

It took about 7 minutes, an hour and a half, and 2 minutes here, on a busy machine. The 60 is the number of seconds
the solver may spend on each template. I gave V1a, IV1d and the 5th row pivots (first) and (second) 500.
`lost.py` prints every template, with its control.
