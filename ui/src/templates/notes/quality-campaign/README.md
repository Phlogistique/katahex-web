# Quality campaign: decisions and insights

In December 2026 the owner asked Claude to run a quality campaign on the template trainer, hands
off: judge subagents review one aspect each, fixer subagents act on their reports, and the lead
records here what was decided and why. These notes are a trace of the reasoning, not rules: a
later reader who finds a reason wrong should change the decision.

The `judge-*.md` files are the judges' first reports, kept as written. Paths under `/tmp` in them
point to the judges' scratch scripts, which are not kept.

## Method

- **Six judges:** solver architecture, solver soundness, catalogue, user experience, tests, and
  the theory behind the solver's ladder and other "at a distance" reasoning.
- **Fixers work in their own git worktree** and do not push; the lead reviews, cherry-picks onto
  `main` and pushes. Two fixers never edit the same file at the same time when it can be avoided.
- **The owner's suspicions were given to the judges as leads to check, not conclusions.**

## Findings that changed the plan

- **The solver is sound as far as anyone checked.** The soundness judge compared it with a
  minimax that knows no templates on about 40,000 positions and found no disagreement. The owner
  expected many soundness bugs; none was found. The weak point is the checks themselves:
  `checkProof` settled positions with the same static rules it was meant to check, and
  `test-solver.ts` used the solver's own chain finder to decide ladder goals. So the first solver
  work is making the checks independent, before any refactor, so that the refactor is checked.
- **The distance reasoning under-claims rather than over-claims.** The ladder theory judge found
  every distance lemma sound, but escapes are proven one column further back than Selinger's
  convention, 5th row escapes 6 and 7 are limited to short distances that Theorem 11 does not
  require, and higher-row escapes never serve lower-row ladders.
- **Only three kinds of lemma reach the solver:** plain connections, pivots, ladder escapes.
  Ladder creation templates, switchbacks (except as pivots), foldbacks, multi-arrow templates and
  flank templates do not. This confirms the owner's suspicion.
- **The catalogue's syntax is uniform but its meaning is not in the data.** About ten symbols
  change meaning with the category, and the code reads the meaning from category names and
  regular expressions. Decision: give each entry an explicit statement that the code reads.
- **Nothing ran the tests.** CI only built and deployed. Decision: a fast tier gates the deploy,
  the slow checks run in a manual workflow.
- **One real bug:** a lemma that replaced a less general one was never placed by solvers built
  earlier (fixed in `6cf03da`).

## Decisions

- **Push straight to `main`.** The repository's `CLAUDE.md` says so; it wins over the session's
  default of a feature branch.
- **"Red gets both ladders" stays a static pattern, not a connection.** The lead first proposed
  defining a ladder creation template by composition (template, then any ladder, then any escape,
  is a connection). The owner rejected it, rightly, for two reasons:
  - composition with one escape cannot tell "Red gets both ladders" from "Red picks the side";
    "both" means Red holds both ladders, so that an escape appearing later on either side can be
    used;
  - a ladder should be defined by a pattern (like Selinger's L_k), proven to arise; using
    connections to prove the nature of a ladder is not constructive enough.

  Measured on the 7 shaded-alike templates (all have ladders on rows 2 and 3 only): two
  disjoint L_k, Blue to move, is unreachable on all 7, because on rows 2 and 3 an L_k with Red to
  move is already a connection, so two of them are a connection, and none of the 7 is one. All 7
  prove under "one live L_k, plus one L_k in hand": Blue to move, a ladder stone with its L_k
  cells not Blue's on one side; on the other an empty cell next to Red's group where a red stone
  would be an L_k; all those cells distinct. This is the meaning the owner wants: Blue must answer
  the live ladder inside its cells (on rows 2 and 3, ignoring it lets Red connect), which leaves
  the other side intact, so Red can then make the second ladder live when an escape appears.
  The line first reported against 4th row (b) is not a refutation: Blue killing the ladder in
  hand ignores the live one and Red connects.

  Decision: keep "live plus in hand" for "both", and drop from it the "one push away just outside
  the diagram" alternatives, which none of the 7 proofs needs, so the goal is fully static. For
  ladders on rows 4 and 5, two live ladders would mean something stronger; no shaded-alike
  template has those today.
- **The learning-failure rule stays for now.** One slip resets a card being learned, which is
  harsh when a card has 19 to 51 exercises. The owner's view: the real problem is that a human
  cannot learn a 51-step proof; the trainer should teach only what a player cannot work out at
  the board, and some proven templates are unlearnable. So the fix is to shrink what is drilled,
  not to soften the rule.
- **`checkProof` checks by plain play, and trusts only big links.** Before, it replayed the
  search's own rules, so a bug in a rule would have passed both. Now the loser tries every empty
  cell, and a line may end on a static win only if a plain minimax confirms each link (Red) or
  Blue's cut on its own cells. Links and walls of more than 12 cells are still taken on trust: 16%
  of Red's links and 0.2% of Blue's cuts over 156 templates. A planted bug (a bridge that needs
  one cell) made the search "prove" 28 false positions; the old check accepted all 28, the new one
  rejects them. The price is about 1.3 times the time.
- **A ladder's clear cell is never called dominated.** No losing case was found on 1,631 cells,
  but the neighbour argument behind "dominated" does not hold when Blue may take the clear cell.
  A precaution; drop it if it ever hides a useful remark.
- **Risk to watch: the weekly `template-checks.yml` may run out of time.** A full
  `check-proofs.ts` has never finished in this campaign; it likely takes 2 to 3 CPU hours, and the
  job's limit is 300 minutes. If the first weekly run times out, split it by template.
- **The solver refactor stops where behaviour would change.** Done: the library is built once
  and placed once per region; `Solver.connection` answers "how is Red connected" in one call; the
  static evaluation is public (`evaluate`); patterns carry a `kind`; Selinger's L_k is one table
  (`L_K` in `solver.ts`). Not done:
  - lemmas in the OR rule and `sameGroup`: they make the solver prove more (six more templates),
    so they belong with the ladder work, where the goldens are expected to change;
  - `Goal` as objects: most goals are a plain cell pair, so the change makes the common case
    wordier for no reader's gain;
  - moving `lemmaOf` to a library module: it reads the card category, which the `statement`
    migration rewrites; redo it after that lands.

  The refactor was checked by a fingerprint of the solver's and the card engine's answers on 219
  cards, byte-identical before and after, plus the full `test-solver.ts`.
- **Drill what a player cannot work out, measured by a naive player.** The learnability measure
  (`learnability.md`) says 86% of first intrusions are answered by a player who only chains the
  cards taught before, and that depth, not width, makes a card unlearnable. Plan, once the
  catalogue migration lands:
  - the trainer drills only the hard intrusions, grouped by answer, and a card with none keeps its
    drawing and one spot check;
  - a card whose depth goes past 3 non-obvious answers in a row goes to the end of the queue. The
    lead first proposed making it reference only; the owner's rule: a template is useless if the
    player cannot defend it, so a card nobody can learn to defend is not worth learning, and moves
    to the very end;
  - the card order rests on three measures: ease of learning (this measure), occurrence in real
    games (`data/occurrence.json`) and usefulness for proving other templates. A first usefulness
    count is how many cards' `see-also.json` entries name a card: fork 63, III1b 47, ziggurat 42,
    III2c 25, III2d 20, pivot II 19, 2nd row escape 2 18; everything else 16 or less. The owner
    then gave the order to this campaign (relayed on 2026-12-10 by the session working on the
    trainer's interface), see the next decision;
  - the ladder area gets its own card per row, since every hard intrusion of an escape lies there;
    this belongs to the ladder work.
  The measure is generous in places (it credits forks through templates) and strict in others (it
  does not know ladder pushes), so its tiers are a starting point, recomputed when those change.
- **A script sets the card order: `order.py`, next to this file.** The rules are in the
  templates README, "Card order": the owner's cards first, then the 2nd row ladder escapes, then
  value per effort, then the cards nobody can learn. `cards.ts` no longer reorders by category.
  The owner's wishes, relayed by the trainer interface session: order by usefulness from the game
  statistics; the ziggurat and about 3 important 4th row templates first (IV1a, "the triangle with
  2 stones", "the one with 2 stones on the 4th row, very narrow triangle"); then the 2nd row ladder
  escapes, before most 4th row templates. Choices the lead made, open to the owner:
  - the two descriptions were read as IV2d (its diagram is a triangle) and IV2a (both stones on
    the 4th row). IV2b was added too: it is the most attacked of the three (6.7% of games) and
    needs nothing memorised;
  - the value counts `attacked`, not `needed`, since the trainer drills defences, and uses all
    games, not only those between humans;
  - one proof that uses a card weighs as much as 1% of games. The weight is arbitrary; with it the
    fork, III1b, III2c and III2d come early because many proofs use them;
  - the previous stages put pivots, switchbacks and foldbacks after ladder creation and escapes, at
    an earlier request of the owner. Switchbacks and foldbacks still end up last, since they
    measure as unlearnable, except the basic switchback, a prerequisite of IV2m. Pivot II now
    comes 29th, after five ladder creation templates but before the 2nd row ones;
  - ladder creation 5th row (a) comes before rows 4, 3 and 2: it is the most attacked (61% of
    games) and needed nothing memorised;
  - a card comes after the cheapest set of cards that makes each intrusion of its defence easy,
    at every level (`alternatives.json`). With it, the 2nd row escapes (8) and (11) and IV1d come
    after what their defence needs, but the order still does not reach a fixed point
    (`learnability.md`, "Card order").
- **First intrusions skip the cells where Red keeps a known threat.** The owner noticed that a
  ladder escape's defence mostly asked about Blue moves that do not block the ladder, where Red
  just connects. Measured: 1,640 of the 1,884 escape items and 2,032 of the 2,454 template and
  pivot items were answered by one Red move that known templates connect. `intrusions` now keeps
  only the cells inside every known threat's area, or the smallest threat's cells if none are.
  Every 2nd row escape keeps one item, Blue's block. Items left: 299 for escapes, 841 for
  templates and pivots; about half are still easy, since the solver gives one chain per threat
  and another chain may avoid the intrusion. This is the first step of "drill only the hard
  intrusions" above.
- **A line ending on any fork of known threats was tried and withdrawn.** The owner's rule: a
  position where Red has an answer that connects by known templates, or by a fork whose templates
  do not overlap, is not hard. The measure's naive player N1 uses it. Commit 558f1a2 made the
  trainer end a line when no empty cell is in every known threat's area: simulated with the
  solver's answers, the questions on 10 cards went from 136 to 64 (pivoting template 4th row
  second: 86 to 22, first: 29 to 21). The owner then said this skips too much, above all a fork
  between two lines of templates, and that the trainer should only skip a Blue move after which Red
  connects by a stone that adds no template or fork to the chain already there. The owner's second
  rule, a Red answer forced because Blue's static cuts leave a single cell, changes little: on
  pivoting template 4th row first, the measure goes from 42 to 34 answers to memorise with depth
  5 either way, and 1 trainer question in 21 is forced; Blue's static cuts usually leave 5 to 15
  cells, of which 2 to 8 win. The number of questions depends a lot on the player's answers: the
  same card took 21 or 165 questions with two different winning answers from the solver.
- **Blue skips a move only where Red's answer adds links the player uses fluently.** The owner's
  rule: the trainer does not ask when Red could add one stone that connects directly, or that
  connects statically without adding a template or a fork to the chain already there. Skipping
  whenever Red has a static answer skips too much (a fork between two lines of templates is worth
  a question); skipping only where no template is on the path is too weak (Red has a bridge,
  threatens to connect, Blue plays elsewhere: too easy). Asked whether a new bridge made by the
  stone counts as a template, the owner made it depend on the player: a pattern ("direct", a stone
  touching what it joins, counts as one) becomes fluent after 10 answers that add only links of
  fluent patterns and of that one; direct connections come first, then bridges, then the
  ziggurat, and so on. Then, since nobody would notice a pattern the player loses, fluency became
  a spaced repetition item.
  - Implemented: `Solver.threat` connects Red after one stone with the links already on the board
    and the links of the stone whose pattern is fluent; `CardEngine.fluent` is the set. Blue plays
    only in cells that every such answer needs, for first intrusions too, and a line ends when no
    cell is in all of them. That replaces the direct fork, which needed the card "Fork of direct
    connections": with "direct" fluent it is a special case.
  - Pushing a ladder adds an escape link, so it is skipped only once that escape is fluent. Every
    2nd row escape keeps 1 first intrusion, Blue's block, once "direct" is fluent; before that,
    4 to 19.
  - Measured with the solver's answers (the lowest cell that settles the line by known cards,
    else the proof's move), arrival 0, the cards known being those before the card, questions
    capped at 2,000 per card: on the 170 template, pivot and escape cards that finished in all
    four runs within 40 minutes and stayed under the cap (41 slow cards and 6 capped switchback
    and pivot cards left out), the questions were 4,036 before, 15,442 with nothing fluent,
    8,348 with {direct}, and 5,247 with {direct, bridge}. First intrusions: 687, 2,151, 1,718,
    1,465 (templates 515, 1,501, 1,228, 1,017; escapes other than 2nd row 141, 436, 401, 364;
    pivots 19, 100, 77, 72; 2nd row escapes 12, 114, 12, 12). Most raised with {direct}: king a5-17
    758 to 1,264, edge template V2j 205 to 617, pivoting template 5th row d 886 to 1,298, edge
    template V2g 297 to 619, ladder creation 6th row (a) 186 to 488. Fewer questions on 5 cards
    with {direct} (where Blue used to play in the union of all threats' areas), on 37 with
    {direct, bridge} (ladder creation 6th row (d) 569 to 366, pivoting template 4th row b 86 to
    43). The old rule counted as easy any known template the stone made.
  - Choices the lead made, open to the owner: an answer practises the first pattern, in the order
    cards are taught, with which it connects at once (`practised`); an inferior answer counts; a
    lemma is never a pattern to learn, but a lemma already on the board is part of the chain. The
    10th answer makes the pattern fluent and schedules its first review from that answer's time
    grade. While due, the pattern counts as not fluent, so Blue plays the moves it would skip, and
    the next answer that practises it reviews it, and the set changes at once, so the next move
    that needs it is asked again only once it is due again. The owner asked that a card get
    shorter while it is played: a first intrusion still waiting is dropped once Blue no longer
    plays it. A failure ("Show me" included) takes fluency away
    from every pattern that a winning answer needs, among the winning answers that connect at once
    with fluent patterns and at most one other; their count goes back to 5 at most, not 0, since
    the player had shown them before. Counts live in localStorage (`hex-templates-fluency`) and
    survive a card sent back to learn. The menu's "Statistics" lists them next to each card's items.
  - Left as before: Blue's skip reads one chain per answer, so a Blue move inside every answer's
    area may still leave one by another chain.
- **Ladders are patterns, in Selinger's convention.** The ladder track agent wrote the
  definitions the trainer uses in `ladders-notes.md` ("The trainer's definitions"): a ladder is
  Selinger's L_k on the board, never a position that leads to a connection; an escape's ladder
  stone stands on its top + cell, and its proof positions come from Selinger's theorems 1, 5, 8
  and 11; "Red gets both ladders" in a creation template means one live ladder and one in hand,
  without the old one-push threats. Every escape proven before still is; 3rd row escape 17 and
  5th row escapes 6 and 7 are now proven. A general join by sub-search was measured (6th row
  creation templates 3 to 4 times slower, nothing new proven) and left out. Open for the owner:
  the foldback definition (the agent's own, with a 4-to-2 test after Selinger's theorem 6), a
  5-to-3 test, a finite test for creation templates, the + cells of foldback diagrams, and the
  general join. The owner found these too technical and delegated them to the lead, to revisit
  later; the decisions are in `ladders-notes.md` ("Decisions"): keep foldbacks as sequence cards,
  pass-robustness as the creation template test, and no general join. The card order is left to
  the next measure run, which re-measures every card on this code.
- **Ladder escapes are named like edge templates, at the owner's request:** ladder row, height,
  stones, letter ("Ladder escape 2-III1a"). Choices the lead made, open to the owner: the height
  is the diagram's, + cells and `*` cells included; a stone marked ↓ counts; the letters follow
  HexWiki's numbers rather than size, so that they do not move when an escape is added in the
  middle; parallel escapes and the escapes HexWiki gives as positions keep their names; ids keep
  HexWiki's numbers, so the player's progress is kept.
- **A ladder's join is a connection, not "templates chain the stones".** On ladder creation 5th
  row (f) the solver misses a ladder whose stone joins the template's stones only by a choice of
  two routes to two different groups; the test's minimax, which accepts any join Red wins with
  Blue to move, is right. Making the solver see it (a sub-solver per ladder) worked on 8,320
  positions, but slowed 6th row cards up to 3.5 times and needs the proof walkers and the trainer
  to treat the ladder as a link, so it moved to the ladder work. Meanwhile `test-solver.ts`
  checks two bounds: the solver must find every ladder whose stones touch, and must never find
  one the full minimax rejects; misses in between are counted, not failed.
- **Proof pages draw the threats the OR rule used.** They drew, per Red move, the solver's first
  chain, which on 129 positions over 60 pages left threats that all shared a cell while the text
  said they shared none. The solver now keeps each OR link's threats and the pages draw those.
  Side effect left as is: the ziggurat shows 3 threats, not the classic 2. Taking the smallest
  chain per move would give 2 but redraws nearly every page, at about 13 CPU hours; open to the
  owner.
- **Respect decisions the README records as the owner's.** Fixers report conflicts instead of
  overriding them.
- **Proof pages try more chains per threat (2026-12-11).** The owner saw IV1d's page miss Red's
  threat "bridge to the right, then the ziggurat": the solver gives each Red move its chain with
  the fewest links, here a single wider template. The page now also tries, per threat, the chains
  that avoid one cell of the first, and keeps cutting while a threat rules out a cell. Blue's
  moves that a threat rules out get no letter: Red answers by that threat. IV1d's root goes from
  4 lettered moves to 1. Tightening each threat's area to the cells after which Red has no chain
  left was tried first: sound, but it drew areas no single chain explains, and changed nothing.
- **The (a) ladder creation templates are no cards (2026-12-11).** Their start already meets the
  goal, yet the trainer drilled every intrusion, and on the 5th row (a) 5 of them leave Red lost
  ("Red had already lost here", seen by the owner). No defence is drilled when the start meets
  the goal, and the (a) entries are `drilledBy` Selinger's L_k cards, which drill the same cells.
- **Selinger's L2 to L5 are carrier cards (2026-12-11),** at the owner's request: no defence,
  the definition as the note. In the statistics an L_k is needed while no template connects its
  stone, and never makes another pattern unneeded, or it would hide every pivot and creation
  template.
- **Another escape of the row is not "wrong" (2026-12-12).** The owner drew 2-III1a in the
  stones exercise of 2-III1b and was told wrong. Such a drawing now gets "a valid escape too,
  but not the one asked", and the player tries again.
- **Creation templates are ladder links only when pass-robust (2026-12-12).** A creation
  template starts a ladder link only for the ladders proven to hold even if Blue plays outside
  the template (`data/creations.json`): 20 templates. The agent's regenerated statistics were not
  merged, since an older version of the statistics script produced them; they will be redone with
  the proof chosen by minimal knowledge.
- **Static proofs by minimal knowledge, then recomposed (2026-12-12).** Owner's remark: if the
  proof is chosen by learning order, composite templates never appear in it. Two columns: the
  proof whose latest card is earliest in the order ("needed"), then the same proof with the links
  that form a composite template, where it splits, replaced by it ("recognized"), which is also
  what the game page shows.
  Done on 2026-12-12. No template splits into a chain on its own position: the ziggurat, IV1a
  and the like are proven by the OR rule. So the OR rule counts as the templates its threats go
  through, and costs nothing itself. IV1a fell from 16% to 1.7% needed (15% recognized); the
  ziggurat and III1b stay needed because an OR link is not split further.
- **"direct" is fluent once the bridge card is learned (2026-12-12).** The owner was drilled on 14
  first intrusions of a switchback template, most answered by completing a bridge, because
  "direct" was not fluent or was due for review.

## Insights

- **The point of the solver is compact proofs.** It exists to find proofs small enough for a
  human to learn. Ideas for that, not started:
  - group Blue's intrusions by a Red answer that covers them all ("if Blue plays in this area,
    answer here");
  - drop intrusions whose answer a well-defined naive player finds alone;
  - rank cards by what is left: drill the defence, drill only recognition, or keep as reference.
- **A learned model could guide the search toward simple proofs.** The owner suggested training
  a model whose intuition steers the solver to the simplest proofs. A separate project.
- **Bridge ladders need regions with two edges**, so they come last among the ladder concepts.
