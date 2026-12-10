# How much of each card must a player memorise?

A read-only measurement, run on 2026-12-10 against `main` at about `0c3914b`. The per-card numbers
are in `learnability-cards.txt` next to this file: one line per card, where `n` is the number of first intrusions, `or` gives
H, C, D, M and the tier for N1 and `and` for N0 (defined below). The scripts are not in the
repository yet.

## Key numbers

- **The trainer queues 4,222 first intrusions over 217 defendable cards** (142 templates, 18
  pivots, 57 ladder escapes; 240 defence positions, since some cards have two ladders or two ladder
  arrivals).
- **86% of first intrusions need no memory.** A naive player who knows the cards taught before
  finds a correct answer alone to all but 582 of them if it reads forks, and all but 669 if it does
  not.
- **Grouping by a shared answer saves little.** On the 129 cards where groups were computed, 335
  hard intrusions fold into 209 answers. Most cards have only 1 to 3 hard intrusions.
- **Depth makes a card unlearnable more than width does.** Switchbacks and the 4th row pivots have
  1 to 3 hard first intrusions, but then need 4 or more non-obvious answers in a row.
- **Tiers for a player who reads forks:** 67 cards need nothing memorised, 36 are compact (at most
  4 answers to remember, at most 2 in a row), 22 are heavy (at most 12 answers, at most 3 in a
  row), 55 look unlearnable, 37 are undecided because the search ran out of time.
- **Ladder escapes: every hard intrusion is in the ladder area.** All 228 hard first intrusions of
  the 57 escapes are in the cells behind or under the ladder stone, none in the escape's own cells,
  and they are the same cells, relative to the ladder stone, for every escape of a row.

## Definitions

**Knowledge.** The learner knows every card placed before this one in `CARDS` (`cards.ts`), used
the way the chain finder uses them: templates anywhere they fit in every symmetry, pivots as links,
learned ladder escapes as ladder links. A second run used each card's stored-proof library instead
(every proven template smaller than it).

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
- **Tier 3? (undecided):** the depth was not settled within 45 seconds per card.

## Results

**N0:** 669 hard first intrusions; 42 cards have none. Of its 3,381 answers, 2,769 complete one
template (or make the stones touch), 583 chain two templates, 29 chain three. 960 intrusions have
exactly one naive answer, which a human must spot among all the empty cells. Tiers: 42 / 39 / 21 /
72, and 43 undecided.

**N1:** 582 hard first intrusions. Tiers: 67 / 36 / 22 / 55, and 37 undecided.

**By category (N1)**, as derivable / compact / heavy / unlearnable / undecided:
- **Interior templates (27):** 17 / 8 / 1 / 1. The unlearnable one is interior IV2a with
  trapezoid.
- **Edge templates (90):** 27 / 17 / 12 / 14 / 20.
- **Ladder creation templates (25):** 10 / 1 / 5 / 7 / 2.
- **Ladder escapes (57):** 12 / 9 / 3 / 21 / 12.
- **Pivoting templates (8):** pivot II derivable, 3rd row (a) compact, 3rd row (b) heavy; the
  three 4th row pivots and the pivoting ladder creation template unlearnable (one answer group,
  then 4 or more answers in a row); 5th row (d) undecided.
- **Switchbacks (10):** all unlearnable or undecided, with only 1 or 2 hard first intrusions each,
  but D ≥ 4.

**Ladder escapes in detail.** Of the escapes' 1,884 first intrusions, only 1,038 are on the
escape's own cells (4th row: 218 of 668; 5th row: 87 of 248). All hard intrusions are in the
ladder area: 4 on the 2nd row, 34 on the 3rd, 83 on the 4th, 107 on the 5th. At the first level,
all 57 escapes are derivable on their own cells.

**Examples.**
- **Ziggurat (9 items):** all 8 intrusions derivable. Tier 0.
- **V2a (19 items):** 17 of 18 intrusions derivable; one is hard, with a unique answer, followed
  by one more non-obvious answer. Tier 1. With the stored-proof library V2a is fully derivable: it
  is the 4th row pivot (a) plus a link, and the trainer teaches that pivot after V2a.
- **5th row escape (1) (31 items):** 14 hard intrusions, all in the ladder area; depth not settled
  in 240 seconds.
- **Ladder creation 6th row (a) (51 items):** 10 hard intrusions folding into 4 answer groups;
  depth undecided.

**Knowledge order.** With the stored-proof library as knowledge, H drops from 582 to 551: IV2d,
IV2i, V2a, V2l and V2m become derivable.

## What the trainer could do with each tier

- **Tier 0:** drill only the drawing, plus one spot check. About 700 items go.
- **Tier 1:** one defence item per answer group, starting from a hard intrusion. IV2a goes from 10
  items to 2, V2a from 18 to 1.
- **Tier 2:** drill the hard lines as Sequence exercises, one per answer group; mark the card
  "advanced" and place it after the tier 0 and 1 cards of its row.
- **Tier 3:** reference only: catalogue drawing and proof page, no defence items. Compute the
  undecided cards' depth offline with a larger budget first.
- **Ladders:** give the ladder its own card per row (2nd to 5th), holding the 4 to 17 hard cells of
  the ladder area. Escapes then drill only their own cells, which are all derivable at the first
  level.
- **Card order:** teaching the 4th row pivot (a) before V2a and V2m makes both derivable.

## Limits

- **The naive player is generous in some ways:** N0 accepts answers chaining 2 to 4 templates (612
  answers do); N1 credits forks through templates; the chain finder recognises mirrored or clipped
  templates a human may miss.
- **It is strict in others:** it does not know ladder pushes, which inflates escapes, ladder
  creation templates and switchbacks; it ignores session lemmas and heuristics like "answer in the
  smallest remaining threat".
- **C, D and M are upper bounds.** M double-counts positions reached by different lines (interior
  IV2a with trapezoid shows 147).
- **Run settings were not uniform** (depth cap 4 then 3, 90 then 45 seconds, a shared machine).
  22 positions have no answer groups; for them C is counted as H.
- **Not measured:** how hard carriers are to draw, and weighting by how often a card is attacked
  in real games (`data/occurrence.json`).
- **The proof page overstates the memory load.** For 27 cards that the naive player derives fully,
  the proof page's graph still shows a fight.
