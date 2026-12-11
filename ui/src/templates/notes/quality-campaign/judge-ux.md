# User experience review: template trainer, template list, proof page

Method: I ran the vite dev server and drove Chromium through Playwright, on a 1280x900 desktop viewport and on a 390x844 phone viewport with touch. I played as a learner: a fresh start, learning Bridge, Edge template II, Fork of direct connections, Ziggurat, IV2a, a pivot, ladder escapes (2nd row 1 and 14), a ladder creation template, Tom's move, the foldback sequence, the captured-cell and generous-capture cells and kill exercises, a review session, "Show me", wrong answers of every kind, the catalogue with every sort and filter, and proof pages (a leaf, a branching position, a split, a shared position "as in n°7"). To reach advanced cards I seeded `localStorage` with the card's prerequisites. To play long defences I read the correct answers from the solver through the app's own state. No console errors appeared.

Screenshots are in `/tmp/claude-0/s/872789366222/scratchpad/ux/` (abbreviated `ux/` below). `d*` files are desktop shots, `m*` files are phone shots, and `m-*.png` / `mm-*.png` are side-by-side montages.

Findings are ranked by impact on a learner.

---

## A. Broken or misleading for every learner

### 1. Opening a card's introduction marks it "learned" forever, and it then reads "in Infinity days"
- **Seen:** On a fresh profile I clicked "Learn: Bridge", saw the introduction, then clicked "← cards". The list then showed **Bridge — in Infinity days**, and "Learn" moved on to Edge template II. Bridge has no scheduled item, so it never comes up for review, and the cards that depend on it are unlocked. Leaving a session halfway does the same thing for the exercises not yet reached.
- **Where:** `TrainerApp.vue:281-285`. `start()` adds the card to `introduced` as soon as the introduction is *shown*. `describe()` at `TrainerApp.vue:85-87` then computes `Math.min()` of an empty list, which is Infinity.
- **Screenshot:** `ux/d37-left-intro-home.png` (the same text shows on every seeded card in `ux/d35-loading-after-click.png`).
- **Learner needs:** A card should count as introduced only once its first exercise is done. A card with no items should show "new" (or "not finished"), never "Infinity".

### 2. Cells exercises: the introduction gives the answer away, and the exercise has no instruction
- **Seen:** The introduction draws the diagram with the `*` cells, the `+` cells, the letters and the red shading. The next screen asks the learner to find exactly those cells. The exercise text is the card's *description*, not an instruction, and it refers to marks that the exercise board does not show:
  - "The two red-shaded cells are captured by Red…" (Captured cells pattern 1–8): there is no shading on the exercise board and no verb asking for anything (`ux/d20-captured1-intro.png`, `ux/d21-captured1-cells.png`).
  - "The red stone captures the two cells marked *, which then make the cells marked + dead…" (`ux/m-cells.png`, third column).
  - "In the trapezoid, Red can fill a, b and c by conceding d…" and "a red stone at e captures a, b, c, d, f and g": the exercise board shows no letters, so the learner does not know what to tap (`ux/m-cells.png`, columns 1–2).
  - "Adding the blue stones shown makes the box's carrier (cells marked *) captured by Red": the answer is every empty cell, so the exercise tests nothing (`ux/m-kill.png`).
- **Where:** `TrainerApp.vue:361` (`message = t.card.note`); `lookPlay` at `TrainerApp.vue:896` hides lowercase letters, `*` and `+`; `diagramLook` at `TrainerApp.vue:946-956` shows them in the introduction. The notes come from `data/catalogue.json` (`meaning`).
- **Learner needs:** Each cells card needs a question ("Tap the cells Red has captured", "Tap the cells that become dead"). The introduction should either hide the answer (show the position, explain the idea) or the cells exercise should come later as a review only. Notes should not refer to letters or marks the exercise hides.

### 3. Corner and side patterns are drawn without the edge they depend on
- **Seen:** "The 10-cell acute corner: Red e" shows a triangle with only the bottom edge. The capture it claims depends on the second edge of the corner, which is not drawn, so the claim looks false. "A red stone captures four cells" puts its `+` cells against an undrawn edge. The foldback (`edges="bottom right"`) is drawn without its right edge, and its top row of blue stones does not look like "a 4th row ladder runs right" at all.
- **Where:** `HexBoard.vue:70-77` draws only the bottom edge. The README lists this as an open item.
- **Screenshots:** `ux/m-cells.png` (acute corner, four cells), `ux/m-fold.png`.
- **Learner needs:** Either draw every edge the diagram has, or give no card to a pattern whose meaning needs an undrawn edge (as is already done for corner templates).

### 4. One slip while learning throws away the whole card, even after dozens of exercises
- **Seen:** Learning a card queues *every* item at once: Bridge 2, Ziggurat 9, IV2a 10, V2a 19, David King a6-10 24, a 5th row ladder escape 31, Ladder creation 6th row (a) **51**. Any grade under 3 ends the session and deletes all progress on the card, including a single wrong cell in a half-given drawing, a missing ↓ mark, or a "Show me". The only message is "This card goes back among the cards to learn." The learner then has to reread the introduction and start over.
- **Where:** `TrainerApp.vue:398-407` and `tasksOf` at `TrainerApp.vue:99-129`. Exercise counts were measured in the header "N left".
- **Screenshots:** `ux/d05-bridge-draw-wrong.png`, `ux/d33-zig-wrong.png`, `ux/d52-lct-carrier-wrong.png`, `ux/d82-esc14-stones-nomark.png`.
- **Learner needs:** Learning should come in small steps (for example the drawing and 2–3 defences, with the rest unlocked over later sessions). A mistake should repeat that exercise later in the session, not reset the card. The learner should know before starting how many exercises a card has.

### 5. The ladder creation carrier exercise shows the arrowed cells as given, then marks them as missed
- **Seen:** The arrowed cells (→) are pre-drawn on the blank board, so they look like part of the question. The learner paints the rest, and the trainer rings the three arrowed cells as "missed" and resets the card.
- **Where:** `TrainerApp.vue:301-310` (lettered cells are shown as plain but are `wanted` as carrier); instruction at `TrainerApp.vue:319`.
- **Screenshot:** `ux/d52-lct-carrier-wrong.png`.
- **Learner needs:** Paint the given arrowed cells as carrier already, or say "paint the arrowed cells too".

### 6. The ziggurat proof page contradicts itself
- **Seen:** `catalogue.html#proof/ziggurat` has a single position: "Blue to move, but Red has threats whose cells do not all overlap: Blue cannot stop them all." The two threats drawn below (Edge template II and Bridge) visibly share two cells. The page says "Blue has to play in the shaded cells of every threat at once", and those shared cells are exactly such a play. IV1a has the same one-position proof. A learner reads this as "the proof is wrong". This should be checked against the OR rule the proof generator uses.
- **Where:** `ProofApp.vue:229` and `:239-240`; data in `data/explained/ziggurat.json` (threat areas `[3,6,7]` and `[6,2,3]`).
- **Screenshot:** `ux/d66-proof-zig.png`.
- **Learner needs:** For an OR leaf, explain the actual reason, for example: "if Blue plays in the overlap, Red still has…", or show the next level. Do not claim "do not overlap" when the shading shows an overlap.

### 7. After a mistake, the trainer rings answers that it would itself mark down
- **Seen:** "The moves that keep Red connected are ringed in green" rings every winning move, including dead cells and dominated cells. If the learner plays one of those next time, the trainer answers "This works, but the cell is dead…" and caps the grade at 3.
- **Where:** `TrainerApp.vue:471-477` uses `redAnswers` (`engine.ts:240-251`) with no `inferior` filter.
- **Screenshots:** `ux/d33-zig-wrong.png`; `ux/m-tom-lines.png` (fourth panel: "the cell is dead").
- **Learner needs:** Ring only the answers the trainer accepts as full marks, or ring the inferior ones in another style with a word of explanation.

---

## B. Unclear or wrong text

### 8. Template introductions say what to do, not what the template is
- **Seen:** The Bridge introduction reads only "Connect all the red stones to each other." The Edge template II introduction reads "Connect the red stone to the edge." Nothing explains *why* it holds (the two empty cells, "if Blue takes one, Red takes the other"), what the beige cells mean, or what the exercises will be. The goal is written as an order ("Connect…") on a screen where nothing can be played.
- **Where:** `cards.ts:285-287` (`CARDS` prepends `goalText`), `TrainerApp.vue:1005`.
- **Screenshots:** `ux/d02-bridge-intro.png`, `ux/d11-edge2-intro.png`, `ux/d26-zig-intro.png`.
- **Learner needs:** Phrase the goal as a fact ("Red's stone is connected to the edge: whatever Blue plays in the beige cells, Red answers"), add one sentence on the key defence, and add a one-time legend (beige = the template's cells, red band = Red's edge, grey = outside the template).

### 9. Exercise instructions glue the goal sentence onto a drawing order
- **Seen:** "Paint the carrier of Edge template IV2a around its stones: tap or drag. Connect every red stone to the edge." The second sentence reads as a second task. For ladder escapes the instruction is the whole description plus the order, 4–6 lines long, and ends with "tap a cell for a stone, again to mark it ↓ (one stone)", where "(one stone)" is ambiguous.
- **Where:** `TrainerApp.vue:314-320` and `:337-340`.
- **Screenshots:** `ux/m-iv2a.png`, `ux/m-esc14.png`, `ux/m-lct.png`.
- **Learner needs:** One short instruction ("Paint the template's empty cells"), with the goal on a separate, secondary line ("This template connects every red stone to the edge"). Write "(one stone needs the ↓ mark)" instead of "(one stone)".

### 10. Notes refer to marks and sources that are not on screen
- **Seen:**
  - **"Cells marked X in the original are not needed and may be Blue."** It appears in 7 David King cards. The learner never sees "the original"; the cell in question is drawn grey (`ux/d36-kinga610-intro.png`).
  - **"Cells marked * are outside the pattern; a stone marked ↓ is already connected to the bottom edge."** It appears on every ladder escape, including those with no `*` and no ↓ (`ux/m-esc.png`). Where `*` cells exist, they are hidden by `visible`, so they are not drawn either (`ux/m-esc14.png`).
  - **"The two red-shaded cells…", "the gray cell may be Blue", "the shaded cell is not part of the template"** appear in exercises where the shading is not drawn (see finding 2).
- **Where:** `meaning` fields in `data/catalogue.json`; boilerplate for escapes.
- **Learner needs:** Describe what is on screen ("the grey cell may be Blue"). Generate the escape sentence from the diagram, so it mentions `*` and ↓ only when they are present.

### 11. Notes that tell the learner nothing
- **Seen:**
  - **"Matthew Seymour's book calls it template E-3."** This is the only note on many edge templates (III2b, III2d, IV2f…), so the introduction carries trivia instead of the idea.
  - **"The four red stones are connected together across the box-shaped carrier"** (and "…across this carrier" on Shopping cart, Scooter, Bicycle) restates the goal sentence just before it.
  - **"Connect the red stone to the edge, or get a ladder along the arrowed cells: a red stone there, joined to it, that Blue must answer. Red connects the 3rd row stone to the bottom edge, or else gets a ladder going right in the arrowed cells."** Every ladder creation card says the same thing twice.
  - **"Red can keep threatening to connect stone A … until Red either connects A, or occupies the empty cell B…"** on pivots is long and abstract.
- **Where:** `data/catalogue.json` meanings; `goalText` in `cards.ts:217-237`.
- **Learner needs:** One sentence on what makes this pattern work or where it shows up in games. Move source names to the "Read about it" link line.

### 12. Ladder notes say "going right in the arrowed cells" when the arrows run diagonally across rows
- **Seen:** In Ladder creation 3rd row (a), the three → cells are one per row, on a diagonal. "Gets a ladder going right in the arrowed cells" does not say which row the ladder is on. A learner sees three different rows.
- **Screenshot:** `ux/m-lct.png`.
- **Learner needs:** Say which row ("a 2nd row ladder, starting at whichever arrowed cell…"), or explain that each arrowed cell is a possible ladder start.

### 13. The switchback puzzle note puts the ladder start on the wrong stone
- **Seen:** "Push a 2nd row ladder to the right from the stone marked ↑". The ↑ stone is on the 4th row: it is where the switchback returns, not where the 2nd row ladder starts.
- **Where:** `cards.ts:183-185`.
- **Screenshot:** `ux/m-sb.png`.
- **Learner needs:** Name the actual starting stone, and check this against the diagram.

### 14. "Blue intrudes. Keep Red connected." is generic and sometimes wrong
- **Seen:**
  - In a ladder escape defence, Blue's stone is the ladder's own block, not an intrusion. The goal (connect the ↑ ladder stone to the edge) is not restated (`ux/m-esc.png`).
  - In a pivot defence, Blue often covers B, and the instruction does not recall the "A or B" goal (`ux/d43-pivot-defend.png`).
- **Where:** `TrainerApp.vue:346`.
- **Learner needs:** Use the card's own goal: "Blue blocks the ladder. Connect the ↑ stone to the edge", or "Connect A, or play B and connect it".

### 15. Feedback sentences that do not fit what is on screen
- **"This answer also works wherever else Blue intrudes, outside the coloured cells (✓)."** It is shown when no cell is coloured, for example after a direct connection that ends with a bare "Connected." (`ux/m-esc-def.png`, third panel; `TrainerApp.vue:504`).
- **Two meanings of ✓ on one board:** "beats Blue's other tries marked ✓" and "works wherever else Blue intrudes (✓)" (`TrainerApp.vue:498`, `:504`; `ux/m-lct-def.png`).
- **"…Red answers in the same part: Your lines proved a new lemma: 1 (below)."** A sentence ends with a colon meant for the legend, then the lemma sentence is glued on (`TrainerApp.vue:639`; `ux/m-tom-lines.png`).
- **"Not quite. Here it is: This card goes back among the cards to learn."** The diagram that "Here it is" points to comes after the next sentence (`TrainerApp.vue:766` and `:406`; `ux/d05-bridge-draw-wrong.png`).
- **"Done. This card goes back among the cards to learn."** A failed sequence ends with "Done." (`TrainerApp.vue:820`; `ux/m-fold2.png`).
- **"This works, but the cell ringed in green touches everything this one touches, and more: it is never worse."** This is hard to parse ("dominates" in plain words would help). The ringed cell is also green on a green-tinted template (see finding 22).
- **Legend "Red plays +; Red plays +"** for a fork gives two identical lines that add nothing (`TrainerApp.vue:544`; `ux/d45-pivot-0.png`).
- **Learner needs:** Show the ✓ sentence only when there are coloured cells. Use one symbol per meaning. Put the lemma sentence before the colon or on its own line. Write "Show me" text that matches the layout. A failed sequence needs "Not quite: you made N wrong moves".

### 16. Jargon with no explanation
- **"carrier"** appears in the very first exercise ("tap a cell once for the carrier"), and no screen defines it.
- **"lemma"** is used throughout defences ("Your lines proved a new lemma", "Lemmas your lines proved on this card (2)"), with diagrams of disconnected stone fragments and a black hexagon for "ringed".
- **"n°"** on the proof page is French notation in an English interface ("n°1 › a › n°2").
- **"Split defences into parts (experimental)"** with options "in the smallest area" and "once your answers settle one part" is a developer setting on the learner's home page.
- **Learner needs:** Define "carrier" in the first introduction. Rename lemmas ("connections you proved") and draw them in context. Use "position 1" or "#1". Move experimental settings out of the home page.

---

## C. Missing feedback and confusing flows

### 17. Wrong drawings get no explanation, and inconsistent second chances
- **Seen:** A drawing that connects but is not the card's template gets a hint and "Try again". A drawing that does not connect (for example two stones one cell apart) gets an immediate fail with "Not quite. Here it is:", no reason, and on a first learning attempt the card is reset. "Valid, but not minimal" does not say which cells are spare.
- **Where:** `TrainerApp.vue:756-768` and `:780-787`.
- **Screenshots:** `ux/d05-bridge-draw-wrong.png`, `ux/d13-edge2-notminimal.png`.
- **Learner needs:** Show where Blue cuts the drawing (the solver knows), and ring the spare cells for "not minimal".

### 18. "Blue can now cut" never shows how
- **Seen:** After a losing answer the board rings the right answers but not Blue's cutting move. The learner cannot see *why* the move failed.
- **Where:** `TrainerApp.vue:466-480`.
- **Screenshots:** `ux/d33-zig-wrong.png`, `ux/d76-v1a-wrong.png`.
- **Learner needs:** Play or mark Blue's refutation, then show the good answers.

### 19. Cells-exercise feedback does not say which cells the learner got right or missed
- **Seen:** After Check, every target is ringed green and the learner's own marks vanish. A learner who found 2 of 3 cells cannot tell which one they missed. There is no "Show me" here, unlike drawings.
- **Where:** `TrainerApp.vue:879-886`.
- **Screenshot:** `ux/d18-cells-wrong.png` (compare `ux/d17-cells-marked.png`).
- **Learner needs:** Mark found / missed / extra cells differently, and offer "Show me" consistently.

### 20. A wrong move in a sequence is silently replaced
- **Seen:** In the foldback, the wrong cell gets a red ring, the correct cell is played for the learner, and the exercise continues with no text. Any other correct move counts as a mistake.
- **Where:** `TrainerApp.vue:825-841`.
- **Screenshot:** `ux/m-fold2.png`.
- **Learner needs:** "Not this one: Red plays 1 here", and possibly a retry of the same move.

### 21. No end-of-session summary, and no progress overview
- **Seen:** The last "Next" of a learning session or review drops the learner back on the 242-card list with no word on what was learned, the grade, or when the next review is. The home page has no count of learned/due/new cards, and the long list is always expanded.
- **Where:** `TrainerApp.vue:170-175`, template `:962-994`.
- **Screenshots:** `ux/d10-home-after-bridge.png`, `ux/d38-home-due.png`.
- **Learner needs:** A summary screen ("Ziggurat learned: 8/9 clean, next review tomorrow"), and a header line ("12 learned, 3 due, next: Ziggurat").

### 22. Colour clashes and visual details
- **"Ringed in green" inside a green tint:** The first template colour (`#7fc97f`) and the answer ring (`#1a9850`) are both green, so "the cell ringed in green" sits inside a green-tinted template (`TrainerApp.vue:415`; `ux/d31-zig-mistake.png`, `ux/m-esc-def.png`).
- **Wrong stone looks like a red hexagon:** The thick red ring hides the stone, so the learner's wrong stone reads as a red hexagon with ×, not as a stone (`ux/d33-zig-wrong.png`, `ux/m-tom.png`).
- **Faint second colour:** The second tint (`#beaed4`) is barely distinguishable from the beige carrier (`ux/d45-pivot-0.png`, `ux/d66-proof-zig.png`).
- **Lemma drawings:** They show fragments with a black hexagon over the ringed stone and no board context; they are hard to read (`ux/m-tom-lines.png`).

### 23. No way to ask for help during a defence
- **Seen:** Drawings have "Show me"; defences, puzzles, kills and sequences do not. A stuck learner must guess, and a guess counts as a mistake (and resets a card being learned).
- **Learner needs:** "Show me" / "I don't know" in every exercise.

### 24. Long defences give no sense of progress
- **Seen:** Tom's move took 30 answers across about 12 "Blue tries another move" branches, while the header said "0 left" the whole time. "Back to an earlier position: Blue tries this instead." jumps the board with no visual cue of which earlier position it is.
- **Where:** `TrainerApp.vue:695-711`, `:1000`.
- **Screenshot:** `ux/m-tom-lines.png`.
- **Learner needs:** "Blue's try 3 of ~5", and highlight what changed when the board jumps back.

### 25. The kill exercise speaks of "marked cells" with no marks
- **Seen:** "Blue plays into cells Red can kill." The cells are not shown, Red's previous answer is not marked, and the 2-cell captures (patterns 1–8) leave exactly one empty cell to tap, so the exercise is trivial.
- **Where:** `TrainerApp.vue:857`.
- **Screenshots:** `ux/d22-kill.png`, `ux/d23-kill-done.png`.

### 26. Ladder escape stones exercise: forgetting the ↓ mark fails with an unhelpful message
- **Seen:** The stone is in the right place but missing its ↓. The trainer rings it green and says "the cells you missed or got wrong are ringed in green", then resets the card.
- **Where:** `TrainerApp.vue:790-801`.
- **Screenshot:** `ux/d82-esc14-stones-nomark.png`.
- **Learner needs:** "Right cell, but this stone needs the ↓ mark", plus a retry.

### 27. Advanced cards are "new" on day one, before the basics
- **Seen:** On a fresh profile, Edge template III2b, IV3a, V2a…V2m, all David King a4/a5/a6 templates, every ladder creation template and every ladder escape are "new" (no prerequisites), while Ziggurat is "locked". The ziggurat defence I played was then explained as "Connected by … Edge template III2b", because III2b was known before the ziggurat.
- **Where:** `prerequisites` in `data/catalogue.json`; `isUnlocked` at `TrainerApp.vue:50`.
- **Screenshots:** `ux/d01-home.png`, `ux/d31-zig-mistake.png`.
- **Learner needs:** Prerequisites for every catalogue card (at least Ziggurat / Edge template II), so that "new" means "ready to learn".

### 28. Locked cards give no reason
- **Seen:** They are greyed and disabled, with no tooltip or text saying which cards unlock them, and the learner cannot preview them.
- **Learner needs:** "Needs: Ziggurat" next to the lock, and the option to view the introduction.

---

## D. Slowness

### 29. Waits with no feedback
- **Starting a card:** After tapping a card, nothing visible changes for 1–5 s (David King a6-10: 5.3 s; 5th row ladder escape: 3.1 s; review start: 2.5 s), apart from a 3 px bar at the bottom. On a phone the tap seems ignored (`ux/d35-loading-after-click.png`; `TrainerApp.vue:143-168` awaits every card's intrusions before switching screen).
- **Puzzle with no instruction:** In Tom's move the board appears with **no instruction for 2.6 s** (`ux/m05-tom.png`; `start()` awaits `call('open')` before setting the message, `TrainerApp.vue:289-292`, `:347-348`).
- **Feedback after a mistake:** On V1a, feedback took **14 s** of "Blue can now cut. Looking for the moves that keep Red connected…" (`ux/d76-v1a-wrong.png`; `TrainerApp.vue:470-471`).
- **Learner needs:** Switch screen at once with a visible "Preparing…" state, show the instruction before the solver is ready, and show the cut immediately with "finding the good answers…" as a secondary line.

---

## E. Template list (`catalogue.html`)

### 30. Fork has the ziggurat's numbers
- **Seen:** Fork shows the ziggurat's statistics exactly: 87.6% / 68.8% (`data/occurrence.json`: `fork` and `ziggurat` are identical, 495,701 / 389,271), because the two share a diagram.
- **Screenshot:** `ux/d63-catalogue.png`.
- **Learner needs:** Show "–" for exercise cards (Fork, cells patterns), or explain the measure.

### 31. "Needed for a threat" on inferior-cell patterns is meaningless
- **Seen:** "Domination example: answering an intrusion at c — Needed for a threat 89.6%" ranks second on the page. Ladder escapes show "Needed for a threat 0.00%" next to "Needed for victory 0.08%", which a reader takes as a contradiction.
- **Where:** `CatalogueApp.vue:39` shows `0.00%` for rates below 0.005%.
- **Screenshots:** `ux/d63-catalogue.png`, `ux/d65-cat-esc-wins.png`.
- **Learner needs:** Hide or rename the columns for non-template patterns, and show "<0.01%" instead of "0.00%".

### 32. Name sort is not natural
- **Seen:** "(1), (10), (11) … (15), (2), (3)".
- **Where:** `CatalogueApp.vue:57`. Fix with `localeCompare(…, undefined, { numeric: true })`.

### 33. Layout
- **Diagram scale:** Diagrams use wildly different scales. The bridge and Edge template II are huge, while 4th/5th row escapes are tiny and their `+` labels unreadable (`ux/d65-cat-esc-wins.png`).
- **Phone layout:** On a phone the name column wraps one word per line, so each row is about 230 px tall (`ux/mm-3.png`, first two panels).
- **Repeated labels:** Every row repeats the three labels; on 329 rows a table header would be easier to scan.
- **Unlabelled filters:** The two filter selects have no labels.
- **Missing links:** The name links to the external source in a new tab. There is no link to practise the card in the trainer, no marker of which patterns have a trainer card, and no search.

## F. Proof page (`catalogue.html#proof/<id>`)

### 34. The legend swatches are invisible and names are right-aligned
- **Seen:** On "Red is connected by:", the `.legend` and `.swatch` styles live in `TrainerApp.vue:1067-1068`, which the catalogue page does not load. So the colour squares have no size, and the names sit at the far right, detached from the board colours.
- **Where:** `ProofApp.vue:195-198`.
- **Screenshots:** `ux/d69-proof-v1a-n2.png`, `ux/m-proof.png` (middle).
- **Fix:** Move these rules to `page.css`.

### 35. The explanation mentions marks that are absent
- **Seen:** "Numbers: the moves since n°1, Blue first. = : … × : cells no one needs, filled for Blue." It is shown on positions with no ×, and on split positions where the numbers are not drawn at all (`look()` returns early for splits, `ProofApp.vue:128`).
- **Where:** Text at `ProofApp.vue:186-189`.
- **Screenshot:** `ux/m-proof.png` (left).
- **Learner needs:** List only the marks present, and number the moves on split positions too.

### 36. Missing orientation
- **Seen:** Position 1 has no sentence saying what is being proven (the goal, which stones, the arrows). The ↑/↓/A/B labels are not drawn on proof boards, so "Red connects the ringed stones" or the ↑ goal cannot be matched to the template. Letters a–i are assigned in an order unrelated to the board ("b c / i a / d e a / f g h a"). "Red answers as in n°7: the stones that differ from there…" does not highlight which stones differ.
- **Screenshots:** `ux/d68-proof-v1a.png`, `ux/m-proof.png`.
- **Learner needs:** A header line with the goal, the template's labels on the board, letters in reading order, and the differing stones highlighted.

---

## G. Phone

### 37. What works and what does not on a phone
- **Works:** Touch tap and touch drag painting work (`ux/m04-touchdrag.png`). Boards fit the width.
- **Problems:** All issues above apply. The catalogue is the worst page on a phone (finding 33). Long instruction texts push the Check button below the fold on ladder escape stones exercises (`ux/m-esc14.png`, desktop already 6 lines).

---

## Things that work well
- Dragging to paint is smooth with mouse and touch, and the half-given drawings (stones or carrier) are a good idea.
- When the explanations fit the screen, the tinted known-template explanation after a defence line ("Connected by: Ziggurat") is clear and motivating.
- Proof page navigation (breadcrumb, browser back, tapping lettered cells) works, and the URL keeps the position.
- I saw no console errors in a long session.
