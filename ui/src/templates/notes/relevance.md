# How relevant is a template to real games?

Research note, January 2027. Nothing here is used by the trainer yet.

## Short answer

Our two statistics do not measure relevance, and "needed" and "attacked" can be shown not to. No
replacement is proven yet. The best candidate is this: take the moves where a human lost winning
chances, and count how many of those chances were lost because the human did not make the template,
or wasted a move inside one already safe. A rented machine could run it on every human game, and we
have a test that says whether to believe the result.

Until then, use "attacked" only as an upper limit. A template attacked in 0.1% of games cannot
matter much. A template attacked in 20% of games may still not matter at all.

## What relevance should mean

A template is worth learning next if, in your games, you would choose better moves by knowing it.
There are three ways that can happen:

- You miss a move that makes the template, because you do not see that it connects.
- The opponent attacks the template and you answer wrongly.
- You spend a move to protect a template that needed no protection.

Each has a price: the winning chances after the better move, minus those after the move you played.
Relevance is then the wins you lose per 100 games for lack of the template. Such a number cannot
grow just because the board is empty: in a game, a player can only lose the chances they had.
Below, a "point" is one percentage point of winning chances.

It also depends on the player. What a beginner lacks is not what a strong player lacks.

## How to tell a good statistic from a bad one: false twins

I made a false twin of each edge template: the same stones and the same cells, moved one row up
from the edge. A false twin connects nothing. Nobody can learn anything from it. So:

- A good statistic gives a template clearly more than its false twin.
- A statistic that gives both the same is measuring how often people play in that area.

Three more checks, for a statistic that passes: two halves of the games should rank the templates
the same way; the bridge and the ziggurat should come out high; and the templates it calls relevant
should be those that strong players handle better than weak ones.

## What fails the test

The counts come from every fourth human game on boards of 11x11 to 14x14: 8,224 games.

**Attacked.** The 6th row pivot (first) is attacked in 15.6% of games, its false twin in 14.2%. IV1a
is attacked in 48% of games, its false twin in 39%, even after I left out the places where a true
template covers most of the same cells. The false twin of the 5th row pivot (first) gets 44%, the
pivot itself 6.5%. So your suspicion was right: these counts say that people play near the edge.
The current card order is built mainly on this number.

**Hindsight.** In games played to the end, is the winner's chain cut if you remove the stones they
played inside the template? After an attack on the winner's template, yes in 97% of cases for the 6th
row pivot, and in 98% for its false twin. For IV1a it is 93% for both. A chain must reach the edge
somewhere, and a large template covers much of the edge.

**Who wins afterwards.** Players who answer an attack on IV1a with a move that keeps it win 9 points
more often than those who do not, with the players' strengths taken into account. For its false twin
it is 10 points.

**What the attack is worth, according to KataHex.** After an attack, I compared the best answer inside
the template's cells with the best answer elsewhere, on 33 attacks per template. The difference is
3.0 points for the 6th row pivot and 2.8 for its false twin, each give or take 1.
With only the answers that the exact solver accepts, the result is no better: 1.7 points for IV1a, 3.0
for its false twin. KataHex sees that the area matters, but that is not the same as the template.

**Wrong answers, priced.** I took attacks where the human answered inside the template and lost it by
the solver's verdict, 24 for each of 10 templates. On average KataHex found the "wrong" answer 1 point worse
than the right one, give or take 1. For false twins it was 4 points, give or take 3. Among the true
templates, III2e (16 points) and the ziggurat (8) stand out, but 24 cases are few. Often the
player wanted something other than the template's connection, and was right.

I did not run false twins through the static wins. That statistic has another problem: it starts
where the game is already decided, so it says which templates finish games and not which decide them.

## What might work

**Wasted moves.** When a player moves inside their own template though nobody attacked it, how much
did they lose, against KataHex's favourite move outside? On average 8.0 points for 9 true templates
(216 cases) and 4.7 for 5 false twins (120 cases), each give or take 1. In all five pairs the true
template is above its twin, which would happen once in 32 by luck. For the ziggurat it is 15 points
against 6. For the 6th row pivot it is 5.6 against 4.0, too close to tell.

The habit is very common: when somebody finally plays inside a bridge, it is the owner, unprompted,
in 41% of cases for the weakest third of players and in 13% for the strongest. For IV1a it is 40% and
12%. False twins show a similar drop (45% and 13% for IV1a's), so this is a general lesson, "leave
your connected stones alone", more than a fact about one template. The trainer does not drill it.

**Missed templates.** In positions still open, which templates would KataHex's favourite move have
made that the human's move did not? IV1d stands out. In a first sample of 334 positions from as many
games, only KataHex's move made it in 8 cases and only the human's in 1. In a second sample of 16
whole games, only KataHex's move made it in 6 games, and only the human's in none. Its false twin
had 3 against 4, then 4 against 1. V1a looked as good in the first sample (8 against 0), and the
second did not confirm it (1 against 4). The 6th row pivot shows nothing: 3 against 4, then 3 against 3.

**What strong players have learned.** This one needs no engine: how often do weak and strong players
answer an attack inside a template with a move that loses it, on all 32,894 human games?

- III1b: 53% for the weakest third, 28% for the strongest. False twin: 39% and 35%.
- 4th row pivot (second): 48% and 13%. False twin: 34% and 21%.
- IV1b: 49% and 34%. False twin: 32% and 35%.
- IV2a: 30% and 13%. False twin: 26% and 18%.
- IV2b: 15% and 6%. False twin: 16% and 26%.
- IV2d: 12% and 3%. False twin: 15% and 14%.
- IV1a: 14% and 13%. False twin: 13% and 16%.

It passes the test for these, but not everywhere: of 24 templates, the drop is larger than the
false twin's for about 14. It tells what players learn, and not what it is worth.

## Recommendation

1. Do not use "needed" or "attacked" to say that a template is frequent or important. In the card
   order, treat "attacked" as the upper limit described above.
2. Run missed templates and wasted moves together on every human game, and read each template's
   number next to its false twin's. Publish it only if it passes the checks above.
3. If it passes, compute it separately for weak and strong players.

The code is in `relevance/`. From `ui/`:

    for s in attacks keep; do npx esbuild src/templates/notes/relevance/$s.ts --bundle --platform=node --outfile=build/$s.cjs; done
    node build/attacks.cjs games.json.gz attacks.jsonl
    for part in 0 1 2 3 4 5 6 7; do
        python3 src/templates/notes/relevance/missed.py positions games.json.gz part$part.jsonl 40000 $part 8
        node build/attacks.cjs part$part.jsonl made$part.jsonl
    done
    python3 src/templates/notes/relevance/missed.py report attacks.jsonl made*.jsonl

For weak and strong players' answers, which takes about 15 minutes here and no engine: give
`build/keep.cjs` a file `keep.json` and template ids, then run
`misdefence.py games.json.gz attacks.jsonl keep.json`. The export of games is at
https://playhex.org/export-data/ (I used the one of 2026-12-27).

**Cost.** It takes about 47 evaluations of the net per game, so about 1.6 million in all. On one core of this
busy machine an evaluation takes 0.3 to 0.5 seconds: about a week. The repository's README measured
about 100 per second on a laptop's graphics chip: 4 to 5 hours. One rented consumer graphics card
should need less than that, but I have not measured one. The engine and a stronger net are in
the image that `server/Dockerfile` builds. Set `KATAHEX=/opt/katahex/katahex`,
`NET=/opt/katahex/net.bin.gz`, `CONFIG=engine/cpp/configs/analysis_example.cfg` and `THREADS=64`. I ran
this repository's own engine, and not that one. Before the full run, check on a few finished games
that it gives the winner a high chance: a mix-up of the colours would not raise an error.

## Cautions

- **KataHex is far stronger than the players.** It calls most positions won or lost long before the
  end. Where it gives a player between 80% and 99.9%, the human won only about 8 games in 10. So I
  translate its number into a human's chances with a curve fitted on 569 attacked positions. All the points above
  are in those units. In the net's own numbers, most attacks are worth nothing. The full run
  should fit this curve again, on all positions, and perhaps for each level of player.
- **One evaluation per position.** I used the net without search. Its favourite move can be wrong.
- **Credit.** A good move often makes several templates, and each gets the full price. The numbers
  compare templates, they do not add up. KataHex may also like the move for another reason, and
  the false twin corrects for that only roughly.
- **False twins are not perfect.** A stone on the 4th row with a false ziggurat often has a true IV1a
  too. That makes the test harder to pass. Interior templates have no false twin yet, so nothing here
  judges the bridge.
- **Many comparisons.** With hundreds of templates, a few will beat their twins by luck. V1a shows it.

## Still open

- Rare templates: even every human game gives few cases. The 5th row pivot (second) did not appear
  often enough to say anything. Games against bots are 15 times as many, but weaker bots make other
  positions.
- Ladder escapes and inferior cells: I left them out.
- Whether a player who learns a template then plays better. That is the real proof, and it would
  need the games of people who use the trainer.
