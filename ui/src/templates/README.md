# Template trainer

`templates.html` is a flashcard trainer for Hex patterns: edge, interior and pivoting templates,
ladder creation and ladder escape templates, switchbacks, foldbacks and inferior cells. It is a
separate page from the engine in the rest of this repository, live at
https://phlogistique.github.io/katahex-web/templates.html (GitHub Pages deploys it on every push
to `main`).

The player always plays Red, and Red's edge is at the bottom. An exact solver, running in a web
worker, judges every answer. SuperMemo 2 schedules the reviews.

This file records how the trainer works, the decisions taken while building it and why, what was
measured, and what is still open.

## Exercises

A card has one or more items. SuperMemo 2 schedules each item on its own.

- **Draw (templates).** The player paints the template's stones and carrier, by tap or by drag. On
  a drag, every cell the finger crosses takes the state of the first cell touched. Only the bridge,
  edge template II, the ziggurat, the wheel, the crescent and the trapezoid are drawn whole, because
  their names say their shape and a name like IV2c does not. Every other template is drawn half
  given, one way or the other at random each time, with the edge, the name, the goal sentence (see
  "Goals") and a ladder creation template's arrowed cells: given the stones, the player paints the
  carrier; given the carrier, the player places the stones, and marks the arrowed ones by tapping a
  stone again (a third time for the other side, on an interior template).
  A drawing that is not the card's template but connects is not a mistake: the trainer says which
  template it is, or "not minimal" if it holds the card's template or another one with spare cells,
  or else asks the solver whether Red connects in it, and the player tries again.
- **Defend (templates, pivots and ladder escapes).** Blue intrudes and the player answers, until
  Red is connected by templates the player already knows. Blue does not play where Red has an
  easy answer: a stone that connects Red at once by adding only links of patterns the player uses
  fluently (see "Fluency" below), the links already on the board doing the rest. Each first
  intrusion is its own item, but only those that every easy answer needs (`intrusions` in
  `engine.ts`); later Blue moves follow the same rule. When no Blue move stops every easy answer,
  the line is over, and the trainer shows them with a ★ each.
  Under the instruction, a smaller line recalls the goal ("Goal: Connect ...") or, for a pivot or
  a ladder escape, the card's note; drawings show it too. "Show me" rings the answers that keep
  Red connected and ends the exercise, as a failure (grade 0), like "Show me" on a drawing.
  In a ladder creation template, a ladder along the arrowed cells also ends the line.
  A ladder escape is defended from two of its proof positions (see `ladders.ts`), in this
  order: the ladder stone on the top + cell, where every other cell outside the ladder's is
  Blue's, then the longest ladder on its row, one column before it on the 3rd row, six on the
  4th row, two on the 5th row (more for escapes 6 and 7). On the 2nd row they are the same. The
  lemmas the player proves on the first settle the second's lines that reach it after Blue blocks
  and Red pushes, so only the lines that differ are asked again. Blue dropping the
  ladder to a lower row is one of the first intrusions. Red's earlier ladder stones and Blue's
  blocks are drawn behind the ladder stone. A switchback is defended only from the + cells: the
  point is easier to see in the smallest pattern (the owner's decision), so the card has no longer
  ladder and no run that connects the ladder back.
- **Solve (puzzles, for example Tom's move).** Red moves first, then the line goes on like a
  defence. A puzzle with several claims has one exercise for each, and a claim may have its own
  diagram: "Ladder past a blue stone" has the red stone ahead at four distances. There Blue plays a single line,
  his hardest moves, since the lesson is the first move. A puzzle's `reason`
  gives the rule in the introduction, and again once the exercise is over.
- **Sequence.** The player replays a numbered line. After a wrong move the trainer says so, plays
  the right one, ringed in green, and the line goes on.
- **Cells.** The player finds the empty cells of the card's claim, which the diagram marks with
  `*` or shades red (dead, captured or dominated cells, or the cells of a fork). A note that does not ask a question gets
  "Find the N cells the diagram shades red". After a mistake, the cells found are ringed in green,
  those missed in orange, the wrong ones in red. For dead cells, the trainer then says why they are
  dead. A card whose marked cells are all its empty cells
  (the captured cell patterns, the generous captures) has no cells exercise, only the kill one.
- **Run.** A defence of a ladder along red stones that `flanks.ts` draws at random: a row of
  four red stones, with a bridge in it or not, then the stone that stops the ladder, turned any way.
  Blue first blocks the ladder. All runs are one item. Most take 2 to 10 answers,
  but about 20 if the bridge comes first and B is on the ladder's row (F2 F1 F1 C2).
- **Carrier.** For ladder patterns, the stones are given and the player paints the region the
  pattern needs. A ladder escape or a switchback is drawn half given like a template, one way or the
  other at random: given the stones, the player paints the carrier and marks where the ladder comes
  in (→) and, for a switchback, where it goes out (←); given the carrier and the arrows, the player
  places the stones and marks ↓ the ones already connected to the edge. After a mistake the trainer shows the expected answer, with missed cells
  ringed in green and extra cells in red. Stones on the right cells with the wrong marks are
  ringed in orange instead, and so are cells with the wrong arrow, and the player tries again.
  Selinger's ladders L2 to L5 (see "Ladder creation templates") have only this exercise: given the
  ladder stone, the player paints the cells L_k needs empty. There is nothing to defend: Blue
  blocks or yields, and Red pushes. The card's note, Selinger's definition, is not shown during the
  exercise, since it describes the answer.
- **Kill.** On captured and vulnerable cell cards, Blue plays into the marked cells, shaded red, and the player
  answers so that Blue's stone is dead, until no Blue move there needs an answer. Unless the claim has
  a `space`, the trainer says that the answer is inside the shaded cells.

### Grades

`gradeOf` (`srs.ts`) turns what the player did into a SuperMemo grade: more than one mistake gives
1, one mistake gives 2, a clean answer gives 5, 4 or 3 depending on the seconds it took against a
"fast" time. A defence grade is capped at 3 if the player gave a wasteful answer (see "Inferior
answers" below). A grade under 3 makes the item due again in ten minutes.

**Early reviews.** If the player passes an item before its due date, its interval and easiness
change in proportion to the part of the interval waited: not at all if they practise again at once,
by half at halfway. A failure counts in full at any time.

**Learning failure.** When the player fails (grade under 3, "Show me" included) any exercise of a
card they are learning for the first time, the card goes back among the cards to learn: its items
are deleted, the session stops, and "Learn" starts it again from the introduction. A card already
learned, seen in a review, is not affected.

**Introduced.** A card counts as introduced (known to the solver, unlocking the cards after it)
once the player passes one of its defences, or any exercise if it has no defence. If the
player leaves before that, "Learn" starts the card again. From then on, its exercises not done yet
are due.

### Fluency

The owner's rule: Blue should not play a silly move after which Red just connects, but what is
silly depends on the player. A pattern, "direct" (a stone touching what it joins) included, is
practised by a correct answer that connects Red at once by adding links of fluent patterns and of
that one pattern (`practised` in `engine.ts`; the first such pattern in the order cards are
taught). After 10 such answers the pattern is fluent (`fluency.ts`, stored in localStorage under
`hex-templates-fluency`): at the start Blue plays even where Red then connects directly; once
"direct" is fluent, Blue stops playing there, then once bridges are fluent, where Red connects with
a new bridge, and so on. Links of the chain already on the board never count. The change applies
at once: to the line being played, and to the card's first intrusions still waiting, which are
dropped when Blue no longer plays them.

"direct" is fluent for good, with no review, once the bridge card is learned. The owner, on the
2nd-to-4th row switchback template (2): "it spent its time making me learn 12 bridge intrusions
where you just had to answer in the bridge". Before that rule, a card whose first intrusions were
listed while "direct" was not fluent, or was due for review, drilled every cell of its carrier
(14 on that card, against 1 once "direct" is fluent).

A fluent pattern is reviewed by spaced repetition, like an item: while it is due, it counts as not
fluent, so Blue plays the moves whose answer needs it, and the next answer that practises it
reviews it, graded by its time. A failure ("Show me" included) takes fluency away from every pattern
that a winning answer connecting at once needs, and its count goes back to 5 at most. The menu's
"Statistics" lists, per pattern, its own exercises and its use inside other templates.

**Introduction.** Under the card's note, the introduction says what the diagram's colours mean:
beige for the pattern's empty cells, grey for cells outside it, light grey
with an arrow for the cells of a ladder that comes in or goes out, the red band for Red's edge.

## Files

All under `ui/src/templates/` unless noted.

- **`hexboard.ts`** parses HexWiki's `<hexboard>` tags (size, edges, visible, contents with
  `R`/`B`/`E`/`S` modes, labels, arrows, `area()` polygons, lines and set operators).
- **`geometry.ts`** has the hex grid, mirrors and rotations.
- **`template.ts`** turns a diagram and a card's claim into a `Position` (region, red and blue
  stones, terminals, labels, shades) and a goal (`goalOf`).
- **`solver.ts`** is the exact solver: proof-number search, chain finder, mustplay, stored proofs
  (`proofOf`, `checkProof`).
- **`walls.ts`** finds Blue's cutting walls with Red's templates swapped to Blue.
- **`engine.ts`** wraps the solver for one card: `CardEngine` holds a full solver (every proven
  template) and a known solver (the templates the player has been introduced to, and the lemmas
  their lines proved), and answers the trainer's questions (does this answer win, is the line
  settled, which Blue moves to try, is this answer inferior, which parts are settled, which lemmas
  does a proven position give).
- **`worker.ts`** and **`client.ts`** run `CardEngine` in a web worker, behind an RPC. Each
  call names the card and what the player knows. The worker keeps each card's lemmas, and lives as
  long as the session: when the player leaves, it stops and a new one starts. If it
  fails, the page says so, the calls it had are rejected, and the next call starts a new worker.
- **`flanks.ts`** draws the ladders of the run exercise.
- **`kill.ts`** judges the kill exercise from stored strategies.
- **`cards.ts`** turns catalogue entries into cards
  (`cardOf`), orders them (`ordered`) and starts the note of every template, pivot and ladder
  escape with its goal (`goalText`).
- **`srs.ts`** is SuperMemo 2 and `gradeOf`.
- **`fluency.ts`** keeps how fluently the player uses each pattern (see "Fluency"); **`StatsView.vue`**
  shows it next to each card's own items.
- **`SavedProgress.vue`** exports the player's progress to a file and imports it, replacing what the
  browser has; **`progress.ts`** checks that a file is such an export.
- **`HexBoard.vue`** draws the board (fills, labels, rings, tints) and handles taps,
  holds and drags.
- **`TrainerApp.vue`** is the trainer page (`templates.html`, mounted by `main.ts`): home,
  sessions, and what is saved of them. `templates.html#card/<id>` opens a card.
- **`Exercise.vue`** is one exercise or introduction: it holds the state of the exercise, and tells
  the page its grade by an event.
- **`CatalogueApp.vue`** is the list of templates (`catalogue.html`, mounted by `catalogue.ts`): the
  whole catalogue, each entry linked to its card or marked "no exercise",
  sortable by how often each is needed or attacked in real games, and by how often the first
  static proof of a won game needs it or shows it (see "Static wins"). Cells patterns show no
  rates (they connect nothing), nor do most entries without claims.
- **`GameApp.vue`** shows a human game that a pattern wins, at the position of its first static
  proof, recomposed (`catalogue.html#game/<id>`). **`staticWin.ts`** finds and chooses those
  proofs, and replays PlayHex games.
- **`ProofApp.vue`** is the proof page (see "Proof page"); `catalogue.ts` mounts it for
  `catalogue.html#proof/<id>`. **`explained.ts`** loads its data. `page.css` holds the styles the
  three pages share.
- **`data/catalogue.json`** is the pattern catalogue (see below).
- **`data/proved.json`**, **`data/proved-offline.json`**, **`data/creations.json`**, **`data/proofs/`**,
  **`data/explained/`**, **`data/kills.json`**, **`data/answers/`** and **`data/see-also.json`** are generated by the scripts in `ui/scripts/`.

## Diagrams and coordinates

Every diagram is a HexWiki `<hexboard>` tag, copied as written. HexWiki counts `x` as the column
letter and `y` as the row from the top. The trainer converts to axial coordinates with
`c = x + y` and `r = rows - y + 1`, so `r = 1` touches Red's bottom edge.

**Grey shading means outside the template, always.** In 11 HexWiki diagrams grey highlighted the
pattern instead (trapezoid extensions, interior ziggurats, the ladder escape template page and a
few others). Those diagrams were rewritten in the catalogue so that grey means "outside" in every
entry. The owner asked for this explicitly: the ambiguity must be resolved in the data, not with a
side flag that every reader has to apply.

The board draws the diagram's edges where its visible cells touch them: Red's at the bottom and top
in red, Blue's at the left and right in blue. Only the bottom one matters to the solver; the others
are drawn so that corner patterns read right.

## Catalogue

`data/catalogue.json` was built by a subagent from HexWiki, David King's page
(https://www.drking.org.uk/hexagons/hex/templates.html) and Matthew Seymour's site. Each entry has
an id, name, category, source, a `hexboard`, `claims`, prerequisites, perhaps a `meaning` text, and
`suspect` when we think the entry is wrong, saying why. `exercise` names an exercise chosen by hand, which
the trainer gives whatever the proofs say: the positions where Red moves first are puzzles, the C4
foldback a sequence, the two forks, the red row that plays the edge and the cells with nothing to kill cells
cards, and Selinger's ladders carrier
cards. It has 398 entries today: 126 edge templates, 28 interior, 21 pivoting, 4 ladders, 27
ladder creation, 77 ladder escape, 35 switchbacks, 5 foldbacks, 59 inferior cells, 7 bolstered
and 9 flank templates.

23 entries, the core patterns from the bridge to the C4 foldback, were written by hand before the
rest of the catalogue was built. The entries are in teaching order (see "Card order").

**Ladder escapes are named like edge templates** (asked by the owner): the row of the ladder they
escape, a dash, the height of the diagram in Roman numerals, the number of red stones, and a letter.
2nd row escape 3 on HexWiki is "Ladder escape 2-III1a": it escapes 2nd row ladders, is 3 rows high
and has 1 stone. The letters follow HexWiki's numbers, and the ids keep them
(`ladder-escape-2nd-row-3`). A stone marked ↓ counts as a stone.

**The claims are what an entry states; the diagram is only its drawing.** The solver, the prover
and the trainer read an entry's meaning from its claims alone (`Claim` in `cards.ts`), with cells
named as in the diagram:

- `{ "connect": [["f1"], "edge"] }`: Blue moves first and Red joins f1 to the edge. Each group
  lists stones joined outside the diagram; red stones in no group are helpers. Without "edge", Red
  joins the groups to each other. `toMove: "red"` makes it a puzzle.
- `"pivot": "e1"` (with `connect`): or Red plays e1 and joins it to the edge.
- `"ladders"` (with `connect`): or Red gets a ladder along these cells; with two ladders in one
  claim, Red gets both (see "Ladder creation templates").
- `{ "escape": ["d5", "d4", "d3", "d2"] }`: the + cells (→ in our diagrams), edge first: a 4th row ladder arriving
  from the left at any distance connects, its stone reaching d2 at the latest (Selinger's
  convention, see `ladders.ts`). `grounded` lists stones joined to the edge outside the diagram;
  `"shift": 1` says the 5th row escape is proven by Selinger's theorem 11 with that shift (5th
  row escapes 6 and 7).
- `{ "find": ["b5", "c5"] }`: the answer of a cells card. If Red needs other cells to kill Blue's
  stones there, `space` lists them: `{ "find": ["b3"], "space": ["c3"] }`, the vulnerable cell of a
  bridge, which Red answers at the other one.

Several claims are stated each on its own: Red connects either stone at its choice (two stones on
the fifth row, and the edge templates IV2k, IV3c, V2e, V2f, V2g and V2i, whose HexWiki text says
so), or Red picks the side of its ladder. Each claim is a separate proof and a separate exercise,
in which an ↑ marks the claim's stone. An entry without claims states nothing the
solver can check: numbered lines, whole-board diagrams, seven inferior cells entries (two dead cells
that interact, cells that are not captured, the star decomposition, switch-domination, strong
reversibility, two equivalences of patterns), the ladder escape diagrams with no + cells, and
Selinger's ladders.

The claims were written from what the code read in the diagrams until then (the rules under
"Goals" below), so every stored proof still holds. In the file, each entry's claims sit on one
line.

Decisions about the data:

- **Ladder creation template 4th row (e) is suspect**: against one Blue intrusion the solver finds
  no answer for Red under any ladder definition we tried (its `suspect` field gives the line).
- **Other corner switchbacks are pivots**, cropped once the forced pushes are played: A is the last
  ladder stone, B the stone that ends HexWiki's line, two columns further right, two rows higher.
  Cells outside the diagram count as Blue's, so the corner's other edge needs nothing more, and
  the cells above row k between A and B are left out: the ladder back must not rest on them
  (Selinger's condition). This proves faster than the twelve templates' form below. The minimal
  carriers drop a few empty cells of the wiki's diagrams. B5 is stated from Blue's last block on,
  since with Blue to move one move earlier, yielding beats it. It gets no card: finding the answers
  to each of Blue's moves takes the solver up to a minute.
- **Foldbacks are stated like ladder creation templates**: Red connects the ladder stone, or gets a
  ladder two rows lower going back to the left. C4 foldback stays a sequence card, as an
  introduction. In the D5 and the 5th to 3rd row foldbacks, the ladder stone stands one column closer
  to the stones ahead than in HexWiki's diagrams, which drops a column of cells.
- **Parallel ladder escapes are puzzles**, since a parallel ladder leaves Red to move. Two stones
  joined outside the diagram are one group: either may reach the edge.
- **Tom's move is an edge template**, not a ladder escape (the subagent first filed it wrong).
- **Ladder escape diagrams have Blue's last ladder stone removed**, so that it is Blue's turn and
  the solver can check them like any template. The last red ladder stone carries the ↑, and the
  4th row ones got back the empty cells below the ladder.
- **Switchback templates are escapes that may turn the ladder back** (a `switchback` in the claim):
  the ladder arrives at the + cells from any distance, and Red connects it, or joins B to the edge so
  that a ladder two rows higher can run back: neither of the two cells between B and the ladder is
  Blue's, or Blue has the lower one and Red the upper one, after the ladder back's first push. This is
  what Red needs to connect with a red stone above the ladder stone. Selinger's theorems 12 and 13
  leave one distance to prove on the 2nd row, two on the 3rd (see `ladders.ts`). The cells above the
  ladder in the + column belong to longer ladders, so the diagrams leave them out.
- **Cells of two switchbacks:** 2-to-4 (6) has one cell that HexWiki's leaves out, and leaves
  out 8 of HexWiki's, besides the two above the ladder in the + column. HexWiki's holds too, but
  takes the solver too long for a card. The A3 switchback and 3-to-5 (1) have the same smallest
  cells, so the A3 card drills both.
- **Two switchbacks stay pivots,** a weaker claim without the ladder back: B3 without c1, where the
  solver does not decide the longer ladder within 30,000 positions, and A5, because Selinger has no
  such theorem for a 4th row ladder.
- **Second-order templates were removed** (six, one of them a ladder creation template). Their
  meaning says Red stays connected "even if Blue moves twice"; the solver only proves one Blue
  move, so the cards claimed more than was proven.
- **David King's a5-17 lost cell c5.** King's diagram marks it as needed, but the solver proves
  Red connects with a Blue stone there, also without the OR rule, in a proof of 133 positions
  that check-proofs.ts accepts.
- **Grey cells with an arrow show where a ladder comes in or goes out** (the owner's choice), in
  ladder escapes, switchbacks, ladder creation templates and foldbacks: the arrow is the way the
  ladder runs. They replace HexWiki's + and the letter B, and its red and blue shading. In a
  switchback, the ← cells are the two between the ladder stone and B. The arrowed cells are the
  ladder's, which needs them empty (`gates` in `template.ts`). Other diagrams may use arrows
  on empty cells for something else, which stay beige.
- **Arrows are written in HexWiki's syntax**, `arrow(12):c1`, in every diagram: 35 diagrams wrote
  them as the symbol, `↑:c1` or `→:(b1 b2)`.
- **Duplicates of the core patterns were removed** (21 entries) and their prerequisites point at
  the core ids. The three `fillin-*` entries stay: they are different exercises on the same
  diagrams.
- **In the domination patterns, Red has already played the dominating move,** marked A. Each card
  asks for the cells A captures, which is what the solver proves. Six of them have the cells and the
  stones of a captured cells card, so that card drills them (`drilledBy`).
  `capture-domination-1` does too, and keeps its card because it introduces domination.
- **Dead cell diagrams show more cells than HexWiki's** where HexWiki's leave no other empty cell:
  the player would have nothing to find. An equivalent pattern where a stone may change colour has
  that stone's cell empty instead, a dead cell, since the player can only mark empty cells.
- **No corner templates:** they come from the game of Y, where one group can connect to two edges
  that meet at a corner. Every corner of a Hex board joins a red edge and a blue one.
- **A capped flank's diagram has a red stone at its jumping-off point J,** which HexWiki leaves
  empty: the claim is that Red connects J once it has a stone there. The smallest two are the
  crescent and the bicycle.
- **The longest flank is a run card:** its exercise draws another flank each time (see "Run"). It
  also drills the long crescent, both long trapezoids, the scooter and the bicycle, which get no
  card. They keep their stored proofs, whose libraries include them.
- **The three other long flanks get no card** (`"exercise": null`): the solver proves them, but with 18 to
  22 empty cells each needs 9 to 22 exercises and up to 23 seconds to judge an answer. Nor are they
  lemmas: of the templates the trainer defends, only V2m has room for one, and its search takes as
  many positions with them as without. The other two flank templates without a card are beyond the
  trainer's budget.
- **Texts never mention coordinates**, because the board shows none. 40 meanings were rewritten
  ("the rightmost stone", "the red stone ahead of the ladder") and 15 cards renamed. Traditional
  names that contain coordinates, like "A3 switchback" or "D5 foldback", stay, because those are
  the names people search for.
- **Most entries have no `meaning`.** It is there only where it is the exercise's instruction or the
  pattern's definition, or says something that neither the diagram, the colour key nor the
  generated goal (see "Goals") does.
- **Data fixes found along the way:** the acute corner entry lacked its `E` mode letter (its labels
  read as red stones), and the bridge's vulnerable cell is now marked with `*`.

### How a catalogue entry becomes a card

`cardOf` in `cards.ts`:

- an entry with an `exercise` gets that card, or none if it is `null`;
- a `find` claim makes a cells card if `kills.json` has a strategy for it (see "Kill strategies"
  below). Dead cells, and captured cells where Blue's first move needs no answer, have none: their
  entries name the `cells` exercise, and `cards.test.ts` proves them, along with the claims of the
  entries another card drills;
- an `escape` claim listed in `proved.json` makes an escape card, with a carrier item if its
  diagram marks a region;
- a `connect` claim with a `pivot` makes a pivot card if proven; a switchback pivot card also gets
  a carrier item;
- another `connect` claim makes a template card if `proved.json` lists it;
- every other entry gets no card: the trainer shows nothing the solver has not proven. Templates
  and pivots in `proved-offline.json` are proven only with a budget far above the trainer's: the
  solver uses them, but they get no card, since the trainer could not answer a defence in time.
- an entry with `drilledBy` gets no card: the card it names drills the same thing, or is
  what remains once the entry's forced ladder pushes are played.

Today the trainer has 277 cards: 140 templates (21 ladder creation templates, 4 foldbacks), 11 pivots,
58 ladder escapes, 13 switchbacks, 4 ladders, 8 puzzles, 1 sequence, 1 run card and 41 cells cards.

## Goals

The goal is what the solver checks, and what the note of a template, a pivot or a ladder escape
says first (`goalText`). It comes from the claim's groups: `regionOf` joins the stones of each
group in the solver's region. The claims were written from the diagrams by these rules, which the
drawing exercise still uses to read the player's arrows. An arrow on a red stone says which side
that stone is connected to outside the diagram: ↑ (or ↗, ↖) the side opposite the edge, ↓ (or ↘, ↙)
the other one. The stones of one side are one group, and the goal is to connect the two sides.

- **No arrow:** every red stone must reach the edge, together. "Connect every red stone to the
  edge." The owner decided this reading for multi-stone templates without an arrow.
- **Arrows:** the stones marked ↑ must reach the edge, the other stones are helpers. "Connect the
  stone marked ↑ to the edge; keep the other red stones connected too if you can." With several ↑,
  "Connect at least one of the stones marked ↑, joined outside the diagram, to the edge."
- **No edge:** "Connect all the red stones to each other", or with arrows, one side to the other:
  "Connect the stone marked ↑ to the stone marked ↓" (King's bridge templates), "the stone marked
  ↖ to the stone marked ↘" (the hammock).
- **Pivot:** A reaches the edge, or B does after Red plays there: `[[A, EDGE], [B, EDGE]]`.
- **Either stone:** an edge template with red stones A and B connects either one, at Red's
  choice: one claim each.
- **Ladder creation:** the stones reach the edge, or Red gets a ladder along the arrowed cells
  (next section).

If an answer loses but keeps one stone connected, the trainer says it is a failure because only
one of the stones is connected.

Templates with a group of several stones are left out of the chain finder's library: they join
those stones to the other side only if the stones are already one group, which a pattern cannot
say. A stone marked ↓ in an edge diagram is already connected to the edge: only ladder escapes have
one, their claim lists it as `grounded`, and `escapeOf` (`ladders.ts`) grounds it.

## Ladder creation templates

A ladder creation template is proven if Red, with Blue to move, ends connected or with a ladder
along the arrowed cells. "A ladder" is Selinger's ladder pattern L_k from HexWiki's "Theory of
ladder escapes": a red ladder stone on row k (2 to 5), joined to the template's stones, Blue to
move, and these cells under it not Blue's: 1 on row 2, a triangle of 3 on row 3, of 6 on row 4,
and on row 5 a triangle of 10 plus 3 cells to its left. `ladderGoals` in `template.ts` turns that
into goal alternatives whose extra cells are "clear": Blue must not own them, Red need not. The
ladder stone may stand:

- on an arrowed cell;
- just before an arrowed cell of its row, with that cell and the arrowed cells below it clear too.
  The diagrams marked (a) are such a ladder already: they get no card, since Selinger's L_k cards
  drill the same cells.

The goal is a pattern: Red has won the moment such a ladder is on the board (see
`ladders-notes.md`).

The ladder stone may be joined by templates, as long as their carriers avoid the clear cells.
Joined otherwise, it is a ladder all the same, but the solver misses it: Blue takes a clear cell
before Red's stones touch. In 5th row (f), with Red on b3, d3 and d4 and Blue on e2, b4 and c5,
Red joins d3 to the template's stones by d2, or else by c3 and b3's bridge, which no template
shows.

With a ladder on each side, HexWiki's shading says who decides, and the claims say it too:

- **Shaded alike: Red gets both.** Red ends with a ladder on one side and, on the other, a ladder
  in hand: an empty cell next to a red stone joined to the template's stones, where a red stone
  would be a ladder (or a ladder there already). The two need different cells (`bothGoals`). One
  claim with both ladders: one proof, one exercise.
- **Shaded differently: Red picks the side.** One claim per side: each is a separate proof and a
  separate exercise.

Not proven: 4th row (e) (see its `suspect` field), and 6th row (c), which exceeds the trainer's
budget. `ladders-notes.md` has the background.

**As links.** `prove-catalogue` also proves each ladder of a proven template, on each row of its
arrowed cells, *pass-robust*: Red keeps the claim with that ladder alone, on that row alone, even
if Blue may play outside the template, a ladder counting only before Blue does (`robustSetupOf` in
`engine.ts`). It writes those ladders to `data/creations.json`. The solver then joins the
template's stones to the edge when the template's arrowed cell on that row is followed by empty
columns and an escape of that row (`Solver.escapeLinks`; `ladders-notes.md` has the proof). 21 of
the 25 proven templates have such a ladder, and the solver uses 20 (5th row (f) joins two stones
outside its diagram); 4th row (b), 5th row (b), 6th row (b) and (d) need two
rows at once, which needs the lower-row use of escapes.

## Card order

Each card comes after its prerequisites, otherwise in the catalogue's order.
`notes/quality-campaign/order.py` sorts the catalogue; rerun it with `--write` from this folder
after the statistics or the learnability measure change. The order is:

- **The cards the owner asked for first:** the bridge, edge template II, the fork, the ziggurat,
  IV1a, IV2a, IV2b and IV2d.
- **The 2nd row ladder escapes** that a player can learn. The owner finds them easy and wants them
  before most 4th row templates. In `data/occurrence.json` they are rare (2% of games or less),
  because a ladder must arrive at them, so the score below would put them later.
- **Selinger's ladder L_k** comes before the ladder escapes of its row, since they are defined
  from it. Its effort is 1, like a cells card's.
- **Every other card a player can learn,** by value per effort. The value is the percentage of
  PlayHex games where the opponent attacks the pattern while it is needed (`attacked` in
  `data/occurrence.json`), plus one per other card whose stored proof uses it
  (`data/see-also.json`). The effort is 1 plus the levels of the card's hard answers summed
  (`effort` in `notes/quality-campaign/learnability-cards.txt`; see "Answer hierarchy" in
  `learnability.md`).
- **Last, the cards a player cannot learn** (no effort: hard answers deeper than 3 levels or
  levels summed above 12) and the cards that were not measured, by value. The owner's rule: a
  template is not worth learning if its defence needs many non-obvious answers.

A card also comes after the cards that make its defence easy.
`notes/quality-campaign/alternatives.json` lists, for each first intrusion that the naive player
of the learnability measure answers when it knows every other card, the smallest sets of cards
that let it answer (`scripts/alternatives.ts`). Where even that player cannot answer, it lists
the intrusions after the full solver's answer instead, down to 3 levels, except for cards that
nobody can learn. When `order.py` places a card, for each of these
intrusions that no set placed so far answers, it first places the set of learnable cards that is
cheapest to learn (the sum of their efforts). If every set holds a card nobody can learn, the
intrusion stays hard, and `order.py` says so.

The learnability measure depends on the order, since a player knows the cards before the current
one. The committed order is the one `order.py` made from the first of two measures; the second
would still move a few cards (see "Card order" in `notes/quality-campaign/learnability.md`).

The home page shows the cards by category, or in the order they are taught (a switch, in the URL
as `?order=taught`). A locked card says which cards it comes after. The page counts the cards
learned and, after a session, the exercises passed in it.

Every view has a URL and a history entry, so the browser's back and forward buttons move between
them: the trainer's list and a session (`#session`, which a reload turns back into the list), the
catalogue's choices (`?games=`, `?category=`, `?sort=`), a proof page and each position in it
(`#proof/<id>/<groups>`), and a game page and each game (`#game/<id>/<game id>`). The catalogue's
search is in the URL too (`?search=`), without a history entry per letter typed.

The order is not a topological order of what the solver needs. It follows the declared
prerequisites. Templates cannot prove each other in a circle, since a lemma must fit inside the
carrier, so a topological order exists; the proving script uses it (smallest first). The possible
exception is templates about theorems on templates. 44 cards come before Tom's move, 23 of
them templates.

Notable prerequisites:

- **The ziggurat by default.** An edge, ladder creation, ladder escape or pivoting template with
  no prerequisites comes after the ziggurat (`AFTER_ZIGGURAT` in `cards.ts`), unless the ziggurat
  needs it (edge template II).
  Otherwise 139 cards were open on the first day, while the ziggurat was not, and a defence could
  end on edge template III2b before the player had learned the ziggurat.

- **Fork of direct connections** (`direct-fork`) comes after the bridge and edge template II: on a
  3x4 board the player finds every cell where one stone connects at once (a2, b2, c2). Two of them
  that do not overlap make a fork.
- **Fork** (`fork`) comes after it: on the ziggurat's diagram, the player finds the two cells
  where a stone connects through known templates whose cells do not overlap (b2 and d2).
- **The ziggurat** lists Fork as a prerequisite.

## The solver

`solver.ts`, with a budget of 20,000 positions (`BUDGET` in `engine.ts`). An answer the solver
cannot decide in its budget is not graded ("I could not check this move in time").

- **Proof-number search** (DFPN, depth-first proof-number search, as in MoHex), with a
  transposition table keyed by a compact state string. It reads first the lines where the
  opponent has the fewest sensible answers. This change gave almost all the speed.
- **Dead cells** are filled with Blue first.
- **Chain finder:** Red is connected if template instances with disjoint carriers chain the goal's
  ends (the AND rule of virtual connections), plus "double links" (two common empty neighbours).
- **OR rule** (full solver only): two groups are joined if some Red moves would each join them,
  through cells with none common to all of them. A move joins them by touching them, or through
  templates whose carriers do not overlap.
- **Pivots as links:** a proven pivot joins its stone A's group to the edge if a Red stone on B
  would join that group too (by touching it, or through one template), through cells outside the
  pivot's. Blue moves first; Red either connects A, or plays B, connects B to the edge, and B
  joins A's group. Pivots are never Blue walls. The known solver uses the pivots the player
  learned.
- **Ladders as links:** a red stone on rows 2 to 5 joins the edge if a ladder from it runs
  through empty columns into a proven ladder escape, or stands on its top + cell. The ladder may
  have any length (`ladders.ts` explains why). The ladder may also start from the arrowed
  column of a pass-robust ladder creation template (see "Ladder creation templates"), joining the
  template's stones to the edge. The known solver uses the escapes and creation templates the
  player learned.
- **Ladders turned back:** a red stone on row 2 or 3 joins the edge if a ladder from it runs through
  empty columns into a switchback, and if B, where the switchback turns it back, would join the
  same stones (`Solver.switchbackLinks`). Every other group joined to the ladder stone, apart from
  those cells, then joins the edge too. In a switchback's own run, the known solver does not use
  it, so that the player plays the ladder back.
- **Ladders run along red stones:** a 2nd row ladder along a red group joins it, whatever its length,
  if the ladder ends where its stone touches the group, or a red stone ahead that the group already
  joins (`Solver.runLinks`). The floor may go on along any red group
  a bridge away from it, and the ladder stone may step or jump by a bridge to follow. The known solver does this
  once the card "Ladder along your own stones" is introduced. Stored proofs do not use it.
- **Any red group plays the edge:** each edge template (not pivots or ladders) is placed anywhere
  in the region, in all 12 symmetries. It holds if every cell of its bottom row touches, or is in,
  one connected red group, or the board's edge: a stone there then touches that group as it would
  the edge. The solver that knows only the player's patterns does this once the card "Your own
  stones as an edge" (`own-edge`) is introduced; before, only the board's edge counts. Blue's
  walls still ask for a full row of blue stones. A region can also have a top edge (`topRow` in `Region`), a row of red stones the
  solver treats as one group; edge templates, pivots and ladders are then also placed upside down
  against it. `scripts/static-wins.ts` uses it for the whole board.
  Instances are indexed by their first stone.
- **Blue's mustplay:** after each Red move that would connect outright, Blue must answer inside
  that threat's area (the move plus its carrier). The intersection of all those areas is Blue's
  mustplay; if it is empty, Red wins.
- **Red's mustplay:** from Blue's cutting threats: Tarjan bottlenecks, bridge cuts, and Blue's
  walls.
- **Blue walls (`walls.ts`):** Blue cuts a stone from the edge if it joins the outside on the
  stone's left to the outside on its right without crossing the line above the stone. Red's
  templates, swapped to Blue, chain those walls. Placements are indexed by their first stone.
  A stone joined to another outside the region gets no wall: cutting it alone cuts nothing.
- **Stored proofs:** `proofOf` gives the winner's move in every position the proof reaches, keyed
  by the difference from the start position. `checkProof` checks it by plain play, so that a
  wrong static rule cannot pass its own proofs: the winner plays the stored moves, the loser tries
  every empty cell, dead cells included. A line ends where Red is connected or cut, or where the
  static rules find a win that a plain minimax confirms: each link of Red's chain alone on its own
  cells, every other empty cell Blue's (the AND rule), or Blue's bridges or wall on their cells.
  A link or a wall of more than 12 cells is taken as the rules say. After a loser move the search
  never looked at, the winner plays a move after which such a win is confirmed, or else the
  search's move.

### What was tried and removed

- **Forced lines (ladders) as threats:** a Red move counts as a threat if Blue then has one move or
  none, recursively. It halved the positions read but tripled the cost per position, so it was
  removed. It would need an incremental computation.
- **A "pass trick" with proof carriers:** slower (the carriers were too coarse), removed.
- **Computing each move's threat from its parent position** (groups and template matches found
  once per position, then merged for each Red or Blue move): no faster than starting over, because
  most of the time goes into the double links and the chain search, which still run per move.
  Not kept.
- **Proof-number tuning** (the 1+ε trick, initial proof numbers from Red's distance to connect):
  between half and twice the positions depending on the template, with no consistent gain.
- **KataHex for move ordering:** not needed once the search was proof-number based, and too heavy
  for a browser. Dropped.
- **Ordering Blue's tries strongest first in the trainer:** finding which tries are strongest means
  finding every winning answer to each, 6 to 24 seconds per position on Tom's move. Not done. It
  could be precomputed offline per card. Sorting the tries by how many of Red's known threats they
  cut, a cheap stand-in, lost in both directions with the measurements below (Lemmas): most
  cuts first took 50 answers instead of 35 on IV1a's second order and 115 instead of 86 on
  IV1b's; fewest cuts first took 27 on IV1a but 31 instead of 10 on Tom's move with "once your
  answers settle one part". Not kept.

### Correctness checks

- The solver agrees with a naive exhaustive search on every small card, on 4,352 positions from
  catalogue diagrams up to 16 empty cells with random added stones.
- The walls agree with the plain cut test on 12,000 random positions.
- `solver.test.ts`, part of `npm test`, compares the solver with a plain minimax search on 1,800
  positions in random regions of 12 to 27 cells, in a few seconds. With double links allowed one
  common cell instead of two, it reports 351 failures.
- `scripts/check-proofs.ts` checks the stored proofs by plain play (see "Stored proofs" above), so
  a proof built on a wrong static rule fails. With a bridge that needs one of its two cells only,
  the search proves 28 positions of 7 small templates that Blue wins; the plain check rejects all
  28, where the replay it replaced accepted them. It still takes from the static rules the links
  and walls of more than 12 cells: on 156 templates, 16% of Red's links and 0.2% of Blue's cuts.
- `scripts/test-solver.ts` keeps the comparison with a plain minimax search (2,712 positions up to
  12 empty cells). It found that edge templates were placed on the bottom row of diagrams without
  an edge, so two stones that each reached that row counted as connected; edge templates now apply
  only where there is an edge. The stored proofs still checked after the fix.
  For a ladder goal, the minimax counts the ladder stone as joined to the stones when Red wins that
  connection with the empty clear cells Blue's, so it does not use the solver's templates. It
  agrees with the solver on the start of 4th row (b) and four other ladder creation cards that
  Blue wins if the stones must touch. So on a ladder goal the solver must win at least where the
  minimax with touching stones wins, and at most where this one does; between the two it misses a
  ladder (see "Ladder creation templates").
- A dominated answer always lost nothing: across 222 winning answers, 31 are flagged as dominated
  and every dominating cell also wins. A ladder's clear cell is never flagged: the cell that
  touches more leaves it to Blue, who may break the ladder there. This is a precaution: on the
  ladder creation cards of up to 10 empty cells, with every way of adding up to 4 stones, the 1,631
  clear cells it would have flagged all lost nothing.

**The walls bug.** The walls picked the wrong side for outside cells when the outer edge runs
slanted under the stone (irregular diagrams like "long span at the edge"), and reported a cut with
no Blue stone on the board. It could only reject good answers, never accept bad ones; it gave 13
wrong verdicts on small catalogue diagrams. Each side of the outside ring is now found by flood
fill from where the ring crosses the line above the stone.

**The Tom's move experiment.** At the owner's suggestion, a subagent solved Tom's move by
reasoning only, to see if it did something the solver didn't. It concluded that d3 loses to Blue
c4. The solver said Red wins with e2 (connected to the edge by IV2b with d3, and to b2 by a double
threat). HexWiki gives exactly that line, and an exhaustive check of all 19 Blue replies confirmed
it. The subagent's method (intersect Red's threat areas, look for Blue's strong cuts) is what the
solver already does; it missed a threat built on a larger template.

### Speed

- Each position cost 0.2 to 0.5 ms before any red group could play the edge, and costs up to 1.4
  times as much since. Some proofs got shorter (V2h: 873 positions instead of 2,688), and
  `bench-solver.ts` takes about the same time in all.
  The rest of the time is spread over the double links, the chain search, the red groups and the
  cut tests, none above 12% of the total.
- **Captured cells, tried and not kept so far.** A red stone on the 2nd row with both cells under it
  empty has captured them: if Blue plays one, Red's other one kills it. The trial filled every such
  pair between the same two red groups with Red. It agreed with the solver without it on 606,628
  random positions, 226,151 of which had captured cells. On the 170 catalogue problems that both
  decided within 1,500 positions each, it searched 12,438 positions instead of 20,295, in 52 seconds
  instead of 65, and 9 more problems got a position decided. But the slowest 4th row escapes took as
  long or longer, and V2h and a king template more positions. `checkProof` and the test for dead
  answers must not use the rule: 102 of 111 proofs failed a check that did, and all passed one that
  did not.
- The search reads 10 to 30 times more positions than the proof it finds. Over the catalogue's
  proofs (validity only, up to 40 empty cells), it read 455,000 positions.
- **The warm-up** (`warmUp` in `worker.ts`) finds Red's winning answers in the exercise's first
  position while the player thinks: 0.1 s on IV1a and IV1b, 3 s on Tom's move and V2g on the
  machine that ran `scripts/bench-solver.ts`. It judges one empty cell per worker task, so the
  player's answer waits for one cell, not for all of them: on Tom's move, a right answer played
  0.8 s in was judged in 0.8 s, against 3.5 s when the warm-up ran in one block. After a wrong
  answer the trainer says so at once, and rings the right answers when the warm-up ends.
- **Stored answers.** `data/answers/` holds Red's winning answers in the first positions of the slow
  cards, and how Blue cuts after each losing one: after each first intrusion, or at a puzzle's start.
  There is a file per card, which the worker loads with the card. It then judges the player's first
  answer, and shows Blue's cut, without a search (`useAnswers` in `engine.ts`). On V2g, a right
  answer played at once is judged in 0.1 s, against 11 to 123 s without them on a busy machine with
  4 processors (IV1a: 0.1 s against 1.2 to 1.7 s; Tom's move: 0.2 s against 4.4 s).
  A position that is not stored is searched as before. Later positions are not stored: in two lines
  of V2g, the answers to Blue's second move took 4 and 22 s of CPU.
- A thin bar at the bottom of the page shows the solver working: the warm-up's progress, or a
  sliding segment for other calls. It appears only after 0.3 s, so quick calls do not flash it.
- Listing a session's exercises takes the solver up to 5 s (David King a6-10): a banner says
  "Preparing the exercises..." meanwhile. A defence or puzzle shows its instruction at once, and
  takes answers once the solver has loaded the card (2.6 s on Tom's move).
- IV1a: worst answer under 0.5 s. IV1b: about 0.6 s. Tom's move: every first move decided in 4 to
  7 s; the trainer warms the solver up when an exercise starts, after which an answer takes under
  15 ms.
- V2g, V2h and V2j take up to 8 s for the first proof.
- **41 catalogue templates and pivots get no card**, as the trainer could not judge the player's
  answers: 29 edge templates (IV1c, IV2n, two stones on the fifth row and most of rows 5 to 7, 24 to
  98 empty cells) and 12 pivots (5th and 6th row, the two weak pivots).
  - 13 are proven. V1d takes only 470 positions, and its proof has 8 answers, but on its 48 cells
    Blue's cut after a wrong answer takes too long to find. The others take more than the trainer's
    budget, up to 20 minutes (6th row pivot b): IV1c, IV2n, V2n, VI2a (37,000 positions), two
    stones on the fifth row, 5th row pivot b, 6th row pivots b, e, g and h and the two weak
    pivots. All but V1d and VI2a are in `data/proved-offline.json`: their minimality proofs would
    take hours.
  - 5th row pivot c, 6th row pivots a, c, d and f, IV1e, IV1f, VI1a and V2o are not proven within
    2,000,000 positions (an hour to five hours each). The others, all over 49 empty cells, are not
    proven within 2,000 to 5,000 positions.
  - **11 were measured, and look too long to learn:** the proven ones but V1d, IV1c, VI2a and two
    stones on the fifth row. For a player who knows every card, reads forks and splits the connection
    in two, we found no defence with at most 3 hard answers in a row, the limit of `learnability.md`
    (see "Cards too long to learn" there). Nothing was measured on the 28 that are not proven.
- A 7x7 whole-board position ("Tom's move: bridge-first position") was still running after 15
  minutes.

## How the trainer judges and shortens a defence

The defence loop is in `Exercise.vue`. After each Red answer:

1. **The solver checks it wins.** If not, it is a mistake, and the winning answers are ringed, except inferior ones (next step).
   A second board shows why the move fails (`blueCut` in `engine.ts`): the moves of Blue's cut, and
   the pairs of cells Red cannot both get.
2. **Inferior answers.** If the answer wins but is dead, captured or dominated (every neighbour of
   it, except the better cell, is a neighbour of the better cell), or if another answer keeps more
   stones connected, the trainer says so, rings the better cells and caps the grade at 3. The owner
   wanted this explicit: "OK you connected, but you played a provably inferior cell".
3. **"Completed: X."** If the answer completes a known template, the trainer names it, even if the
   line goes on.
4. **Is the line settled?** `knownStatus` asks the known solver whether Red is connected by
   templates the player knows (chain), by a direct fork, or by a split (below). If so, the trainer
   colours each template's cells, names them in the legend, and the line ends.
5. **Otherwise Blue intrudes again**, inside the known mustplay. Blue's other sensible tries wait
   on a stack; the player defends each later, from the position where Blue had the choice ("Blue
   tries another move (N waiting)").

A defence stops after 30 answers (`MAX_ANSWERS`), and says how many moves Blue had left to try.

**Full runs are one line.** In the run of a flank, Blue plays one line to
the end and has no other tries: those belong to the card's other exercises. The owner's rule: Blue
should not make the player answer "stupid" moves, such as letting Red connect directly, or pointless
bridge intrusions. So among the moves outside the settled parts, Blue plays the one that leaves Red the
fewest right answers (`hardest` in `engine.ts`), or the best found in 2 seconds. With simulated
right answers, a flank's run takes 2.

### Known templates only

A line ends only on templates the player has been introduced to, minus the current card. A
template not yet learned cannot end a line, because the player has not shown they can defend it.
Using every template would shorten the defences a lot but teach less; that design was not chosen.

### Forks

- **Only forks of easy answers end a line:** empty cells that each connect Red at once by adding
  only fluent links, with no cell common to them all. A fork whose answers add other templates is
  played out. The owner's reasoning: before the trainer credits a fork that completes templates,
  the player must have shown they can complete those templates.
- Two groups sharing two empty cells end a line only if they form a real bridge.

### Pruning Blue's tries

- **Symmetries.** Blue tries one intrusion per symmetry class of the position (the wheel has 2
  instead of 4, IV1b 11 instead of 22).
- **Template ✓ (`settleOthers`).** When an answer settles the line by known templates, the cells
  outside their carriers get a ✓. Waiting tries there are dropped, and pending items on those cells
  get the same grade. On the ziggurat, 8 intrusions take 3 answers.
- **Solver ✓ (`settleTries`).** After a correct answer, the solver checks whether the same Red
  move also beats each of Blue's other tries from the same position. Those tries are dropped and
  marked ✓. This is the trainer's definition of "equivalent" tries. The check stops after 2 seconds,
  and the tries it did not reach stay.

Both ✓ mean the same, and one sentence explains them: "This answer would also have worked had Blue
played at a ✓".

### Splitting the connection

The AND rule applied to links the player has not learned as templates: if Red's connection goes
through an intermediate red group X, and the links "stone to X" and "X to edge" each hold in areas
with no common cell, Red answers every Blue move in the part Blue attacks.

- **Static split (always on).** A line ends when the connection splits at a red group into two
  links, each already settled by known templates or a direct fork, with disjoint areas.
- **Settled parts (`settledParts` in `engine.ts`).** After each answer, and before Blue's first
  move, the trainer looks for templates the player knows, ladders with their escape, and lemmas, that
  join Red's groups through cells apart. A part is settled if Red still wins when those groups count as joined and Blue owns the
  part's cells. Blue does not play there, whatever the number of parts: Red answers inside the part.
  An intrusion into a bridge that also threatens something else stays, since Red loses without its
  cells. The search for parts stops after 2 seconds; a part it had no time to judge is played as usual.
- **What the player sees.** A settled part gets its colour and its name at once and keeps them in
  the final picture, so the solution builds up on the board. A template has one colour per exercise. Holding a coloured
  or ✓ cell says why Blue does not play there, as a tap does once the line is over; a tap in the
  middle of a line plays there, as on any cell.
- **What we replaced.** One part was dimmed at a time, only after an answer and only for two links
  through one red group. In a switchback, Blue then played into every bridge. In simulated
  defences (right answers chosen by the solver, every earlier card known, the same choices before
  and after): all of a switchback's first intrusions took 12 answers, now 6 (2-to-4 (2)), 32 and now
  10 (2-to-4 (6)), 32 and now 8 (3-to-5 (2)); the 4th row pivot (a) 21 and now 9, V2g 39 and now
  28. 2-to-4 (8) still reaches 30: played without a limit it takes 150 to 180 with lemmas (240 to over 400 without), since Red turns the
  ladder in an area 7 cells wide where Blue has up to 18 tries in one position. We found the parts in 0.7 seconds at most.
- **Pivots and ladder creation templates too.** Their goal has alternatives: A to the edge, or
  B to the edge. With the former splits, the longest run of hard answers we found in a defence (see
  "Answer hierarchy" in `learnability.md`) dropped from 3 to 2 on the 4th row pivot (b) and from 1 to 0 on (c); it stayed at 2 on (a).

A version where the player first proved a link chosen by the trainer, with the area built from
the player's lines, was tried and removed: the union of all lines covered all 23 empty cells on
Tom's move, leaving nothing for the second link. So was a mode where the solver picked the
smallest area for the first link and the player defended the two links one after the other: it
saved no answers on Tom's move beyond the other options.

### Lemmas: the connections the player's lines prove

The owner's idea: once the player has defended a connection, they should not have to defend it
again, in this exercise or in the card's other exercises, and a part of it should count wherever
it comes back.

**Nodes.** Every non-settled Red answer opens a node: the goal, the position, the cells used so far
(starting with the threats that justify Blue's mustplay) and the number of Blue tries still open.
When a line ends, its cells (the moves played and the cells of the templates, lemmas or fork that
ended it) are added to every ancestor. When all of a node's tries are done, `learn` (`engine.ts`)
turns the node's position and cells into lemmas:

- **Check.** The solver checks that Red wins with Blue owning every other cell. Some of Blue's
  tries were not played out: those settled by a ✓ (as the owner specified, their cells are not
  added), those outside Blue's mustplay, and those symmetric to a try that was played (for these,
  the cells of the lines are added with their images under the position's symmetries). They may
  need a cell no line used; the check rejects the position then. The solver only ever checks the
  player's cells, it never adds any: if it found lemmas by itself, the player would have nothing to
  do.
- **Shrink.** The solver gives Blue each cell in turn and keeps it Blue's if Red still wins, then
  each stone but the ends, then each cell again. A small lemma fits more positions.
- **Cut.** For each red group between the ends, and the edge, the solver shrinks one link (end to
  group) inside the cells, then checks that the other link holds in the cells left. Both orders are
  tried. If one works, the two links are lemmas instead of the whole, each cut again in turn: a
  connection A, M1, M2, B gives A to M1, M1 to M2 and M2 to B. One way to share the cells is tried
  per group and per order, not every partition of the cells, which grows exponentially with their
  number. A `learn` makes at most 8 cuts (`MAX_SPLITS`).
- **Nothing in vain.** Once Blue has no other try and no other first move left on the card, a line
  records no lemma, which spares the player a wait of up to 2 seconds (`LEARN_ALL_MS`).
- **Nothing known twice.** A lemma that the player's templates and earlier lemmas already chain is
  not recorded. A whole that its links chain is not recorded either.
- **Several goals.** In a switchback, a pivot or a ladder creation template, Red may win one of
  several goals: for a switchback, connect the ladder stone, or turn the ladder back. If Red can
  win a single one, the lemma joins that goal's stones. If Blue chooses which, the lemma keeps the
  goals Red can still win (`goal` in `engine.ts`) and holds on its own cells only, neither moved
  nor mirrored. A cut then goes from a red end to the group, and from the group to one of the goals.

**Use.** A lemma is a pattern for the chain finder, like a template: the stones it joins, its other
stones as helpers, its carrier. It is placed wherever it fits, turned or mirrored. A lemma with a
cell on the row next to the edge may need the edge to join its groups, so it stays at the same
distance from the edge (`nearEdge` in `solver.ts`). So a lemma ends a line,
combines with templates and other lemmas by the AND rule, counts in Blue's mustplay, and settles a
part. The legend names it "your lemma N".

**Scope.** All the exercises of a card during a session, from "Learn", "Practise" or "Review" to the
next one: the worker that keeps them stops with the session. Before, each exercise
started with no proofs. The owner: "from the user's point of view, why would every first Blue stone
come with different rules than every second Blue stone?"

**Display.** When a line records lemmas, the message gives their numbers, and the card's lemmas are
drawn below the board, each on its own cells only, the stones it joins ringed, the new ones
highlighted. One that holds on its own cells only is drawn on the whole board, the other cells greyed.

**Measurements,** from before the settled parts, when a setting split a defence once. A script
played the solver's winning answers in the browser, every exercise of a card in one session, with the same order of first intrusions before and after lemmas (three
orders), the cards placed before the card known. Counts are answers before, then after.

- **IV1b:** with the split setting off, 107 in each order before; 34, 86 and 35 after. With "once
  your answers settle one part", 93 in each order before; 28, 64 and 29 after.
- **IV1a:** 16, 21 and 16 before; 16, 35 and 16 after, in both settings. In the second order, at
  the position where they part, Red has two known threats with no common cell, one of them direct,
  so Blue tries every cell of either. With lemma 1 known, Red has a third threat, listed first, and
  Blue tries the same 8 cells in another order. Its new first try needs a longer line, and the
  same answer settles fewer of the other tries with a ✓.
- **Tom's move:** 31 before and after with the setting off; 10 before and after with "once your
  answers settle one part". Lemmas are recorded, but none ends a line (see the open items).

**Settled parts.** Blue's tries in a settled part are not played, so the node's cells start with the
part's: the lemma needs them.

### Measurements on Tom's move

Playwright played the solver's winning answers in the browser, with the cards placed before Tom's
move known. We took these before the settled parts.

- **Without pruning, uncapped:** more than 400 answers. A count of the lines as the trainer walks
  them gave 17,175 answers with known templates only; with all 108 proven templates known it only
  dropped to about 10,800, so missing templates were not the problem.
- **With forks through templates counted as settled:** 3 answers (static split).
- **With direct forks only (current rule):** 30 answers (the cap) with the split setting off, 10
  with "once your answers settle one part". Without the Fork card known: 31 (cap) off, 14 with
  "once your answers settle one part".

## See also

`ui/scripts/see-also.ts` walks each template's stored proof and collects the smaller templates its
lines end on (plus "Fork" when a leaf is a fork with Blue to move). It ignores templates with at
most two empty cells (bridge, edge template II, F-2), which end almost every line. 91 of 138
templates get a list, shown in the introduction under "See also, the templates its defence ends
on"; a tap shows that card's diagram and note below.

Readings that are not about the proof are not found. For example III2e can be read as ladder
creation from the ziggurat plus a 2nd row ladder escape, but its stored proof uses neither, so
III2e has no see-also. Such links would have to be written by hand.

## Proof page (prototype)

The list of templates links each proven template to `catalogue.html#proof/<id>`, which shows the
validity proof from `data/explained/<id>.json`, written by `ui/scripts/explain-proofs.ts` from the
stored proof. The page shows one position at a time, with Blue to move. The first one says what
Red connects; boards show the diagram's arrows and capital letters, and ring a ladder escape's
ladder stone. A ladder escape is drawn as in its defence, without the cells that only the proof gives to Blue.

- Blue's moves that need an answer are lettered. Moves beaten by the same strategy share a letter
  (the script checks it by replaying the strategy with the other move's stone added).
- "Why Blue must play there": a few of Red's threats, each a move (+) and the templates it would
  complete (shaded). Blue must play in the shaded cells of all of them at once.
- Choosing a letter shows the next position, the moves since the last one numbered, Blue first,
  through the moves where Blue has a single sensible answer. = marks Blue's other moves that get
  the same answer, × the dead cells filled for Blue; the text explains only the marks shown.
- A leaf colours the templates that connect Red.
- Positions are numbered in the order a breadth-first walk from the start finds them. A position
  reached by another line says so and links to the line that first reaches it. The breadcrumb goes
  back.

233 templates have a page (3 MB, about 2 CPU hours to write: 4th row escape 15 alone takes 22 minutes). The script skips the templates in
`proved-offline.json` and those whose stored proof has more than 600 positions:
they take minutes each, and their graphs have thousands of positions. Templates that the chain
finder proves at once, like the ziggurat (by the OR rule), show a single position with Red's
threats, or, if the script finds no threats that leave Blue no cell, with the templates that
connect Red.

## Ladders and 3-terminal positions

- **The prover uses ladders as concepts** (asked by the owner): "this template gives a ladder in
  this direction" and "this template is an escape" are patterns, which the solver links at any
  distance (see "The solver"), without enumerating every creation, escape and distance. It does not
  yet link a ladder through a switchback to an escape.
- **Escapes follow Selinger's convention.** The top `+` cell is where the ladder stone stands
  when the ladder reaches the escape (Selinger's L_k + P); the other `+` cells are the cells under
  it. The proofs first put the ladder stone one column further back, which proved Selinger's
  1 + P instead: sound, but the solver then missed every ladder that had reached its escape, and
  the minimality proofs found the `+` cells spare. Composing creation and escape as fixed
  templates hit the budget in all 91 cases tried, so ladders became their own kind of link in the
  solver.
- **Selinger's theorems give the proof positions** (`ladders.ts`): theorem 1 for the 2nd row, 5
  for the 3rd, 8 for the 4th and 11 for the 5th, where Blue can drop the ladder to any lower row.
  They cover Blue dropping a 3rd row ladder to the 2nd row, which an earlier version proved with a
  position of its own. 5th row escapes 6 and 7 fail theorem 9 (a dropped 2nd row ladder at
  distance 0 wins for Blue) but pass theorem 11 with a shift of 1 and 2, as Selinger's page says,
  so they escape ladders of any length. An earlier attempt at theorem 11 had made the columns
  between a dropped ladder and the escape only as high as the dropped ladder, and kept the escape's
  `+` cells above it Blue's, both stricter than the theorem. All 21 3rd row escapes and all 15
  4th row escapes hold; 5th row escape 8 is not proven within 200,000 positions.
- **Selinger's L_5** needs empty, behind the ladder stone, rows 1 to 3 of the first two columns,
  rows 1 and 2 of the third and row 1 of the fourth. With row 3 of the third column instead of
  row 1 of the fourth, Blue wins when a ladder arrives at 5th row escape 8.
- **Parallel ladder escapes** need two ladder stones advancing together and an "either one"
  goal; the catalogue texts also say some only work at distance 2 or more.
- **Demer and Selinger, "On 3-terminal positions in Hex" (arXiv:2507.08247).**
  - Their Definition 6.1 of pivoting (Red keeps threatening A until B is connected) is stronger
    than the trainer's "A or B reaches the edge, Blue first". So the pivot exercise can accept an
    answer that drops the threat on A, and minimality measured with the weak goal can call a
    needed cell spare (the pivoting ladder creation template has 4 such cells).
  - A pivot can be used as a link when both A and B already have full connections to one Red group
    (this would also cover parallel escapes). A sente pivot (their Proposition 6.5) lets B need only
    a one-move connection, and adding one cell between A and B makes any pivot sente (6.6).
  - `scripts/pivots.ts` checks their pivoting (Definition 6.1) and sente pivoting (6.4) directly, with a
    search of its own; `scripts/check-pivots.ts` runs it on every stored pivot (150 s each).
    Every pivot it decides is pivoting in their sense, so the weak goal hides no wrong card:
    pivot II, pivot III (a), 3rd row (b), 4th row (a), (b) and (c), the pivoting ladder creation
    template, and switchbacks 2-to-4 (1), (2), (3), (4), (5) and (7) and 3-to-5 (3) and (4).
    The 5th and 6th row pivots, the weak pivots and switchbacks 2-to-4 (6) and (8) and 3-to-5 (1)
    and (2) are undecided within 150 s.
  - None of the pivots is sente: every sente check that ended says no. That fits their
    Proposition 6.6: a sente version of a pivot can take one more cell, so a minimal pivot is
    likely gote. Adding
    the cell next to both A and B outside the template makes pivot II, pivot III (a), 3rd row (b)
    and 4th row (a) sente in the checker, as 6.6 says. So a "sente pivot as a link, with a one-move
    connection from B" rule would find no pivot to use, and the solver does not have it. The
    pivot-plus-cell form gives nothing new either: the extra cell and the one-move connection are
    two disjoint one-move connections between A and B, that is a full connection. The existing
    pivot link would accept it if it joined B by the OR rule; today it joins B only by touching or
    by one template.
  - The paper says nothing about ladders.

## Scripts and generated data

Run from `ui/`. Each script is bundled with esbuild and run with node; `npm run script <name> -- [args]`
does both.

`npm run check` runs the fast checks: the typecheck, the unit tests (`*.test.ts`, with vitest) and
the regeneration of `kills.json` and `see-also.json`, which must come out unchanged. CI runs it on
every push, and `node scripts/smoke.ts` on the built pages. `.github/workflows/template-checks.yml`
runs the slow ones weekly: test-solver.ts, check-proofs.ts and regenerating the proof pages. Started
by hand, it also regenerates the proofs, except weak pivot (b)'s (`TOO_LONG` in prove-catalogue.ts):
start it after a change to the solver or to the catalogue's templates. A job whose data comes out
different uploads `data.patch`. If the change is intended, apply each patch with
`git apply --3way`. New proofs can change the larger templates' proofs, the proof pages and
the golden file: start it again until nothing differs.

- **Prove the templates** (more than 6 hours). Proves the catalogue's templates smallest first,
  each with a library of the proven templates strictly smaller than itself, and writes
  `data/proved.json` (the proven catalogue ids) and `data/proofs/`, one file per template (a validity
  proof, and for each carrier cell or helper stone a proof that Blue wins once
  that cell is Blue's, which is the minimality proof). Rerun after a change to the catalogue or the
  solver.

      npm run script prove-catalogue

  Templates in `data/proved-offline.json` get 2,000,000 positions instead of the trainer's 20,000.
  `--offline` retries every template that fails with that budget (hours). `--add=id,id` proves
  only those templates and adds them to the stored results, so a long search need not be redone.

- **Check the stored proofs** (hours: IV1c alone takes 17 minutes of CPU), see "Stored proofs":

      npm run script check-proofs

- **Test the solver** (15 minutes of CPU, 46 on a busy 4-CPU machine): agreement with a plain minimax search on small positions,
  and a golden file (`scripts/solver-golden.json`) of results, positions searched and proofs. Rerun
  after any change to the solver; `--update` rewrites the golden file after a change to what the
  solver knows.

      npm run script test-solver

- **Time the solver** (about 40 s): the trainer's warm-up on five cards, and seven template proofs.

      npm run script bench-solver

- **Kill strategies.** Writes `data/kills.json` (about 26 KB): for each position, Red's correct
  answers to each Blue move in the cells asked for, or "no answer needed". The search also lets Blue
  play in the claim's `space`, and lets Red answer nowhere else. A Blue chain counts as dead when all its
  non-red neighbours touch each other, directly or through another Blue group; cells the diagram
  does not show count as empty, which makes the test stricter. Rerun after a change to cells cards.

      npm run script prove-kills

- **Answers to the first intrusions** (hours). Writes `data/answers/` for the positions that take the
  page more than about a second, each searched in a process of its own. A position where the search
  leaves an answer undecided is not stored. Where Blue's cut is not found in 30 s, only the cut
  is missing, and the page looks for it. Positions stored with their cuts are kept, so a run can be
  stopped and started again.

      npm run script prove-answers -- --jobs=4 edge-template-v2g

  `.github/workflows/template-answers.yml`, started by hand, does it for the cards it is given, or
  for all: apply each job's `data.patch` with `git apply --3way`.

  - **After a change to a card's diagram or claims,** run it again on that card. Until then
    `npm run check` fails, so the pages are not deployed, and the page searches instead of using the
    old answers: each file holds a hash of the cells, their links, the stones and the goals.
  - **After a change to the solver, nothing:** who wins a position does not depend on how it is
    searched. But if a rule of the solver was wrong, delete `data/answers/` and compute it again:
    the tests check the stored cuts without the solver, but not the answers said to win.

- **See also.** Writes `data/see-also.json` from `data/proofs/`. Rerun after regenerating the
  proofs.

      npm run script see-also

- **Proof pages.** Writes `data/explained/` from `data/proofs/` (see "Proof page"). Rerun after
  regenerating the proofs.

      npm run script explain-proofs -- --write

- **Templates in real games** (about 20 minutes). Writes `data/occurrence.json` from a PlayHex
  export (https://playhex.org/export-data/), see "Templates in real games".

      npm run script occurrence -- playhex-games-2026-11-15.json.gz

  `--humans` keeps only games between two humans and writes `data/occurrence-humans.json` (about a
  minute).
- **Static wins** (about an hour for 20,000 games, 4 worker threads). Writes
  `data/static-wins.json`, see "Static wins". `--sample=N` checks every k-th game, N in all.
  `--humans` as above: the game page reads every human game from
  `data/static-wins-humans-games.jsonl`, so run it on all of them first, then with
  `--sample=15000` for the counts. The file lacks 662 games on boards of 19x19 to 53x53, out of
  the sample: they take minutes each, the other 34,322 games took 6.5 hours. A run resumes from
  its `-games.jsonl`: delete it after a change to the proofs.

      npm run script static-wins -- playhex-games-2026-11-15.json.gz --sample=20000
      npm run script static-wins -- playhex-games-2026-11-15.json.gz --humans
      npm run script static-wins -- playhex-games-2026-11-15.json.gz --humans --sample=15000

## Templates in real games

`data/occurrence.json` gives, for 345 cards and catalogue entries, how many of PlayHex's 566,016
games (export of 2026-11-15, 94% of them against a bot) show each pattern, for either player:

- **present:** at some moment the player has the pattern's stones and its other cells are empty.
  A ladder escape also needs a ladder arriving (its ladder stone, two earlier ones and Blue's
  blocks). Stones that the card takes as joined outside its diagram must be joined there, and a
  stone it takes as connected to the edge must be. On an empty board almost every sparse pattern is
  present, so this count says little.
- **needed:** present at a moment when no simpler template connects the same stones (a smaller
  carrier, or a stronger goal: connecting beats a pivot or a ladder). IV1b is needed only when
  Blue has broken IV1a. Where the card takes its stones as joined outside, a template that
  connects one of them alone is simpler too.
- **attacked:** the opponent played in the carrier while the pattern was needed. This is the
  trainer's defence exercise, happening in a real game. The file is sorted by it.

Selinger's ladder L_k is needed while no template connects its stone. It makes no other pattern
unneeded: almost every stone on rows 2 to 5 has one, so it would hide every pivot and ladder
creation template.

The script does not replay the games. Stones are never removed, so a placement is present from
the move that completes its stones until the first move in its carrier: it reads which move
filled each cell, and checks each placement once.

Most attacked templates: ziggurat (69% of games), bridge (68%), edge template II (63%), IV1a
(46%), IV1d (16%), V1a (10%), III2b and III2e (8%), V2a, IV2d and IV2b (7%). Ladder creation
templates and pivots on rows 2 to 5 are needed in most games: a stone there often cannot connect
by template but can still get a ladder. Five catalogue entries never occur: `switchback-threat`,
`flank-edge-template` and the flank method templates 2, 3 and 4b.

`data/occurrence-humans.json` counts only the 34,984 games between two humans (75% on 11x11
against 87% overall, more on 14x14 and 19x19, and a bit shorter). The order barely changes at the
top: bridge 63%, ziggurat 62%, edge template II 53%, IV1a 44%. V1a is attacked in 16% of human
games against 10% overall, and V1d 2.5 times as often.
Ladder escapes, Tom's move space and the 5th row pivot (a) are about half as common.

These counts say how often a template could matter, not how much it does. "Attacked" and "needed" do not look
at the stones next to the template, which may connect it anyway: in human games, at least 21% of the attacks
on the ziggurat and 76% of those on III2b need no answer. For how often the owner then loses a template, and what that is
worth trusting, see `notes/relevance.md`.

## Static wins

`scripts/static-wins.ts` asks, for each game, whether the solver proves the winner's win
without searching, and if so from which move on. The board is the solver's region with the top
edge as a row of red stones; Blue's games are transposed. A position is a static win if the
winner is connected, or has a chain of templates (see "Solver"), or, with the winner to move,
some move makes one, or, with the loser to move, the loser's mustplay is empty. The script
walks each game back from its end while the position stays a static win, and records the
templates of the earliest one's proof (for an empty mustplay, the threats that emptied it). A
ladder link also counts as a use of Selinger's ladder L_k of its row.
The edge templates are also used against any group of the winner's stones, and the edge
pivots and ladders against the top edge too.

A position has many static proofs; the script takes the one that needs the least (`staticProof`
in `staticWin.ts`). The cards each proof uses, in the trainer's order (`CARDS`) from the latest,
are compared, the earliest wins, and then the fewest links. Patterns without a card come after
every card. The OR rule needs nothing but the templates its threats go through, and two common
empty neighbours come just after edge template II. The search first finds the latest card the
proof must use (a binary search on the order, the chain finder limited to the cards up to there by
`Solver.restrict`), then drops each card it uses, latest first, while a proof without it needs
less. If the winner has a chain, the proof stays a chain: threats would take a chain search on
every empty cell, too slow on 19x19.

That proof gives **"Needed for victory"**. A template that splits into earlier ones is then
needed only where the proof cannot use its parts. The proof is then recomposed
(`Solver.recompose`): links that join exactly a template's stones through exactly its carrier,
all of it empty, become that template, until nothing changes. A single link becomes one only if
it is not a template itself (an OR link, two common neighbours, a pivot). This gives
**"Recognized in wins"**, what a player sees, and the game page shows this form.

On 20,000 of the 566,016 games (every 28th), 85% end in a static win: all but 3 of the 12,946
games won by a path, 62% of the 5,386 resignations and 46% of the 1,668 games lost on time (the
script also tries the player who ran out of time). The first static win comes a median of 8
moves before the end, almost always just after the winner's move; 4% come 20 moves or more
before.

- **Needed:** the bridge in 77% of these games, edge template II in 41%, the ziggurat in 25%, III1b
  in 17%, the ladder L2 in 5.8%, the 2nd row escape II1b in 3.3%, the crescent in 3.0%; the OR
  rule in 54%.
- **Recognized:** the bridge in 66%, the ziggurat in 36%, edge template II in 26%, IV1a in 15%,
  L2 in 5.8%, III1b and the crescent in 4.5%; the OR rule in 18%.
- **Composites:** IV1a is needed in 1.7% of these games and recognized in 15%, V2a in 0.1% and
  0.6%, the parallelogram in 0.05% and 0.6%; the wheel in none. The ziggurat and III1b stay
  needed: they are almost always inside an OR link, whose threats each join through one template,
  which the solver does not split further. The trapezoid stays needed (1.7%): its own static
  proof is threats that join its four stones at once, and an OR link joins two groups.

`data/static-wins-humans.json` does the same on 15,000 of the 34,984 games between two humans
(every other one): 83% end in a static win, with every game won by a path, 62% of the 4,588
resignations and 37% of the 1,267 games lost on time. The first static win comes a median of 6
moves before the end. The order of the templates barely changes: needed, the bridge 72%, edge
template II 35%, the ziggurat 24%, III1b 16%, the OR rule 51%; recognized, the bridge 61%, the
ziggurat 35%, edge template II 20%, IV1a 15%.

These counts come from one proof of each win. `notes/wins.md` counts a template when any winning
connection goes through it.

## Findings from the minimality proofs

Minimality checks get ten times the trainer's budget (`MINIMALITY_BUDGET` in
`prove-catalogue.ts`), each with a solver of its own: one solver's caches outgrow a JavaScript
Map over V2j's cells.

- **Undecided cells** (budget exceeded on the minimality check): V2j (cell 0; its 3 other
  undecided cells were settled with 2,000,000 positions). It is proven valid, not proven minimal. V1a, IV1d, King a5-8 and King a6-7 are proven minimal.
- **Spare cells in ladder escapes:** 3rd row escape 18 (the 5th row cell left of its two
  stones). The `+` cells are the ladder's, not the escape's, so the minimality proofs skip them.
- **Two stones on the fifth row** promises to connect the stone Red chooses, not both. Its proof
  positions are one per stone, and the solver uses it as "A connects, helped by B".
- **The pivoting ladder creation template** has 4 spare cells: minimality is measured with the
  trainer's weak pivot goal (see "Ladders and 3-terminal positions").
- **5th row pivot a** proves within the trainer's budget only just (15,020 of 20,000 positions), so
  a change to the search order can take its card away, as the OR rule once did.

## Mobile

- The page has its own CSS bundle (`cssCodeSplit` in `vite.config.ts`); the main app's
  `overflow: hidden` had blocked scrolling.
- `overscroll-behavior-y: none` disables pull-to-refresh, which reloaded the page and lost the
  exercise when a finger slipped after "Blue tries another move". Chrome on Android honours it;
  Safari on iPhone is untested. The fallback would be saving the exercise state (card, position,
  waiting branches, ✓ marks: a few hundred bytes) in localStorage.

## Open items

- **Lemmas within one puzzle:** on Tom's move, lemmas are recorded but end no line. A node becomes
  a lemma only once its whole subtree is played, and Blue's other tries then start from older
  positions, which lack the lemma's stones.
- **Lemmas across sessions:** they could be kept in localStorage, by card.
- **Hand-written see-also links** for readings like III2e.
- **`data/proofs/` size:** 112 MB, mostly minimality proofs (weak pivot b alone 25 MB). It is
  one file per template because GitHub refuses files over 100 MB. Positions could be shared
  between cells.
- **5th and 6th row templates:** compute threats incrementally, add forced lines cheaply.
- **More ladder links:** lower-row use of escapes, foldbacks and
  parallel ladders ("What is left" in `ladders-notes.md`).
- **Double threats on advanced templates** play out to the end; restore the old behaviour if it
  gets tedious.
- **Store the answers to the first intrusions of every slow card** (start `template-answers.yml`):
  today only Tom's move's, IV1a's and 22 of V2g's 52 are. An ordering of Blue's tries could be
  computed offline too.
- **Check that every puzzle finishes under the 30-answer cap** with the cards placed before it.
- **Make "Tom's move: bridge-first position" a puzzle** once the solver is fast enough on a 7x7
  board.
- **`switchback-b6-2-to-4`:** the meaning of its grey is uncertain; it stays "outside".
