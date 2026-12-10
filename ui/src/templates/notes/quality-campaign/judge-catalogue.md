# Judge report: the catalogue (format, semantics, coherence, completeness)

Scope: `ui/src/templates/data/catalogue.json` (387 entries), the 23 hand-written cards in `cards.ts` (`WRITTEN`), and the code that gives entries their meaning: `cards.ts` (`cardOf`, `goalText`), `template.ts` (`positionFromHexboard`, `goalOf`, `ladderGoals`, `bothLadders`), `engine.ts` (`choiceOf`, `setupOf`, `lemmaOf`), `ladders.ts` (`escapeOf`, `SHORT`), `kill.ts` (`targetsOf`), `solver.ts` (`pivotLinks`, `ladderLinks`). Read-only; the scratch scripts that produced the numbers are in `/tmp/claude-0/s/872789366222/scratchpad/judge/` (`status.tsv` has, for each entry, its card kind, proof status and lemma form). HexWiki pages used for checks were downloaded with `action=raw` into `/tmp/claude-0/s/872789366222/scratchpad/dl/`.

## Verdict on the owner's impressions

- **"The format is ad hoc, copied from the sources' notations."** Partly true. The syntax is uniform: every diagram is a HexWiki `<hexboard>`, and King's and Seymour's diagrams were transcribed into it. The real problem is semantic: about ten symbols (`A`, `B`, `+`, `*`, `→`, `↑`, lowercase letters, red, blue and grey shading) change meaning with the category and the source, and the code decides which meaning applies by category name and regular expressions (findings 1 and 2).
- **"Some things that should be lemmas are not."** True, and measurable. The solver has three lemma forms only: a connection pattern, a pivot, and a ladder escape. None of the 27 ladder creation templates is a lemma. The 12 switchback templates are lemmas only as pivots, so they never act as switchbacks. The 4 foldbacks state nothing a checker can check. 10 multi-arrow edge templates and 9 flank templates are not lemmas either (finding 4).
- **"Foldbacks have no rigorous definition."** True. HexWiki has none either, only examples, but it does give a rigorous definition of switchbacks (the "switchback condition", Theorems 12 and 13 of "Theory of ladder escapes"), and the catalogue does not follow it (finding 3, item on switchbacks). Finding 9 proposes a foldback definition built the same way.

## Findings, ranked by impact

### 1. An entry's statement is not determined by its data

What the solver proves for an entry is the result of this chain, most of it outside the entry:

- **Category name selects the exercise kind and the goal family.** `cardOf` (`cards.ts`) branches on `entry.category`. `choiceOf` (`engine.ts`) gives labels `A` and `B` on red stones the meaning "either stone, at Red's choice" only if the card's category is the display string `'Edge templates'`. `escapeOf` (`ladders.ts`) reads `+` cells only if the category is `'Ladder escapes'`.
- **Regular expressions on `contents` select the rest.** `/\bA:/` and `/\bB:/` make a pivot (`cardOf`); `/(?:^|\s)\d+:/` (a numbered label anywhere) makes the entry a non-statement; `/\*:/` or `/S red/` makes a cells card.
- **Shading colour carries logic.** `bothLadders` (`template.ts`) decides "Red gets both ladders" against "Red picks the side" by whether the arrowed cells have the same shading colour, a HexWiki convention stated only in HexWiki prose.
- **The count of `+` cells is the ladder row.** `escapeOf` takes `row = plus.length`.
- **Facts live in code sets.** `SHORT` in `ladders.ts` says that 5th row escapes 6 and 7 work only for ladders starting at most 2 columns before; the catalogue text of those entries does not say it, although HexWiki does ("also escapes 2nd row ladders at distance 1 or greater...").
- **Who moves is never stored.** Blue moves first in every catalogue statement; Red-to-move problems exist only as hand-written `puzzle` cards in TypeScript.
- **Conventions in README prose.** "No arrow: every red stone must reach the edge, together", "several ↑ are joined outside the diagram", "grey means outside": these are decisions recorded in `README.md` and implemented in `template.ts`, not stated by the entry.
- **Defaults hide meaning.** An absent `edges` attribute means all four edges (`hexboard.ts`); 17 entries have none, including `captured-cell-1` to `-8` and `vulnerable-cell-bridge`, where the kill search (`kill.ts`) colours the board edges. Edges other than the bottom one are silently dropped by `positionFromHexboard`, so `corner-template-4` reads exactly as `edge-template-iii2b` and `corner-template-7` as `edge-template-v2a` once parsed.

Consequence: a reader (or a new solver) cannot know what `edge-template-iv2k` claims without reading four TypeScript files and the README.

### 2. One symbol, several meanings

- **`A` / `B` labels:** pivot stone and pivot cell (19 pivoting templates, 12 switchback templates); "either stone at Red's choice" (`two-stones-on-the-fifth-row`); flank ends (9 flank entries, where `B` is a red stone); a bolstering red stone (`bolstered-red-a`) or a bolstering blue stone (`bolstered-blue-b`).
- **`+` label:** the column a ladder enters (65 escapes); "the only cells where Blue can stop the outright connection" (`ladder-creation-template-6th-row-a` and `-f`); captured or dominated cells (9 inferior-cell entries); an unexplained cell in `flank-method-4-template-b`.
- **`*` label:** cells to find in a cells card (`kill.ts` `targetsOf`); "outside the pattern" (escapes, III2c, III2e, III2f, all on cells that are not even drawn); a key cell (`ladder-escape-template-iva-4th-row`: "jump ahead by playing at *"); the cells of a threat (`switchback-threat`, `creating-a-ladder-escape-*`); "not part of the carrier" for the drawing exercise (`TrainerApp.vue` excludes `*` cells from the wanted carrier) while the solver keeps them in the region.
- **`→` / `←` labels:** where a ladder will be (ladder creation, read by `laddersOf`); the empty cells of a ladder already laid (the 4 transcribed `ladder-escape-template-*` entries, whose meaning says so). `laddersOf` would read the second use as ladder targets.
- **`↑` on a red stone:** the one stone that must connect, others being helpers (README rule); "either stone" in HexWiki's prose for IV2k, IV3c, V2e, V2f, V2g and V2i (finding 3); the last ladder stone (transcribed escape templates); one end of a stone-to-stone connection (King's `br` templates).
- **Red shading:** a ladder side (ladder creation), captured cells to find (inferior cells), Red's half of a fill-in assignment (`fillin-*`), and on a red stone in `ten-cell-acute-corner`.
- **Blue shading:** "Red picks this side instead" (6th row ladder creation) and Blue's half of a fill-in assignment.
- **Grey shading:** outside the carrier (the README's rule); "may be Blue" (ladder creation 2nd row (b), 3rd row (c), (d)); "not needed" in sequences (`switchback-c6-3-to-5`); uncertain (`switchback-b6-2-to-4`, an open item in the README).
- **Lowercase letters:** decoration in templates (`toms-move-alternative-connection-up`), the subject of the claim in domination entries, a red stone's name in flanks (`x:c4`).
- **Numbers:** move order; any number anywhere turns the whole entry into a non-statement.

### 3. Entries whose proven statement differs from their text or diagram

- **Choice templates are proven at half strength.** HexWiki says of IV2k, IV3c, V2e, V2f, V2g and V2i "Red can choose to connect either stone to the edge, but cannot guarantee both". The catalogue marks one stone `↑`, so the solver proves only "the `↑` stone connects, the other helps" and the lemma (`lemmaOf`) has one terminal. `two-stones-on-the-fifth-row` states the same kind of claim with `A`/`B` labels and gets both goals proven (`proofSetupOf`). Two notations for one claim, with two strengths.
- **`pivoting-ladder-creation-template` drops a third of its claim.** Its diagram and text say "A connects, or B connects, or Red gets a ladder in the arrowed cells". `setupOf` gives every pivot the goal `[[A, EDGE], [B, EDGE]]`, so the ladder alternative is ignored. Its stored minimality proof (`data/proofs/pivoting-ladder-creation-template.json`, `spare: [6, 11, 16, 17]`) marks 4 cells as spare; 3 of them (6, 11, 17) are exactly the three `→` cells. The README attributes the spare cells to the weak pivot goal; the dropped ladder alternative is the more direct cause.
- **Strong and weak pivots get the same statement.** The pivoting template meanings say "Red can keep threatening to connect A until..." (HexWiki's strong definition); the solver checks "A or B, Blue first", which is HexWiki's weak pivot. So `weak-pivoting-template-a` and `pivoting-template-4th-row-a` claim different things in text and are checked identically. `pivots.ts` checks the strong form separately, offline, and the result is not stored in the entry.
- **Tom's move variants.** `toms-move-alternative-connection-up` copies HexWiki's diagram whose claim is "Tom's move still works when cell a is not empty, provided b connects to Red's main group". The data cannot say "a may be Blue" or "b is connected up" (b is an empty cell), so the proven statement is "the ↑ stone connects with a and b empty", which is Tom's move after Red's move, not the variant. `toms-move-tall-variant` has the same gap ("it only needs c and e to threaten to connect to Red's main group").
- **Parallel ladder escapes are read as single-row escapes.** `escapeOf` turns `parallel-ladder-escape-2-4-b`, `-2-4-c` and `-2-4-toms-space` into 4th row escapes and `parallel-ladder-escape-3-5-a` and `-3-5-b` into 5th row escapes, because they mark 4 or 5 `+` cells in one column. Their own texts say the opposite ("does not escape 3rd, 4th or 5th row ladders"). Nothing is unsound, since the solver cannot prove the false claim, but the true claim (a parallel escape) is never checked and the prover wastes budget on the false one.
- **Transcribed ladder escape templates are unprovable as encoded.** `ladder-escape-template-ii`, `-iva-2nd-row`, `-iiia-4th-row`, `-iva-4th-row` are plain connection claims ("the ↑ ladder stone connects even if Blue moves first") filed as escapes; `escapeOf` returns null (no `+` cells), so they get no proof, no card and no lemma.
- **Switchback templates do not follow HexWiki's definition (needs a check, not settled).** HexWiki's "switchback condition": Red connects the ladder stone, or occupies the switchback cell `a` (row k+2, one column after the `+` column) and connects it without using the two gap cells (the top two cells of the `+` column) or anything to their left; Theorem 12 makes one position sufficient for 2-to-4, Theorem 13 needs two (distance 0 and 1) for 3-to-5. The catalogue rewrote them as pivots with B on the top cell of the `+` column, which by my reading of the coordinates is one of HexWiki's gap cells, with no gap constraint, and proves 3-to-5 in one position. The two definitions may be equivalent, but nothing in the repository shows it.
- **5th row escapes 6 and 7 lost their qualifications.** HexWiki's text restricts which lower-row ladders they escape and at which distances; the catalogue text is the generic boilerplate, and the restriction lives only in `SHORT`.
- **Boilerplate contradicts diagrams.** Every `+` escape meaning says "Cells marked * are outside the pattern; a stone marked ↓ is already connected" even when the diagram has neither (`ladder-escape-2nd-row-1`). 31 meanings are empty.

### 4. Lemma coverage: what the solver can reuse

The solver's `Pattern` has three shapes: connection (`red`, `helpers`, `carrier`), pivot (`pivot`), escape (`ladder`). Per category (from `status.tsv`):

- **Ladder creation (27):** proven by `ladderGoals`, never a lemma (`lemmaOf` returns null when `laddersOf` is non-empty). So the solver can prove "this stone gets a ladder" but never use it. A creation template followed by a ladder link into a proven escape is exactly the composition the owner wants.
- **Switchback templates (12):** lemmas as pivots. `pivotLinks` joins B to A's group only by touching or one template, so the ladder back from B, which is the whole point of a switchback, is never used.
- **Switchback examples (22) and foldbacks (4):** numbered lines, no statement, no lemma.
- **Multi-arrow edge templates (10):** `edge-template-iv2r`, `v2n`, `v2o`, `vi2b`, `vi2c`, `king-a4-8`, `king-a4-11`, `king-a5-9`, `king-a5-24`, `king-a5-27`. Excluded because "they join those stones only if the stones are already one group, which a pattern cannot say". A pattern can say it: a precondition "these stones are in one red group" is cheap to test where the lemma is placed (`group[i] === group[j]`).
- **Flank (9) and bolstered (7) templates:** dropped by category. `flank-method-1` to `-4` claim "all the red stones are connected" (interior connection claims) and `flank-edge-template` is an edge template; they could be proven and used today if their category and labels were fixed.
- **Choice templates (7):** lemmas with only one of their two terminals (finding 3).

### 5. Categories mix statements with examples, and claim types

- **`ladder-escape-templates` (77)** holds 57 `+` escapes, 4 transcribed escape templates in ladder notation, 7 parallel escapes, 3 near escapes (sequences), 2 whole-board "creating a ladder escape" games, a third-row whole-board example and the ladder escape fork.
- **`switchbacks` (34)** holds 12 statements (pivot form) and 22 numbered examples on a corner board (`edges="bottom right"`).
- **`foldbacks` (4)** are all numbered examples.
- **`edge-templates` (114)** includes 6 Tom's move entries: puzzles with Red to move (`toms-move-3rd-5th`, a numbered first move), a whole-board position (`toms-move-bridge-first-position`, no edges) and variants.
- **`inferior-cells` (56)** holds at least eight claim types: dead, captured, vulnerable, capture-domination, mutual, switch- and kill-domination, star decomposition (with Blue to move), equivalence, fill-in with concession, strong reversibility. Only captured and vulnerable cells have a checker (`prove-kills.ts`), so 21 entries with targets and 18 without targets get no card.

Why the 168 entries without a card have none: 44 not proven within the budget or not provable as encoded (10 of them are the misencoded escapes of finding 3), 37 numbered lines, 39 inferior-cell entries without a checker or targets, 33 in dropped categories (corner 17, flank 9, bolstered 7), 14 proven only with the large budget, 1 whole board.

### 6. The catalogue is not the single source of truth

- **23 core patterns live in TypeScript** (`WRITTEN` in `cards.ts`): bridge, edge template II, ziggurat, III1b, III2a, IV1a, IV1b, IV2a, IV2b, IV2d, wheel, trapezoid, crescent, both basic pivots, Tom's move, the switchback puzzle, the C4 foldback, and the fork and dead/captured cell cards. Their `hexboard` is a string; catalogue entries use an object. 138 catalogue entries (161 prerequisite references) point at these ids.
- **Exercise kind is set by hand there** (`kind: 'puzzle'`, `'sequence'`), and nowhere in the catalogue.
- **Proof status is keyed by id only** (`proved.json`, `proofs/<id>.json`, no hash of the statement). `check-proofs.ts` replays proofs against the current diagram and would catch an edit, but the trainer trusts `proved.json` without it.
- **Prerequisites are hand-written and uneven**: V1a lists six, V1d none; 77 edge templates list none. The proofs already record which templates each one uses (`library`, `see-also.json`).
- **README counts drift**: it says 241 cards and 141 templates; the code builds 242 and 142.

### 7. Duplicates and aliases

- **One position, three framings:** `generous-capture-bridge` = `equivalent-patterns-8` = `bolstered-bridge-both-sides-a` (same stones and cells up to symmetry); `generous-capture-trapezoid` = `bolstered-trapezoid-b`. They are different claims about one position (captured, fill-in, bolstered), which a schema should hold as one position with several claims.
- **Intended duplicates:** `fork` and `ziggurat`, and the three `fillin-*` entries on the trapezoid, crescent and IV2d diagrams (README).
- **No non-minimal pairs:** no two connection templates with the same stones have nested carriers (checked up to translation and mirror).
- **Aliases live in prose:** 26 meanings consist only of "Matthew Seymour's book calls it template E-3". HexWiki's "4th row template with a bridge" is IV2i under another name, recorded nowhere.

### 8. Data hygiene

- **38 entries name cells that are not drawn.** The parser drops them silently. Most are `*` marks on cells hidden by `visible` (escapes, III2c, III2e, III2f). `ladder-escape-5th-row-6` names d1 and d2 on a 3-column board; HexWiki has the same typo, so the copy is faithful but the data is wrong.
- **`transcribed` (47 entries) is undocumented and unused**; `suspect` (1 entry) is unused by code.
- **Family templates have no form:** IV2m ("infinitely many related templates, with the two stones arbitrarily far apart") and "two stones on the fifth row" ("two or more empty hexes between them") are families; the entry holds one member.

### 9. Completeness

- **HexWiki edge templates rows 3 to 7, interior templates, switchbacks and foldbacks** are all present (I compared section lists of the downloaded pages).
- **King's page** was not audited cell by cell; 32 King entries were chosen without a recorded reason for the ones left out (presumably duplicates of HexWiki templates). Store `sameAs` for those.
- **Missing statement types rather than missing templates:** foldback, switchback-as-ladder-transformer, parallel escape, "Red to move wins" puzzles, choice templates, families. These block cards and lemmas more than any missing diagram does.

## Which categories have a rigorous definition today

- **Rigorous and implemented:** edge and interior connection templates (Blue first, every terminal group joined, the arrow rule); ladder escapes on rows 2 to 5 (Selinger's definitions and Theorems 1 to 11, implemented in `ladders.ts` with finite proof positions); ladder creation (Selinger's L_k pattern as the target, `ladderGoals`); captured cells (kill strategies).
- **Rigorous but implemented in a weaker or different form:** pivots (checked weak, described strong); switchbacks (pivot form instead of HexWiki's switchback condition and Theorems 12 and 13); choice templates (one stone only).
- **No definition in the data:** foldbacks, near escapes, parallel escapes (a definition exists in HexWiki prose: two ladder stones, "either one" goal), dead cells and dominations (precise in the literature, no checker), flank and bolstered templates, corner templates (needs a second edge in the solver).

## Proposed schema

Principle: split display from statement. Keep the HexWiki diagram, copied from the source, for drawing only; add a `statement` that is the only thing the solver, the prover and the trainer read. Every outside cell means "anything" (for a connection claim, the same as Blue); every symbol in `statement` has one meaning.

```jsonc
{
  "id": "edge-template-iv2k",
  "name": "Edge template IV2k",
  "aliases": [{ "by": "hexwiki", "name": "IV-2-k" }, { "by": "seymour", "name": "G-4" }],
  "source": { "url": "https://www.hexwiki.net/index.php/Fourth_row_edge_templates", "section": "IV-2-k", "transcribed": false },
  "display": { "size": "4x6", "edges": "bottom", "visible": "area(c2,a4,f4,f1)", "contents": "R d2 arrow(12):f1" },
  "statement": {
    "type": "connection",
    "edge": "bottom",                       // "bottom" or "none": the only edges the solver knows
    "carrier": "area(c2,a4,f4,f1)",         // cells in play, stones included
    "red": ["d2", "f1"], "blue": [],
    "toMove": "blue",
    "goal": { "forEach": [                  // choice: one claim per stone, same carrier
      { "connect": [["f1"], "edge"] },
      { "connect": [["d2"], "edge"] }
    ] }
  },
  "note": "Text shown after the goal sentence, which is generated from `statement`.",
  "prerequisites": []                       // teaching order only; proof dependencies come from proofs
}
```

Goal grammar (Red's aim; Blue moves first unless `toMove` says otherwise):

- **Side:** `"edge"`, `"top"`, or a list of cells that are joined outside the diagram (today's `↑` or `↓` group). A list may hold empty cells, for "this cell is connected up if Red plays it" (Tom's move's alternative connection up).
- **Outcomes:** `{ "connect": [Side, Side] }`; `{ "occupy": cell, "connect": [cell, Side], "avoid": [cells] }` (pivot cell, switchback cell with gap cells); `{ "ladder": { "group": Side, "row": k, "dir": "left" | "right", "at": [cells] } }` (a red stone on one of `at`, joined to `group`, with L_k clear, Blue to move, exactly today's `ladderGoals`).
- **Combinators:** `anyOf` (Red achieves one: pivot, ladder creation), `allOf` (both ladders, today's `bothGoals`), `forEach` (several claims on one carrier: choice templates, "Red picks the side" ladders).
- **`helpers`:** red stones that need not end connected; default: every red stone not in a Side.
- **`requires`:** preconditions for use as a lemma, for example `{ "sameGroup": ["b2", "a4"] }` for multi-arrow templates.

Ladder statements state their arrival instead of a ladder stone:

```jsonc
"statement": {
  "type": "ladder-escape",                 // also "switchback", "foldback", "parallel-escape"
  "edge": "bottom", "carrier": "...", "red": ["b2", "c3"],
  "arrival": { "row": 5, "from": "left", "column": ["a1", "a2", "a3", "a4", "a5"], "distances": [0, 1, 2] },
  "goal": { "connect": [["ladder-stone"], "edge"] },
  "grounded": []                           // today's ↓ stones
}
```

`distances` replaces `SHORT`; omitted means every distance, and the checker picks the finite positions from the theorem for that row. A switchback's goal is `anyOf: [connect ladder stone, occupy a avoiding gap cells]` checked at Theorem 12 or 13 positions, and its lemma reading is "a row-k ladder arriving here gives a connection or a row-(k+2) ladder going back from a". A foldback (proposed definition, mirroring HexWiki's switchback condition): a row-k ladder (k at least 4) arriving here gives a connection, or a red stone on row k−2 joined to the ladder group with L_(k−2) clear in the other direction; HexWiki has no distance theorem for it, so verify at listed distances. A parallel escape has two arrivals (rows 2 and 4, or 3 and 5) and an `anyOf` over the two ladder stones.

Other statement types:

- **`inferior`:** `{ "dead": cells }`, `{ "captured": { "by": "red", "cells": [...] } }`, `{ "dominates": { "player": "red", "better": c, "worse": [...] } }`, `{ "equivalent": { "replace": { "b2": "red" } } }`, `{ "fillin": { "red": [...], "blue": [...] } }`, `{ "vulnerable": ... }`, `{ "reversible": ... }`.
- **`example`:** `{ "line": ["R e3", "B d4", ...] }` plus an optional claim on the start position (`toMove: "red"`), which makes it a puzzle. Examples never become lemmas.
- **`family`:** `{ "repeat": { "columns": [...], "min": 2 } }` for IV2m and "two stones on the fifth row".

## Migration path, in small steps

1. **Move `WRITTEN` into the catalogue.** Give each entry an optional `exercise` field (`puzzle`, `sequence`, a note) so `cards.ts` holds no data. Behaviour must not change; `test-solver.ts` and `check-proofs.ts` should pass as they are.
2. **Add an explicit `statement`, generated from today's interpretation.** Write a one-off script that runs `cardOf`, `goalOf`, `choiceOf`, `escapeOf` and `SHORT` and writes what they mean into each entry. Then make the code read `statement` and delete the regular expressions, the category branches and `SHORT`. The stored proofs should still check unchanged: this step only moves meaning from code into data.
3. **Generate the goal sentence and the boilerplate meanings from `statement`.** Keep only hand-written notes; move Seymour and HexWiki names into `aliases`. This removes text that contradicts diagrams.
4. **Fix the misencoded entries, one small change each:** choice templates to `forEach` (IV2k, IV3c, V2e, V2f, V2g, V2i, and `two-stones-on-the-fifth-row` to the same form); `pivoting-ladder-creation-template` to a three-way `anyOf`; the 4 transcribed escape templates to `connection`; the parallel escapes to `parallel-escape`; Tom's move variants to sides that hold empty cells, or rewrite their text to what is proven; drop `*` marks on undrawn cells and fix `ladder-escape-5th-row-6`; give the 17 entries without `edges` an explicit value.
5. **Recategorise:** flank-method templates to interior and edge connections (then prove them); bolstered and generous-capture entries to `inferior` claims with `sameAs` links; split ladder escapes, switchbacks and foldbacks into statements and `example` entries.
6. **Add multi-arrow templates to the lemma library** with a `sameGroup` precondition.
7. **Make the ladder a first-class outcome in the solver.** Let a ladder creation instance be a link whose output is "connected, or a ladder stone on these cells", chained with the existing ladder links into proven escapes; then switchbacks per HexWiki's definition (ladder in, ladder out two rows up), then foldbacks with the definition above. This is the README's own open item ("ladders as links", "this template gives a ladder in this direction with this carrier").
8. **Store a hash of `statement` in each proof file** so a stale proof is detected by construction, and derive teaching prerequisites from the proofs' `library` where the hand-written list is empty.

Corner templates stay out until the solver's `Region` supports a second edge; with `statement.edge` explicit they would then need no format change.
