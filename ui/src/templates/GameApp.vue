<script setup lang="ts">
/*
 * A human game whose first static proof (staticWin.ts) uses the pattern, at that position: the
 * cells of the pattern's links are shaded, and + marks the move that makes their threat. The game
 * is the hash's (#game/<pattern>/<game id>), or a random one, then written into the hash.
 */
import { computed, shallowRef } from 'vue';
import { parseHexworldString } from '../shared/app/hexworld.js';
import HexBoard, { type CellLook } from './HexBoard.vue';
import { problemById } from './cards.js';
import { ladderOf } from './engine.js';
import { type Hex } from './geometry.js';
import { type ProofLink, staticProof } from './staticWin.js';

const props = defineProps<{ pattern: string; game?: string }>();

interface Line { id: string; hexplorer?: string; player?: 'red' | 'blue'; patterns?: string[] }

const name = problemById.get(props.pattern)?.name ?? props.pattern;
const uses = (pattern: string) => pattern === props.pattern || ladderOf(pattern) === props.pattern;
const shown = shallowRef<{ line: Line; n: number; k: number; stones: Map<string, 'red' | 'blue'>; links: ProofLink[] } | null>(null);

let using: Line[] = [];
const show = (id?: string) => {
    const line = using.find(l => l.id === id) ?? using[Math.floor(Math.random() * using.length)];
    history.replaceState(null, '', `#game/${props.pattern}/${line.id}`);
    const { size: n, moves, cursorMoveCount } = parseHexworldString(line.hexplorer!);
    const k = cursorMoveCount ?? moves.length;
    const stones = new Map<string, 'red' | 'blue'>();
    moves.slice(0, k).forEach((move, i) => {
        if (move === 'swap-pieces') {
            // Red's first stone becomes Blue's, mirrored across the long diagonal.
            const [[cell]] = stones;
            stones.delete(cell);
            const [, letters, row] = /^([a-z]+)(\d+)$/.exec(cell)!;
            stones.set(nameOf(Number(row), column(letters)), 'blue');
        } else if (move !== 'pass') stones.set(move, i % 2 ? 'blue' : 'red');
    });
    shown.value = { line, n, k, stones, links: staticProof(n, moves, line.player!)(k)!.filter(link => uses(link.pattern)) };
};
fetch(new URL('./data/static-wins-humans-games.jsonl', import.meta.url))
    .then(response => response.text())
    .then(text => {
        using = text.split('\n').filter(Boolean).map(t => JSON.parse(t) as Line).filter(l => l.patterns?.some(uses));
        show(props.game);
    });

const column = (letters: string) => [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 96, 0);
const nameOf = (x: number, y: number) => {
    let letters = '';
    for (let c = x; c > 0; c = Math.floor((c - 1) / 26)) letters = String.fromCharCode(97 + (c - 1) % 26) + letters;
    return `${letters}${y}`;
};

/** The board as PlayHex shows it, Red's rows 1 and n at the top and bottom: x + y, n - y + 1 in the trainer's coordinates. */
const board = (n: number) => {
    const hexes: Hex[] = [];
    const cellOf = new Map<string, string>();
    for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
        const h = { c: x + y, r: n - y + 1 };
        hexes.push(h);
        cellOf.set(`${h.c},${h.r}`, nameOf(x, y));
    }
    return {
        hexes, cellOf,
        sides: [
            { side: 'top' as const, hexes: hexes.filter(h => h.r === n) },
            { side: 'left' as const, hexes: hexes.filter(h => h.c - (n - h.r + 1) === 1) },
            { side: 'right' as const, hexes: hexes.filter(h => h.c - (n - h.r + 1) === n) },
        ],
    };
};

const drawn = computed(() => shown.value && board(shown.value.n));
const look = (cellOf: Map<string, string>) => (h: Hex): CellLook => {
    const { stones, links } = shown.value!;
    const cell = cellOf.get(`${h.c},${h.r}`)!;
    return {
        fill: stones.get(cell) ?? 'plain',
        label: links.some(link => link.move === cell) ? '+' : undefined,
        tint: links.some(link => link.carrier.includes(cell)) ? '#fdc086' : undefined,
    };
};
</script>

<template>
    <main class="trainer proof">
        <header class="task-head">
            <a class="small" href="catalogue.html">← templates</a>
            <span>A human game won with: {{ name }}</span>
        </header>
        <template v-if="shown && drawn">
            <p>
                After {{ shown.k }} moves, {{ shown.k % 2 ? 'Blue' : 'Red' }} to move, {{ shown.line.player === 'red' ? 'Red' : 'Blue' }}'s win
                is proved without search for the first time.
                The shaded cells are those of {{ name }} in the proof<template v-if="shown.links.some(link => link.move)">, and + is the move that makes its threat</template>.
            </p>
            <HexBoard :hexes="drawn.hexes" :look="look(drawn.cellOf)" :edge="true" :sides="drawn.sides" @tap="() => {}" />
            <p>
                <a :href="`index.html#${shown.line.hexplorer}`" target="_blank">Open the game in Hexplorer</a>
                · <button class="link" @click="show()">another game</button>
            </p>
        </template>
        <p v-else>Loading…</p>
    </main>
</template>
