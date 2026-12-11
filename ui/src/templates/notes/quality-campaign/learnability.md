# How much of each card must a player memorise?

Measured on 2026-12-11 by `ui/scripts/learnability.ts`, on the card order `order.py` made from the
previous measure (see "Card order" below). The per-card numbers are in `learnability-cards.txt`
next to this file: one line per card, where `n` is the number of first intrusions, `or` gives H, C,
D, M and the tier for N1 and `and` for N0 (defined below).

To rerun it, from `ui/`, run four shards in parallel, then write the txt from `ui/src/templates`:

    for i in 0 1 2 3; do npm run script learnability -- --shard=$i/4 --out=/tmp/l.jsonl --cache=/tmp/l-cache.jsonl & done; wait
    uv run notes/quality-campaign/learnability.py /tmp/l.jsonl

A run takes about 2.2 CPU hours; most positions take under a second, the 4th and 5th row ladder
escapes up to 10 minutes. The cache file keeps every position measured, by the cards known: after
a new order, only the positions whose known cards changed are measured again.

## Key numbers

- **217 defendable cards have 4,338 first intrusions** (142 templates, 18 pivots, 57 ladder
  escapes; 246 defence positions, since some cards have two ladders, two claims or two ladder
  arrivals). A first intrusion is any live cell. The trainer now drills only the 1,143 that stop
  every known threat (`CardEngine.intrusions`); none of the hard ones below is among those it
  leaves out.
- **87% of first intrusions need no memory.** A naive player who knows the cards taught before
  finds a correct answer alone to all but 565 of them if it reads forks, and all but 641 if it does
  not.
- **Grouping by a shared answer saves little.** On the 125 cards where groups were computed, 303
  hard intrusions fold into 187 answers. Most cards have only 1 to 3 hard intrusions.
- **Depth makes a card unlearnable more than width does.** Switchbacks and the 4th row pivots have
  1 to 3 hard first intrusions, but then need 4 or more non-obvious answers in a row.
- **Tiers for a player who reads forks:** 68 cards need nothing memorised, 40 are compact (at most
  4 answers to remember, at most 2 in a row), 22 are heavy (at most 12 answers, at most 3 in a
  row), 55 look unlearnable, 32 are undecided because the search ran out of work.
- **Ladder escapes: every hard intrusion is in the ladder area.** All 226 hard first intrusions of
  the 57 escapes are in the cells behind or under the ladder stone, none in the escape's own cells.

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

## Results

**N0:** 641 hard first intrusions; 44 cards have none. Of its 3,409 answers, 2,792 complete one
template (or make the stones touch), 588 chain two templates, 29 chain three. 955 intrusions have
exactly one naive answer, which a human must spot among all the empty cells. Tiers: 44 / 40 / 24 /
83, and 26 undecided.

**N1:** 565 hard first intrusions. Tiers: 68 / 40 / 22 / 55, and 32 undecided.

**By category (N1)**, as derivable / compact / heavy / unlearnable / undecided:
- **Interior templates (27):** 17 / 8 / 1 / 1 / 0. The unlearnable one is interior IV2a with
  trapezoid.
- **Edge templates (90):** 30 / 18 / 11 / 18 / 13.
- **Ladder creation templates (25):** 10 / 1 / 5 / 9 / 0.
- **Ladder escapes (57):** 10 / 12 / 4 / 14 / 17.
- **Pivoting templates (8):** pivot II derivable, 3rd row (a) compact, 3rd row (b) heavy; the
  4th row pivots (a) and (c) and the pivoting ladder creation template unlearnable (one answer
  group, then 4 or more answers in a row); 4th row (b) undecided; 5th row (d) unlearnable (6 hard
  first intrusions with no answer groups computed).
- **Switchbacks (10):** all unlearnable or undecided, with only 1 or 2 hard first intrusions each,
  but D ≥ 4.

**Ladder escapes in detail.** Of the escapes' 1,884 first intrusions, only 1,038 are on the
escape's own cells (4th row: 218 of 668; 5th row: 87 of 248). All hard intrusions are in the
ladder area: 6 on the 2nd row, 28 on the 3rd, 85 on the 4th, 107 on the 5th. At the first level,
all 57 escapes are derivable on their own cells.

**Examples.**
- **Ziggurat (9 items):** all 8 intrusions derivable. Tier 0.
- **IV2a (11 items):** one hard intrusion, then up to 3 non-obvious answers in a row, 4 answers
  in all. Tier 2. It was tier 1 on 2026-12-10, when III2a, the wheel and the trapezoid came
  before it.
- **V2a (19 items):** all 18 intrusions derivable. Tier 0. It was tier 1 on 2026-12-10. King
  a5-10, one of the alternatives for that intrusion, now comes just before it.
- **5th row escape (1) (31 items):** 14 hard intrusions, all in the ladder area; their answer
  groups were not settled within the work budget.
- **Ladder creation 6th row (a) (51 items):** 10 hard intrusions; answer groups not settled.

**Knowledge order.** On 2026-12-10, with the stored-proof library as knowledge, H dropped from 582
to 551: IV2d, IV2i, V2a, V2l and V2m became derivable.

**Card order.** `order.py` sorts the cards with these tiers, and the tiers depend on the order, so
the measure was rerun on each new order. The order does not converge: from the second run on, it
alternates between two orders. Four cards are learnable only if they come after a card that their
defence needs beyond the first intrusion, which `alternatives.json` does not record:
- the 2nd row ladder escapes (8) and (11) need the trapezoid (and escape (8) IV2d too);
- IV1d needs Tom's move (alternative connection up);
- the 3rd row ladder escape (21) is learnable at position 255 and not at position 131.

Measured early, such a card is unlearnable, so `order.py` moves it to the end; measured there, it
is learnable, so `order.py` moves it back by value. The committed order is the one `order.py` makes
from the committed numbers, which were measured on the other order of the pair. Under it, the 2nd
row escapes (8) and (11) and IV1d stay late (where they are learnable), and the 3rd row escape (21)
sits at position 131, where it is not. Placing each card after the cards its whole defence needs,
not only its first intrusions, would remove the cycle.

## What the trainer could do with each tier

- **Tier 0:** drill only the drawing, plus one spot check. About 580 items go.
- **Tier 1:** one defence item per answer group, starting from a hard intrusion.
- **Tier 2:** drill the hard lines as Sequence exercises, one per answer group; mark the card
  "advanced" and place it after the tier 0 and 1 cards of its row.
- **Tier 3:** reference only: catalogue drawing and proof page, no defence items. Compute the
  undecided cards' depth offline with a larger budget first.
- **Ladders:** give the ladder its own card per row (2nd to 5th), holding the hard cells of the
  ladder area. Escapes then drill only their own cells, which are all derivable at the first
  level.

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
- **Not measured:** how hard carriers are to draw, and weighting by how often a card is attacked
  in real games (`data/occurrence.json`).
- **The proof page overstates the memory load.** For 29 cards that the naive player derives fully,
  the proof page's graph still shows a fight.
