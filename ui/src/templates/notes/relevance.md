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
- **The best sign that a template is worth teaching** has two parts: weak players answer wrongly inside
  it more often than strong ones, and after a wrong answer their stones end up connected less often.
  The ziggurat, the crescent, III2d, III2b, IV2b, IV2d and V2a show both. III1b and IV2a do not.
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

**Does the wrong answer cost anything?** In games played to the end, I looked at whether the stones were
connected at the end, after a wrong answer and after a right one. This sorts the 29 templates. Each line
gives the share of wrong answers, weak then strong, then how often the weak players' stones ended up
connected, after a wrong answer then after a right one.

Supported: connected clearly less often after a wrong answer.

- Ziggurat: wrong 13%, 5%. Connected 49%, 86%.
- Crescent: wrong 19%, 3%. Connected 29%, 90% (28 wrong answers).
- III2d: wrong 25%, 3%. Connected 41%, 92%.
- III2b: wrong 39%, 8%. Connected 51%, 82%.
- IV2b: wrong 40%, 11%. Connected 50%, 69%.
- IV2d: wrong 22%, 5%. Connected 20%, 42%.
- V2a: wrong 16%, 9%. Connected 57%, 81%.
- IV1a with large corner clipping (left): wrong 40%, 27%. Connected 11%, 52%.
- 4th row pivot (second): wrong 58%, 31%. Connected 19%, 48%.
- 4th row pivot (third): wrong 37%, 19%. Connected 34%, 60%.
- Ladder creation templates, where a wrong answer loses the promise of a ladder:
  2nd row (a): wrong 26%, 4%. Connected 33%, 42%.
  2nd row (b): wrong 32%, 18%. Connected 40%, 50%.
  3rd row (a): wrong 29%, 9%. Connected 38%, 45%.
  3rd row (b): wrong 18%, 14%. Connected 29%, 78%.
  4th row (a): wrong 37%, 23%. Connected 31%, 44%.
  4th row (e): wrong 44%, 20%. Connected 42%, 51%.

Possible: the cost is not clear, or fewer than 20 wrong or 20 right answers in finished games, or more than 5% of
the replies not judged.

- III2e: wrong 23%, 7%. Connected 31%, 39%.
- V2b: wrong 39%, 18%. Connected 51%, 52%.
- 3rd row pivot (second): wrong 54%, 39%. Connected 45%, 53%.
- 6th row ladder creation (d): wrong 35%, 12%. Connected 29%, 37%.
- Ladder creation from the ziggurat (left): wrong 48%, 17%. Connected 46%, 63%.
- V1a: wrong 16%, 9%. Connected 41%, 61%. 32% of the replies not judged.
- IV1d: wrong 12%, 8%. Connected 30%, 62%. 46% of the replies not judged.
- IV2i, the interior ziggurat and V2e: under 20 wrong answers in finished games.

No sign of a cost: connected at least as often after a wrong answer.

- III1b: wrong 73%, 40%. Connected 79%, 66%. For strong players, 99% and 91%.
- IV2a: wrong 50%, 20%. Connected 75%, 72%.
- IV1b: wrong 63%, 46%. Connected 92%, 39%.

For these, other stones nearby probably connect, outside the template's diagram. I did not check.

Strong players are wrong more often in five: King a4-8 (44%, 61%), a5-9 (21%, 39%), a5-24 (19%, 40%), and the 5th
row ladder creation templates (a) (38%, 41%) and (f) (30%, 52%). In the three King templates the weak players' stones
are connected at least as often after a wrong answer, so these players probably wanted something else.

Two limits. Right and wrong answers do not follow the same attacks: after an attack that threatens
nothing, every answer is right. So part of the "cost" may come from harder positions. And a list made this way leaves
out what everybody gets wrong. In IV1a, weak and strong players are both wrong 18% of the time, and the weak
players' stones are connected 50% of the time after a wrong answer, 77% after a right one. That may be
the best reason to teach it.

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
`lost.py` prints every template with its control, then the groups.
