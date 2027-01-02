<script setup lang="ts">
/*
 * The list of templates, the whole catalogue: each pattern's diagram, how often it is needed and
 * attacked in PlayHex games (data/occurrence*.json, scripts/occurrence.ts), how often the first
 * static proof of a won game needs it, or shows it once links that make a template are replaced by
 * it (data/static-wins*.json, scripts/static-wins.ts), and links to its exercise and its proof.
 */
import { computed } from 'vue';
import HexBoard, { diagramLook } from './HexBoard.vue';
import { type Card, CATEGORIES, CATEGORY_ORDER, cardById, type Entry, problemById } from './cards.js';
import catalogue from './data/catalogue.json';
import allGames from './data/occurrence.json';
import humanGames from './data/occurrence-humans.json';
import allWins from './data/static-wins.json';
import humanWins from './data/static-wins-humans.json';
import { lemmaOf } from './engine.js';
import { EXPLAINED } from './explained.js';
import { useQueryParam } from './queryParam.js';
import { hexboardOf, positionFromHexboard, positionOf } from './template.js';

interface Occurrence { games: number; patterns: Record<string, { needed: number; attacked: number }> }
interface Wins { games: number; templates: Record<string, number>; recognized: Record<string, number> }

const POPULATIONS: Record<string, { label: string; occurrence: Occurrence; wins: Wins }> = {
    all: { label: 'All games', occurrence: allGames, wins: allWins },
    humans: { label: 'Games between two humans', occurrence: humanGames, wins: humanWins },
};
const COLUMNS = {
    needed: 'Needed for a threat',
    attacked: 'Attacked',
    wins: 'Needed for victory',
    recognized: 'Recognized in wins',
} as const;
type Column = keyof typeof COLUMNS;

// The list's choices are in the URL (?search=bridge&games=humans&category=...&sort=...).
const search = useQueryParam('search', '', 'replaceState');
const population = useQueryParam('games', 'all');
const sort = useQueryParam<Column | 'name'>('sort', 'needed');
const category = useQueryParam('category', '');

/** A share of games, or undefined where it was not measured. */
const rate = (count: number | undefined, total: number | undefined) => count === undefined || !total ? undefined : count / total;
const percent = (x: number | undefined) => x === undefined ? '–' : x > 0 && x < 0.0001 ? '<0.01%' : `${(100 * x).toFixed(x < 0.01 ? 2 : 1)}%`;

/** Only patterns the solver uses as links can be in a proof, and the ladders L_k that ladder links use. The stored statistics are older than the run card. */
const winRate = (card: Card, counts: Record<string, number>, games: number) =>
    lemmaOf(card) && card.kind !== 'run' ? rate(counts[card.id] ?? 0, games) : card.category === 'Ladders' ? rate(counts[card.id], games) : undefined;

const rows = computed(() => {
    const { occurrence, wins } = POPULATIONS[population.value];
    const words = search.value.toLowerCase().split(/\s+/);
    const list = (catalogue as Entry[])
        .filter(entry => !category.value || CATEGORIES[entry.category] === category.value)
        .filter(entry => words.every(word => entry.name.toLowerCase().includes(word)))
        .map(entry => {
            const card = problemById.get(entry.id);
            // A cells pattern connects nothing: its counts are its diagram's (Fork's are the ziggurat's).
            const counts = card?.kind === 'cells' ? undefined : occurrence.patterns[entry.id];
            return {
                entry,
                exercise: cardById.get(entry.drilledBy ?? entry.id),
                needed: rate(counts?.needed, occurrence.games),
                attacked: rate(counts?.attacked, occurrence.games),
                wins: card && winRate(card, wins.templates, wins.games),
                recognized: card && winRate(card, wins.recognized, wins.games),
            };
        });
    const key = sort.value;
    return key === 'name'
        ? list.sort((a, b) => a.entry.name.localeCompare(b.entry.name, 'en', { numeric: true }))
        : list.sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1));
});

const DIAGRAMS = new Map((catalogue as Entry[]).map(entry => {
    const hexboard = hexboardOf(entry);
    const position = { ...positionFromHexboard(hexboard), gates: positionOf({ hexboard, claims: entry.claims ?? [] }).gates };
    return [entry.id, { position, look: diagramLook(position, false) }];
}));
</script>

<template>
    <main class="trainer catalogue">
        <header class="task-head">
            <a class="small" href="templates.html">← trainer</a>
        </header>
        <h1>Hex templates</h1>
        <details class="small">
            <summary>What the rates mean, and why some patterns have no exercise</summary>
            <p>
                The rates are shares of the {{ allGames.games.toLocaleString('en') }} games of PlayHex's export
                ({{ humanGames.games.toLocaleString('en') }} of them between two humans), for either player.
            </p>
            <p><b>Needed for a threat</b>: at some moment, the pattern is on the board and no simpler template connects the same stones.</p>
            <p><b>Attacked</b>: the opponent played inside it while it was needed.</p>
            <p>
                <b>Needed for victory</b>: the game ends in a win the solver proves without searching, and the first such
                proof needs the pattern: of the proofs there, the one that needs the earliest cards in the trainer's order
                (on a sample of {{ allWins.games.toLocaleString('en') }} games, and of {{ humanWins.games.toLocaleString('en') }} games between two humans).
            </p>
            <p><b>Recognized in wins</b>: the same proof, with the links that make up a template where it splits into them replaced by that template.</p>
            <p><b>No exercise</b>: the trainer has no proof of the pattern yet, cannot judge answers on it fast enough,
                would need too many exercises to drill it, or cannot check what it says, for instance that two positions are equivalent.</p>
        </details>
        <p class="controls">
            <label>Name <input v-model="search" type="search"></label>
            <label>Games
                <select v-model="population">
                    <option v-for="(p, id) in POPULATIONS" :key="id" :value="id">{{ p.label }}</option>
                </select>
            </label>
            <label>Category
                <select v-model="category">
                    <option value="">Every category</option>
                    <option v-for="c in CATEGORY_ORDER" :key="c" :value="c">{{ c }}</option>
                </select>
            </label>
            <label>Sort by
                <select v-model="sort">
                    <option v-for="(label, id) in COLUMNS" :key="id" :value="id">{{ label }}</option>
                    <option value="name">Name</option>
                </select>
            </label>
        </p>
        <p v-if="!rows.length">No pattern matches.</p>
        <table v-else>
            <thead>
                <tr>
                    <th colspan="2" />
                    <th v-for="(label, id) in COLUMNS" :key="id" class="rate-head" :class="{ sorted: sort === id }">{{ label }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in rows" :key="row.entry.id">
                    <td class="diagram">
                        <HexBoard :hexes="DIAGRAMS.get(row.entry.id)!.position.hexes" :look="DIAGRAMS.get(row.entry.id)!.look" :edge="DIAGRAMS.get(row.entry.id)!.position.edge" :sides="DIAGRAMS.get(row.entry.id)!.position.sides" :scale="0.8" />
                    </td>
                    <td class="about">
                        <a v-if="row.entry.source" :href="row.entry.source" target="_blank">{{ row.entry.name }}</a>
                        <span v-else>{{ row.entry.name }}</span>
                        <span class="status">{{ CATEGORIES[row.entry.category] }}</span>
                        <a v-if="row.exercise" class="status" :href="`templates.html#card/${row.exercise.id}`">practise</a>
                        <span v-else class="status">no exercise</span>
                        <a v-if="EXPLAINED[row.entry.id]" class="status" :href="`#proof/${row.entry.id}`">proof</a>
                        <a v-if="POPULATIONS.humans.wins.recognized[row.entry.id]" class="status" :href="`#game/${row.entry.id}`">a human game it wins</a>
                    </td>
                    <td v-for="(_, id) in COLUMNS" :key="id" class="rate" :class="{ sorted: sort === id }">{{ percent(row[id]) }}</td>
                </tr>
            </tbody>
        </table>
    </main>
</template>

<style>
.catalogue.trainer { max-width: 46rem; }
.catalogue .controls { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; align-items: center; }
/* Safari on iPhone zooms in on a focused field whose text is under 16px. */
.catalogue :is(input, select) { font: inherit; max-width: 100%; }
.catalogue table { width: 100%; border-collapse: collapse; }
.catalogue th { position: sticky; top: 0; background: #fbfaf6; font-size: 0.8rem; font-weight: normal; color: #555; text-align: right; vertical-align: bottom; padding: 0.3rem 0 0.3rem 0.5rem; }
.catalogue td { border-bottom: 1px solid #eee; padding: 0.3rem 0 0.3rem 0.5rem; }
.catalogue .diagram { width: 9rem; padding-left: 0; }
/* Otherwise a long name without spaces squeezes the diagrams on a phone. */
.catalogue .about { overflow-wrap: anywhere; }
.catalogue .about a, .catalogue .about span { display: block; }
.catalogue .rate { text-align: right; white-space: nowrap; font-size: 0.85rem; color: #555; }
.catalogue .sorted { color: #222; font-weight: 600; }
@media (max-width: 36rem) {
    .catalogue .diagram { width: 8rem; }
    /* Of the rates, a phone has room only for the one the list is sorted by. */
    .catalogue :is(.rate, .rate-head):not(.sorted) { display: none; }
}
</style>
