# How relevant is a template to real games?

Research note, January 2027. The trainer uses none of this.

## What to trust

- **No number here says what a template is worth.** That needs the price of losing it, which we do not have.
- **Strong players know III1b (the cyclops ziggurat).** When they answer inside it, 1% of their answers lose it,
  against 24% for weak players.
- **Weak players get some templates wrong that strong players get right.** The clearest that connect are the
  ziggurat, the crescent, III1b, III2d, IV2b and V2a. The wrong answers also cost them the connection.
- **Strong players are barely better at IV1a:** 8% of the answers inside lose it for weak players, 6% for strong ones.
- **The ziggurat is the connecting template most often lost by a wrong answer inside:** 2.5 times per 100 games. IV1a
  comes next, with 1.4 to 2.3.
- **The shares are still a little too high,** because the solver sees only the cells next to the template. Rely on the
  difference between weak and strong players more than on the level.
- **Do not change the card order because of this.** Its start would stay as it is.

## Judge the real position, not the bare diagram

On a template's bare diagram, every cell outside belongs to the opponent. In a game the owner often has a stone
there. III1b leaves out one cell of its bottom row. If the owner's stone is on it, an answer that goes
through that stone is good, but the bare diagram calls it wrong: it would give strong players 40% of wrong answers.

So the solver sees the template, and the cells next to it as they are in the game. If stones of the owner are already
connected further away, it knows it. This matters for every template. In the 64 most common ones, at least 41% of the
answers inside that lose the bare diagram keep the real connection: 89% for III1b, 53% for IV1a, 31% for the ziggurat.

Attacks that threaten nothing are left out: if the owner can play elsewhere and stay connected, no
answer is needed. That is at least 9% of all attacks, but 23% for the ziggurat and III1b, 45% for IV2b
and 74% for III2b.

## Templates lost per 100 games

The opponent plays inside a template, and no simpler template connects the same stones. The owner
replies, inside or elsewhere. If the stones can then be cut, and no other template connects them, the
template is lost.

I ran it on all 32,894 human games on 11x11 to 14x14 boards. "Per 100 games" means 100 games of one
player. "Weak" and "strong" are the lowest and highest thirds of the games of players with at least
10 games, by a strength fitted on all their results: 1,620 weak players and 703 strong ones.

Lost per 100 games, all players, then weak and strong:

- Bridge: 35.3. Weak 24.4, strong 50.1.
- Ziggurat: 8.7. Weak 8.0, strong 10.7.
- IV1a: between 3.6 and 8.7, as the solver could not judge 17% of the replies.
- Edge template II: 3.1. Weak 4.1, strong 1.8.
- IV2a, III2d, IV2b, IV2d, III2e: 0.5 to 0.6 each.
- III1b: 0.3. Weak 0.4, strong 0.2.
- V1a, IV1d, and the pivots of rows 5 and 6: unknown. Most replies could not be judged.

Ladder creation templates on rows 2 to 4 also rank high, up to 14.6 for the 4th row (b). There, "lost"
only means that the owner gave up a promise of a ladder.

**It does not measure ignorance.** Over all templates, 81% of the losses come from a reply elsewhere, often on
purpose. Strong players lose twice as many bridges per game as weak ones, because they are attacked in them more
often. And in games played to the end, the stones were connected anyway in 32% of the losses.

## Wrong answers inside

Here the owner was at least playing there. Of the 54 templates with at least 50 answers inside from
each side, strong players are wrong less often in 24 and more often in 4. A difference counts if it is over two
standard errors, from drawing the games again at random 1,000 times. With 54 comparisons, one or two in
each direction can be luck. Part of the difference may be general skill. I did not separate it.

**Does the wrong answer cost anything?** I compared wrong and right answers to an attack on the same cell, in
games played to the end: how much less often were the weak players' stones connected at the end after a
wrong answer? That is the cost, in percentage points, give or take one standard error. Cells with many answers of
both kinds count more.

After each name: the share of wrong answers, weak then strong, then the cost.

Supported, a cost over two standard errors:

- Crescent: 19%, 1%. Cost 59 ± 9.
- III2d: 23%, 3%. Cost 53 ± 7.
- V2a: 7%, 3%. Cost 46 ± 11.
- III1b: 24%, 1%. Cost 44 ± 15 (only 28 wrong answers).
- Ziggurat: 11%, 3%. Cost 40 ± 3.
- IV1a: 8%, 6%. Cost 38 ± 4. Strong players are barely better, and the 5% of answers not judged could hide that.
- IV2b: 31%, 5%. Cost 36 ± 12.
- Ladder creation templates, where a wrong answer loses the promise of a ladder:
  - 2nd row (a): 25%, 4%. Cost 8 ± 3.
  - 2nd row (b): 30%, 17%. Cost 12 ± 5.
  - 3rd row (a): 23%, 6%. Cost 17 ± 3.
  - 3rd row (b): 17%, 12%. Cost 52 ± 4.
  - 4th row (a): 28%, 12%. Cost 17 ± 2.
  - 4th row (b): 20%, 17%. Cost 33 ± 3.
  - 4th row (e): 36%, 17%. Cost 21 ± 6.

Possible, as the cost is uncertain or too many answers were not judged:

- III2b: 49%, 5%. Cost 4 ± 13.
- IV2d: 24%, 4%. Cost 10 ± 9.
- 2nd row pivot: 11%, 1%. Too few cases for a cost.
- 3rd row pivot (second): 12%, 6%. Cost 9 ± 10.
- 4th row pivot (third): 18%, 4%. Cost 17 ± 10.
- Ladder creation from the ziggurat (left): 44%, 10%. Cost 13 ± 16.
- Ladder creation, 5th row (a): 12%, 10%. Cost 30 ± 3, but 22% of the answers were not judged.
- Ladder creation, 6th row (d): 23%, 4%. Cost 14 ± 7, but 18% were not judged.

No sign of a cost: III2e (26%, 5%, cost -2 ± 6).

Strong players are wrong more often in four: King a4-8 (15%, 45%), a5-9 (11%, 28%), a5-24 (4%, 11%) and the 5th
row ladder creation template (f) (6%, 35%). Where I could measure it, the King templates show no cost, so these
players may have wanted something else.

The same attacked cell is still not the same position: a player may answer wrongly more often where the
position is already bad.

## What it cannot see

- Whether losing the template mattered, or leaving it was right.
- Templates a player failed to make, and resignations just after the attack.
- **Help from two or more cells away.** I tried 14 templates with one more row of cells around them. The
  ziggurat's wrong answers fall from 11% to 7% for weak players, and stay at 3% for strong ones. III1b gives 17% and
  2%. In all 14, weak players are still wrong more often, though for IV2a
  it could be luck. But losses by a reply elsewhere fall much more: the
  ziggurat goes from 8.7 to 3.0 per 100 games, with 16% of the replies not judged. Take the losses as upper bounds.
- The largest templates. The solver finds a connection faster than it finds a cut, so the replies it could
  not judge are probably losses more often than the others.
- Players as individuals. A few people play very many games, so the true uncertainty for strong
  players is larger than the ranges say.

One attack can lose several templates at once, so the counts must not be added up.

## What it gives for the card order

I put the new count in place of "attacked" in `order.py`, without saving. The first 12 measured cards stay the same,
from the bridge to IV2d. They are held there mainly by your choices, by what other cards need, and by how many proofs
use them. Later, Tom's move and IV1d would move back 70 places or more, but only because most of their replies could not be
judged.

"Attacked" also counts the attacks that threaten nothing. If I take them out, the first 30 cards do not
move. V2e and King a4-8 would move about 20 places back.

## What does not work

Comparing each template with a "false twin", the same shape one row higher, is not a fair control: the twin
still connects to row 2, and playing inside it is often useful.

Two measures made with KataHex do not hold either:

- **Templates that KataHex makes and the human misses.** KataHex does not make the best known templates more
  often. In the sample, only KataHex's move made a ziggurat in 11 positions, and only the human's in 17. For
  IV1a it was 7 and 7.
- **Moves wasted inside a safe template.** In open positions such a move cost no more than any other move
  KataHex would not play (15 points against 22).

## Next step

Price a sample of the losses: for a few hundred per template, how much worse is the reply than the
best move that keeps the template? KataHex reads the whole board, so this would also remove what is left of the error. It needs a rented graphics card. I would do it for the supported group.

## Running it

The scripts are in `relevance/`. The games are PlayHex's export of 2026-12-27
(https://playhex.org/export-data/). From `ui/`, without an engine:

    for s in attacks verdicts; do npx esbuild src/templates/notes/relevance/$s.ts --bundle --platform=node --outfile=build/$s.cjs; done
    node build/attacks.cjs games.json.gz attacks.jsonl
    node build/verdicts.cjs attacks.jsonl verdicts.json 150
    uv run --with numpy python src/templates/notes/relevance/lost.py games.json.gz attacks.jsonl verdicts.json lost.json

It took about 3 minutes, 3 hours and 1 minute here. The 150 is the number of seconds the solver may spend on each
template. I gave IV1a 2400, and the 95 rarest templates 20. For one more row of cells around the
templates, set `MARGIN=2` for the first two scripts.
