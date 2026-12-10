<script setup lang="ts">
/*
 * The list of templates: each pattern's diagram, how often it is needed and attacked in PlayHex
 * games (data/occurrence*.json, scripts/occurrence.ts), how often the first static proof of a won
 * game uses it (data/static-wins*.json, scripts/static-wins.ts), and a link to its proof.
 */
import { computed, ref } from 'vue';
import HexBoard, { type CellLook } from './HexBoard.vue';
import { CATEGORY_ORDER, type Card, problemById } from './cards.js';
import allGames from './data/occurrence.json';
import humanGames from './data/occurrence-humans.json';
import allWins from './data/static-wins.json';
import humanWins from './data/static-wins-humans.json';
import { lemmaOf } from './engine.js';
import { EXPLAINED } from './explained.js';
import { type Hex, hexKey } from './geometry.js';
import { positionFromHexboard } from './template.js';

interface Occurrence { games: number; patterns: Record<string, { needed: number; attacked: number }> }
interface Wins { games: number; templates: Record<string, number> }

const POPULATIONS: Record<string, { label: string; occurrence: Occurrence; wins: Wins }> = {
    all: { label: 'All games', occurrence: allGames, wins: allWins },
    humans: { label: 'Games between two humans', occurrence: humanGames, wins: humanWins },
};
const COLUMNS = {
    needed: 'Needed for a threat',
    attacked: 'Attacked',
    wins: 'Needed for victory',
} as const;
type Column = keyof typeof COLUMNS;

const population = ref('all');
const sort = ref<Column | 'name'>('needed');
const category = ref('');

/** A share of games, or undefined where it was not measured. */
const rate = (count: number | undefined, total: number | undefined) => count === undefined || !total ? undefined : count / total;
const percent = (x: number | undefined) => x === undefined ? '–' : `${(100 * x).toFixed(x < 0.01 ? 2 : 1)}%`;

const rows = computed(() => {
    const { occurrence, wins } = POPULATIONS[population.value];
    const list = [...problemById.values()]
        .filter(card => !category.value || card.category === category.value)
        .map(card => {
            const counts = occurrence.patterns[card.id];
            return {
                card,
                needed: rate(counts?.needed, occurrence.games),
                attacked: rate(counts?.attacked, occurrence.games),
                // Only patterns the solver uses as links can be in a proof.
                wins: lemmaOf(card) ? rate(wins.templates[card.id] ?? 0, wins.games) : undefined,
            };
        });
    const key = sort.value;
    return key === 'name'
        ? list.sort((a, b) => a.card.name.localeCompare(b.card.name))
        : list.sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1));
});

const diagramOf = (card: Card) => {
    const position = positionFromHexboard(card.hexboard);
    const region = new Set(position.region.map(hexKey));
    const red = new Set(position.red.map(hexKey));
    const blue = new Set(position.blue.map(hexKey));
    return {
        position,
        look: (h: Hex): CellLook => {
            const k = hexKey(h);
            const label = position.labels.get(k);
            return {
                fill: red.has(k) ? 'red' : blue.has(k) ? 'blue' : region.has(k) ? 'carrier' : 'off',
                label: label && !/^\d+$/.test(label) ? label : undefined,
            };
        },
    };
};
const DIAGRAMS = new Map([...problemById.values()].map(card => [card.id, diagramOf(card)]));

/** Each human game won statically, with its proof (scripts/static-wins.ts), fetched on the first click. */
let proofs: Promise<{ hexplorer?: string; links?: [string, string][] }[]> | undefined;
/** Opens in Hexplorer, at its first static win, a random human game whose proof uses the pattern. */
const openGame = async (id: string) => {
    // Opened now, while the click still allows a new tab.
    const tab = window.open('', '_blank')!;
    proofs ??= fetch(new URL('./data/static-wins-humans-games.jsonl', import.meta.url))
        .then(response => response.text())
        .then(text => text.split('\n').filter(Boolean).map(line => JSON.parse(line)));
    const using = (await proofs).filter(game => game.links?.some(([pattern]) => pattern === id));
    tab.location.href = `index.html#${using[Math.floor(Math.random() * using.length)].hexplorer}`;
};
</script>

<template>
    <main class="trainer catalogue">
        <header class="task-head">
            <a class="small" href="templates.html">← trainer</a>
        </header>
        <h1>Hex templates</h1>
        <p class="small">
            How often each pattern occurs in the {{ allGames.games.toLocaleString('en') }} games of PlayHex's export
            ({{ humanGames.games.toLocaleString('en') }} of them between two humans), for either player.
            <b>Needed for a threat</b>: games where, at some moment, the pattern is on the board and no simpler
            template connects the same stones. <b>Attacked</b>: games where the opponent played inside it while it was
            needed. <b>Needed for victory</b>: games that end in a win the solver proves without searching, and whose
            first such proof uses the pattern (on a sample of {{ allWins.games.toLocaleString('en') }} games, and of
            {{ humanWins.games.toLocaleString('en') }} games between two humans).
        </p>
        <p class="controls">
            <select v-model="population">
                <option v-for="(p, id) in POPULATIONS" :key="id" :value="id">{{ p.label }}</option>
            </select>
            <select v-model="category">
                <option value="">Every category</option>
                <option v-for="c in CATEGORY_ORDER" :key="c" :value="c">{{ c }}</option>
            </select>
            <label>Sort by
                <select v-model="sort">
                    <option v-for="(label, id) in COLUMNS" :key="id" :value="id">{{ label }}</option>
                    <option value="name">Name</option>
                </select>
            </label>
        </p>
        <ul>
            <li v-for="row in rows" :key="row.card.id">
                <div class="diagram">
                    <HexBoard :hexes="DIAGRAMS.get(row.card.id)!.position.hexes" :look="DIAGRAMS.get(row.card.id)!.look" :edge="DIAGRAMS.get(row.card.id)!.position.edge" @tap="() => {}" />
                </div>
                <div class="about">
                    <a :href="row.card.source" target="_blank">{{ row.card.name }}</a>
                    <span class="status">{{ row.card.category }}</span>
                    <a v-if="EXPLAINED[row.card.id]" class="status" :href="`#proof/${row.card.id}`" target="_blank">proof</a>
                    <a v-if="POPULATIONS.humans.wins.templates[row.card.id]" class="status" href="" @click.prevent="openGame(row.card.id)">a human game it wins</a>
                </div>
                <dl class="rates">
                    <template v-for="(label, id) in COLUMNS" :key="id">
                        <dt :class="{ sorted: sort === id }">{{ label }}</dt>
                        <dd :class="{ sorted: sort === id }">{{ percent(row[id]) }}</dd>
                    </template>
                </dl>
            </li>
        </ul>
    </main>
</template>

<style>
.catalogue.trainer { max-width: 46rem; }
.catalogue .controls { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
.catalogue li { align-items: center; gap: 0.8rem; }
.catalogue .diagram { width: 7rem; flex: none; }
.catalogue .about { flex: 1; display: flex; flex-direction: column; }
.catalogue .rates { display: grid; grid-template-columns: auto auto; gap: 0 0.6rem; margin: 0; font-size: 0.85rem; color: #555; }
.catalogue .rates dd { margin: 0; text-align: right; }
.catalogue .rates .sorted { color: #222; font-weight: 600; }
</style>
