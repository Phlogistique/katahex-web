<script setup lang="ts">
/*
 * A human game whose static proof (staticWin.ts, at the position scripts/static-wins.ts picks)
 * uses the pattern, at that position, shown as the template proofs show a position: the links of
 * the winner's chain each shaded in a colour, or each of the winner's threats on its own board,
 * with + on its move. The game is the hash's (#game/<pattern>/<game id>), or a random one, then
 * written into the hash.
 */
import { computed, shallowRef } from 'vue';
import { parseHexworldString } from '../shared/app/hexworld.js';
import HexBoard, { type CellLook } from './HexBoard.vue';
import { ladderOf } from './engine.js';
import { type Hex } from './geometry.js';
import ProofLinks from './ProofLinks.vue';
import { COLOURS, nameOf } from './proofLegend.js';
import { type ProofLink, staticProof } from './staticWin.js';

const props = defineProps<{ pattern: string; game?: string }>();

interface Line { id: string; hexplorer?: string; player?: 'red' | 'blue'; patterns?: string[] }

const name = nameOf(props.pattern);
const uses = (pattern: string) => pattern === props.pattern || ladderOf(pattern) === props.pattern;
const shown = shallowRef<{
    line: Line; n: number; k: number; swapped: boolean; last?: string;
    stones: Map<string, 'red' | 'blue'>; chain?: ProofLink[]; threats: { move: string; area: string[]; patterns: string[] }[];
} | null>(null);

let using: Line[] = [];
const show = (id?: string) => {
    const line = using.find(l => l.id === id) ?? using[Math.floor(Math.random() * using.length)];
    history.replaceState(null, '', `#game/${props.pattern}/${line.id}`);
    const { size: n, moves, cursorMoveCount } = parseHexworldString(line.hexplorer!);
    const k = cursorMoveCount ?? moves.length;
    const stones = new Map<string, 'red' | 'blue'>();
    let last: string | undefined;
    moves.slice(0, k).forEach((move, i) => {
        if (move === 'swap-pieces') {
            // Red's first stone becomes Blue's, mirrored across the long diagonal.
            const [[cell]] = stones;
            stones.delete(cell);
            const [, letters, row] = /^([a-z]+)(\d+)$/.exec(cell)!;
            last = cellName(Number(row), column(letters));
            stones.set(last, 'blue');
        } else if (move !== 'pass') stones.set(last = move, i % 2 ? 'blue' : 'red');
    });
    const links = staticProof(n, moves, line.player!)(k)!;
    const threats = new Map<string, ProofLink[]>();
    for (const link of links) if (link.move) threats.set(link.move, [...threats.get(link.move) ?? [], link]);
    shown.value = {
        line, n, k, swapped: moves[1] === 'swap-pieces' && k > 1, last, stones,
        chain: threats.size ? undefined : links,
        threats: [...threats].map(([move, links]) => ({ move, area: links.flatMap(link => link.carrier), patterns: links.map(link => link.pattern) })),
    };
};
fetch(new URL('./data/static-wins-humans-games.jsonl', import.meta.url))
    .then(response => response.text())
    .then(text => {
        using = text.split('\n').filter(Boolean).map(t => JSON.parse(t) as Line).filter(l => l.patterns?.some(uses));
        show(props.game);
    });

const column = (letters: string) => [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 96, 0);
const cellName = (x: number, y: number) => {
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
        cellOf.set(`${h.c},${h.r}`, cellName(x, y));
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
/** A board: its cells, shaded by `tint`, + on `move`, and the last move ringed. */
const look = (cellOf: Map<string, string>, tint: (cell: string) => string | undefined, move?: string) => (h: Hex): CellLook => {
    const { stones, last } = shown.value!;
    const cell = cellOf.get(`${h.c},${h.r}`)!;
    return { fill: stones.get(cell) ?? 'plain', label: cell === move ? '+' : undefined, tint: tint(cell), ring: cell === last ? '#222' : undefined };
};
/** The main board, with the chain's links each in its colour. */
const lookChain = (cellOf: Map<string, string>) => look(cellOf, cell => {
    const k = shown.value!.chain?.findIndex(link => link.carrier.includes(cell)) ?? -1;
    return k >= 0 ? COLOURS[k % COLOURS.length] : undefined;
});
const threatBoard = computed(() => drawn.value && {
    ...drawn.value, edge: true,
    look: (k: number) => {
        const threat = shown.value!.threats[k];
        return look(drawn.value!.cellOf, cell => threat.area.includes(cell) ? COLOURS[k % COLOURS.length] : undefined, threat.move);
    },
});
const colour = (player?: string) => player === 'red' ? 'Red' : 'Blue';
</script>

<template>
    <main class="trainer proof">
        <header class="task-head">
            <a class="small" href="catalogue.html">← templates</a>
            <span>A human game won with: {{ name }}</span>
        </header>
        <template v-if="shown && drawn && threatBoard">
            <p>
                After {{ shown.k }} moves<template v-if="shown.swapped">, Blue having swapped at move 2</template>,
                {{ shown.k % 2 ? 'Blue' : 'Red' }} to move. The last move is ringed.
            </p>
            <HexBoard :hexes="drawn.hexes" :look="lookChain(drawn.cellOf)" :edge="true" :sides="drawn.sides" @tap="() => {}" />
            <ProofLinks :player="colour(shown.line.player)" :chain="shown.chain" :threats="shown.threats" :board="threatBoard" :strong="uses">
                {{ shown.k % 2 ? 'Blue' : 'Red' }} cannot stop them all.</ProofLinks>
            <p>
                <a :href="`index.html#${shown.line.hexplorer}`" target="_blank">Open the game in Hexplorer</a>
                · <button class="link" @click="show()">another game</button>
            </p>
        </template>
        <p v-else>Loading…</p>
    </main>
</template>
