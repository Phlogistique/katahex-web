# How much of each card must a player memorise?

Measured on 2026-12-11 by `ui/scripts/learnability.ts`, on the card order `order.py` made from the
previous measure (see "Card order" below). The per-card numbers are in `learnability-cards.txt`
next to this file: one line per card, where `n` is the number of first intrusions, `or` gives H, C,
D, M and the tier for N1 and `and` for N0 (defined below), and `hierarchy` the hard answers by
level, the positions asked and the card's effort (see "Answer hierarchy").

To rerun it, from `ui/`, run four shards in parallel, then write the txt from `ui/src/templates`:

    for i in 0 1 2 3; do npm run script learnability -- --shard=$i/4 --out=/tmp/l.jsonl --cache=/tmp/l-cache.jsonl & done; wait
    uv run notes/quality-campaign/learnability.py /tmp/l.jsonl

A full run took about 17 CPU hours, 13 of them on the 73 positions whose answer hierarchy did not
fit in its budget: 4th and 5th row ladder escapes, kings, switchbacks, V2 templates. The others
take under a minute. `--tree=10` gives the hierarchy 10 times the budget of the other phases
instead of 50. The cache file keeps every position measured, by the patterns known: after a new
order, only the positions whose known patterns changed are measured again.

## Key numbers

- **214 defendable cards have 4,491 first intrusions** (138 templates, 18 pivots, 58 ladder
  escapes; 266 defence positions, since some cards have two ladders, two claims or two ladder
  arrivals). A first intrusion is any live cell. The trainer now drills only the 1,143 that stop
  every known threat (`CardEngine.intrusions`); none of the hard ones below is among those it
  leaves out.
- **88% of first intrusions need no memory.** A naive player who knows the cards taught before
  finds a correct answer alone to all but 553 of them if it reads forks, and all but 631 if it does
  not.
- **Grouping by a shared answer saves little.** On the 109 cards where groups were computed, 256
  hard intrusions fold into 156 answers. Most cards have only 1 to 3 hard intrusions.
- **Depth makes a card unlearnable more than width does.** Switchbacks and the 4th row pivots have
  1 to 3 hard first intrusions, but then need 4 or more non-obvious answers in a row.
- **Tiers for a player who reads forks:** 74 cards need nothing memorised, 38 are compact (at most
  4 answers to remember, at most 2 in a row), 18 are heavy (at most 12 answers, at most 3 in a
  row), 62 look unlearnable, 22 are undecided because the search ran out of work.
- **Ladder escapes: almost every hard intrusion is in the ladder area.** Of the 217 hard first
  intrusions of the 58 escapes, 197 are in the cells behind or under the ladder stone.
- **The answer hierarchy settles 134 cards and finds them smaller than M and D say.** Their 4,251
  asked positions hold 324 hard answers (232 at level 1, 68 at level 2, 19 at level 3, 5 deeper);
  76 of the cards have none. In the first measure, pivoting template 4th row (a), the owner's
  test case, had 9 hard answers (6 at level 1, 3 at level 2) among 149 asked positions, where
  M = 34 and D ≥ 4.

## Definitions

**Knowledge.** The learner knows every card placed before this one in `CARDS` (`cards.ts`), used
the way the chain finder uses them: templates anywhere they fit in every symmetry, pivots as links,
learned ladder escapes as ladder links. A run on 2026-12-10 used each card's stored-proof library
instead (every proven template smaller than it); it was not repeated.

**Strict naive player (N0).** After Blue's intrusion it tries every empty cell as Red's answer,
one move ahead only. It plays an answer after which known templates with disjoint carriers chain
Red to its goal (the AND rule, at most 4 links), or after which the stones touch. It never reads
Blue's replies, so every answer it finds is correct.

**Naive player that reads forks (N1).** N1 also accepts an answer that leaves two disjoint
one-move threats, each completing a known template (the solver's OR rule). This is more generous
than the trainer, which only credits forks of direct connections. N1 sees the ziggurat, IV1a and
IV1b as connected before Blue moves.

**Measures.**
- **H (hard intrusions):** the first intrusions the naive player cannot answer.
- **C (answer groups):** the smallest set of Red answers that beats every hard intrusion ("if Blue
  plays here, answer there"). An upper bound.
- **D (depth):** the largest number of non-obvious answers in a row, Blue choosing the worst
  intrusions. An upper bound: at most 3 Red answers were tried per position.
- **M (memorised answers):** the number of distinct answers recalled across the whole strategy. An
  upper bound: a position reached by different lines is counted each time.

**Proposed learnability measure: the pair (M, D).** M is how much a player stores; D is how long a
line they must replay without help.
- **Tier 0 (derivable):** H = 0.
- **Tier 1 (compact):** M ≤ 4 and D ≤ 2.
- **Tier 2 (heavy):** M ≤ 12 and D ≤ 3.
- **Tier 3 (unlearnable):** anything larger, or the depth was still growing at the cap.
- **Tier 3? (undecided):** the depth was not settled within the work budget: each phase of a
  position (the answer groups, then the depth) stops after 20,000 positions searched by the full
  solver or looked at by the chain finder. A count, unlike a time limit, gives the same result on
  a busy machine.

**Answer hierarchy (the owner's, 2026-12-11).** The defence goes on until Red's stones form a
chain of known cards, forks left out. Blue plays every live cell (one per set of cells the
symmetries swap at the first intrusion) except those after which Red has an easy answer. Red's
answer is:
- **easy** if Red's stone adds only `direct` links (it touches the groups or the edge it joins) to
  the links already on the board (`Solver.threat`, as the trainer's `practised`). The trainer
  never asks these.
- **medium** if the full solver's mustplay is a single cell, or if every cell of the mustplay
  wins, or if some answer connects statically through a new known card or a fork. The owner
  decided that the last case is medium even when the mustplay has several cells. A new bridge or
  edge template II counts as a template, as the owner's rule says.
- **hard** otherwise: the mustplay has several cells and only some win. The level k of a hard
  answer is 1 + the highest level of the hard answers after it. Only the winning cell's proof
  counts: a player who learns the cell never refutes the others (a choice of ours).

A card's effort is 1 + the levels of its hard answers summed, over distinct positions, Red's
strategy minimising the highest level, then the number of hard positions. A card is unlearnable
if its highest level is above 3 or the sum above 12, the bounds of tier 2. Where the tree does
not fit in its budget (50 times that of the other phases, or 10 with `--tree=10`), the card is
judged as before: by M and its tier, and by the proof page if the tier is undecided. `order.py`
takes its cost from this effort.

## Results

**N0:** 631 hard first intrusions; 51 cards have none. Of its 3,373 answers, 2,748 complete one
template (or make the stones touch), 587 chain two templates, 38 chain three. 960 intrusions have
exactly one naive answer, which a human must spot among all the empty cells. Tiers: 51 / 38 / 20 /
85, and 20 undecided.

**N1:** 553 hard first intrusions. Tiers: 74 / 38 / 18 / 62, and 22 undecided.

**By category (N1)**, as derivable / compact / heavy / unlearnable / undecided:
- **Interior templates (27):** 17 / 8 / 1 / 1 / 0. The unlearnable one is interior IV2a with
  trapezoid.
- **Edge templates (90):** 31 / 19 / 10 / 17 / 13.
- **Ladder creation templates (21):** 6 / 1 / 5 / 9 / 0.
- **Ladder escapes (58):** 19 / 9 / 1 / 22 / 7.
- **Pivoting templates (8):** pivot II derivable, 3rd row (a) compact, 3rd row (b) heavy; the
  4th row pivots (a) and (c) and the pivoting ladder creation template unlearnable (one answer
  group, then 4 or more answers in a row); 4th row (b) undecided; 5th row (d) unlearnable (6 hard
  first intrusions with no answer groups computed).
- **Switchbacks (10):** all unlearnable or undecided, with only 1 or 2 hard first intrusions each,
  but D ≥ 4.

**Ladder escapes in detail.** Of the escapes' 2,074 first intrusions, only 1,038 are on the
escape's own cells (4th row: 316 of 856; 5th row: 104 of 371). The hard ones are 5 on the 2nd row,
20 on the 3rd, 103 on the 4th and 89 on the 5th; 20 of them are on the escape's own cells, the
others in the ladder area.

**Examples.**
- **Ziggurat (9 items):** all 8 intrusions derivable. Tier 0.
- **IV2a (11 items):** one hard intrusion and one answer to remember. Tier 1 (tier 2 in the
  previous measure). The answer hierarchy finds 2 hard answers at level 1 among 15 asked, effort 3.
- **V2a (19 items):** all 18 intrusions derivable. Tier 0. It was tier 1 on 2026-12-10. King
  a5-10, one of the alternatives for that intrusion, now comes just before it.
- **Pivoting template 4th row (c):** tier 3 (D ≥ 4, M = 17), but the answer hierarchy finds 2
  hard answers at level 1 among 11 asked, effort 3.
- **Interior IV2a with trapezoid:** tier 3 (M = 65); the hierarchy finds 79 hard answers up to
  level 4 among 621 asked, so it stays unlearnable.
- **5th row escape (1) (43 items):** 11 hard intrusions; their answer groups were not settled
  within the work budget.
- **Ladder creation 6th row (a) (51 items):** 10 hard intrusions; answer groups not settled.

**Answer hierarchy.** It settled every position of 134 cards; 80 cards have a position whose tree
did not fit in its budget (90 positions). On the settled cards:
- **By tier:** the 74 tier 0 cards have at most 1 hard answer, at level 1. Tier 1 cards have
  levels summing to at most 5, tier 2 cards to at most 7. Of the 12 settled tier 3 cards, 6 fit
  the bounds (highest level 3, levels summed 12): pivoting template 4th row (c), IV2p,
  switchbacks 2-to-4-1 and 2-to-4-2, overlap edge template II and 3rd row escape (20). The other 6
  exceed them: the pivoting ladder creation template (hard answers 23, 15, 7, 1, 1 by level),
  interior IV2a with trapezoid, IV2m, ladder creation 5th row (f), 3rd row escape (7) and
  switchback 2-to-4-7.
- **Bridges:** at 2,172 of the 4,251 asked positions, Red has an answer that only adds a bridge or
  an edge template II. If those counted as easy, these positions would not be asked.
- **Domination:** if the cells that `engine.inferior` rules out were left out of the mustplay,
  1 hard position would turn medium; none on pivoting template 4th row (a), where it rules out only
  a cell that already loses.
- **Answers and costs:** for each asked position, the measure exports the answer it chose (4,548
  positions, 122 KB of JSON, 18 KB gzipped) and the cost (highest level and hard positions after
  it) of every candidate answer (209 KB, 24 KB gzipped). The chosen answer is always one of the
  cheapest. `learnability.py` writes the costs of the 427 positions where the candidates do not
  all cost the same to `data/answer-costs.json` (20 KB): after a correct answer that costs more
  than another, the trainer rings the cheaper cells and says what each leaves to memorise. A
  position the measure did not ask, or a card it did not settle, gets no remark.

**Knowledge order.** On 2026-12-10, with the stored-proof library as knowledge, H dropped from 582
to 551: IV2d, IV2i, V2a, V2l and V2m became derivable.

**Card order.** `order.py` sorts the cards by value over effort, and places before each card the
cheapest set of cards that lets the naive player answer each intrusion of its defence, at every
level (`alternatives.json`). Since the effort depends on the order, the measure was run twice:
- **First measure,** on the order then on `main`. From it, `order.py` moved 242 of the 414
  catalogue entries. The four cards that made the order alternate now come after what their whole
  defence needs: the trapezoid (position 10) and IV2d (15) before the 2nd row escapes (8) (25)
  and (11) (29), Tom's move (50) before IV1d (51). The 3rd row escape (21) was unlearnable at
  position 135 and went to position 256. This is the committed order.
- **Second measure,** on that order, which `learnability-cards.txt` holds. From it, `order.py`
  would move 158 entries again, 7 of them by 10 positions or more, for three reasons:
  - The second measure gave the hierarchy 10 times the budget instead of 50. Seven positions
    settled in the first measure did not settle in the second, among them pivoting template 4th
    row (a), whose effort went from 13 to unlearnable (it would move 92 places later).
  - A card whose hierarchy did not settle is judged by its tier, which changes with the order.
    The 3rd row escape (21) is tier 1 at position 256 (it would move 112 places earlier), and the
    4th row escape (10) became tier 3 (119 places later). The 3rd row escape (21) was
    unlearnable when `alternatives.json` was computed, so its defence below the first intrusion
    was not searched; it may alternate as before.
  - Some efforts changed with the cards known before: V2l from 4 to 1, V2b from 5 to 2, the 2nd
    row escape (6) from 5 to 1.

## Cards too long to learn

Measured on 2027-01-01, on 11 of the 15 pivots and templates that are proven but have no card. The player
knows every card, reads forks of known cards, and splits the connection in two when known cards
settle one link, pivots included. Blue plays the first intrusion that resists most. We searched for a
strategy with at most 3 hard answers in a row (the level of the answer hierarchy).

- **Scale.** With the same search, and only the cards placed before: the 4th row pivot (c) needs 0,
  pivot III-a 1, IV2a, the 4th row pivots (a) and (b) and switchback 2-to-4 (1) need 2, IV2p 3.
- **None found** for the 5th row pivot (b), the 6th row pivots (b), (e), (g) and (h), the two weak
  pivots, switchbacks 2-to-4 (6) and 3-to-5 (1), IV2n and V2n. This is a search, with few
  positions per answer (200): a winning answer that it did not recognise could be easier. With
  3,000 positions per answer on the worst intrusion, the result is the same for the 6th row pivot
  (e) and the two switchbacks; on the others that search did not finish.
- **V1d:** not settled. The only proof we have needs 8 answers, 5 of them in a row.
- **Not measured:** IV1c, VI2a (its proof has 157 answers), two stones on the fifth row, and the 28
  patterns without a card that are not proven.
- **Played out,** keeping what earlier lines proved (as the trainer's lemmas do), the 6th row pivot
  (e) took 128 answers and switchback 3-to-5 (1) 146 before we stopped, against 16 on the 4th row
  pivot (a) and 24 on (b).

## What the trainer could do with each tier

- **Tier 0:** drill only the drawing, plus one spot check. About 580 items go.
- **Tier 1:** one defence item per answer group, starting from a hard intrusion.
- **Tier 2:** drill the hard lines as Sequence exercises, one per answer group; mark the card
  "advanced" and place it after the tier 0 and 1 cards of its row.
- **Tier 3:** reference only: catalogue drawing and proof page, no defence items. Compute the
  undecided cards' depth offline with a larger budget first.
- **Ladders:** give the ladder its own card per row (2nd to 5th), holding the hard cells of the
  ladder area. Escapes then drill only their own cells, where 20 first intrusions are hard.

## Limits

- **The naive player is generous in some ways:** N0 accepts answers chaining 2 to 4 templates (617
  answers do); N1 credits forks through templates; the chain finder recognises mirrored or clipped
  templates a human may miss.
- **It is strict in others:** it does not know ladder pushes, which inflates escapes, ladder
  creation templates and switchbacks; it ignores session lemmas and heuristics like "answer in the
  smallest remaining threat".
- **C, D and M are upper bounds.** M double-counts positions reached by different lines (interior
  IV2a with trapezoid shows 65).
- **The depth is capped at 3 levels below the first intrusion.** 26 positions (22 for N0) have no
  answer groups within the work budget; for them C is counted as H.
- **The answer hierarchy's search is exact in these steps:** Blue tries every live cell, except
  those that leave Red an easy answer or a chain of known cards; the level of a position does not
  depend on the line that reached it; where Red has no static answer, the search compares every
  cell of the mustplay that the full solver proves winning, and stops early only at an answer with
  no hard position after it, which no other answer can beat.
- **It is a heuristic in these:**
  - The search minimises the number of hard positions after each answer separately, then merges
    the subtrees; a strategy whose subtrees share positions may have fewer in all.
  - Where Red has a static answer, only static answers are compared. After a fork, Blue may still
    force hard answers, and an answer that is not static could lead to fewer.
  - A mustplay cell that the full solver does not decide within 20,000 positions counts as losing:
    the position may be counted hard when it is not, and that cell is not compared.
  The export of each candidate's cost has the same limits, so the trainer should only tell a
  player that an easier answer exists when that answer's cost is strictly lower.
- **Budgets differ between positions.** In the first measure, 14 heavy ladder positions (4th row
  escapes 13 to 15, 5th row escapes, ladder creation 5th row (b), (c) and 6th row (e)) had 10 times
  the budget instead of 50, and the 5th row escape (7) at arrival 4 had no hierarchy. In the
  second, the 57 positions unsettled in the first got no hierarchy, and the others 10 times the
  budget.
- **The hierarchy does not follow the trainer's split.** It ends a line only when Red's stones
  form a chain of known cards. The trainer splits a defence as soon as the player's known
  templates or lemmas settle one link, so it may stop a line before the hierarchy does.
- **Not measured:** how hard carriers are to draw, and weighting by how often a card is attacked
  in real games (`data/occurrence.json`).
- **The proof page overstates the memory load.** For 29 cards that the naive player derives fully,
  the proof page's graph still shows a fight.
