<script setup lang="ts">
/*
 * A template's validity proof, from data/explained/<id>.json (scripts/explain-proofs.ts): one
 * position at a time, with Blue to move. The page shows Red's threats that leave Blue only some
 * cells, and Blue's moves there, lettered by Red's answer. Choosing a letter shows the next
 * position, its moves numbered; the breadcrumb goes back. A position reached by several lines is
 * numbered once, in the order a breadth-first walk from the start finds it. A position whose fight
 * another one shows points there.
 */
import { computed, ref, shallowRef } from 'vue';
import HexBoard, { type CellLook } from './HexBoard.vue';
import { cardById, problemById } from './cards.js';
import { proofSetupOf } from './engine.js';
import { EXPLAINED, type Explained, type ExplainedNode } from './explained.js';
import { type Hex } from './geometry.js';
import { BLUE, EMPTY, RED } from './solver.js';

const props = defineProps<{ id: string }>();

const COLOURS = ['#7fc97f', '#beaed4', '#fdc086', '#80b1d3', '#f0a3c8', '#bfe0a0'];
/** In a path, the step from a position to the one whose fight it shares. */
const AS = -1;
const letter = (k: number) => k === AS ? '≈' : String.fromCharCode(97 + k);
const nameOf = (pattern: string) => pattern === 'double' ? 'two common empty neighbours'
    : pattern === 'or' ? 'two Red moves that each connect, through cells that do not overlap'
    : pattern === 'ladder' ? 'a ladder' : problemById.get(pattern)?.name ?? pattern;

const card = problemById.get(props.id);
const setup = card && proofSetupOf(card);
const graph = shallowRef<Explained | null>(null);
const missing = ref(!card || !EXPLAINED[props.id]);
if (!missing.value) EXPLAINED[props.id]().then(g => graph.value = g);

/** How each position was first reached, walking breadth first from the start, and its number. */
const first = computed(() => {
    const g = graph.value;
    const found = new Map<string, { number: number; from?: { key: string; group: number } }>();
    if (!g) return found;
    found.set(g.root, { number: 1 });
    for (const key of found.keys()) {
        const nexts = g.nodes[key].as ? [g.nodes[key].as!] : g.nodes[key].groups.map(group => group.next);
        nexts.forEach((next, k) => {
            if (!found.has(next)) found.set(next, { number: found.size + 1, from: { key, group: g.nodes[key].as ? AS : k } });
        });
    }
    return found;
});

/** The positions shown, from the start: each reached by a group of the one before. */
const path = ref<{ key: string; group?: number }[]>([]);
const current = computed(() => {
    const g = graph.value;
    if (!g) return null;
    const steps = path.value.length ? path.value : [{ key: g.root }];
    const at = steps.at(-1)!;
    return { key: at.key, node: g.nodes[at.key], before: steps.length > 1 ? steps.at(-2)!.key : null, group: at.group, steps };
});

const open = (group: number) => {
    const c = current.value!;
    path.value = [...c.steps, { key: group === AS ? c.node.as! : c.node.groups[group].next, group }];
};
const back = (k: number) => path.value = current.value!.steps.slice(0, k + 1);
/** The line that first reached this position. */
const firstLine = (key: string) => {
    const steps: { key: string; group?: number }[] = [];
    for (let at: string | undefined = key; at;) {
        const from: { key: string; group: number } | undefined = first.value.get(at)!.from;
        steps.unshift({ key: at, group: from?.group });
        at = from?.key;
    }
    path.value = steps;
};

const cells = (key: string) => [...key].map(Number);

/** The labels the current position shows: the moves that led here, numbered, and Blue's moves, lettered. */
const look = (h: Hex): CellLook => {
    const c = current.value!;
    const i = setup!.region.at(h)!;
    const state = cells(c.key);
    const fill = state[i] === RED ? 'red' : state[i] === BLUE ? 'blue' : 'carrier';
    if (c.before !== null && c.group !== undefined && c.group !== AS) {
        const group = graph.value!.nodes[c.before].groups[c.group];
        const moves = [group.blue[0], ...group.line];
        if (moves.includes(i)) return { fill, label: `${moves.indexOf(i) + 1}` };
        if (group.blue.includes(i)) return { fill, label: '=' };
        if (state[i] === BLUE && cells(c.before)[i] === EMPTY) return { fill, label: '×' };
    }
    const chain = c.node.chain?.findIndex(link => link.cells.includes(i)) ?? -1;
    if (chain >= 0) return { fill, tint: COLOURS[chain % COLOURS.length] };
    const k = c.node.groups.findIndex(g => g.blue.includes(i));
    return k >= 0 ? { fill, label: letter(k), ring: '#2259a8' } : { fill };
};

const lookThreat = (node: ExplainedNode, k: number, key: string) => (h: Hex): CellLook => {
    const i = setup!.region.at(h)!;
    const state = cells(key);
    const threat = node.threats[k];
    return {
        fill: state[i] === RED ? 'red' : state[i] === BLUE ? 'blue' : 'carrier',
        label: i === threat.move ? '+' : undefined,
        tint: threat.area.includes(i) ? COLOURS[k % COLOURS.length] : undefined,
    };
};

const tap = (h: Hex) => {
    const k = current.value!.node.groups.findIndex(g => g.blue.includes(setup!.region.at(h)!));
    if (k >= 0) open(k);
};

const edge = setup ? setup.region.onEdge.some(Boolean) : false;
const numberOf = (key: string) => first.value.get(key)?.number;
const reachedOtherwise = computed(() => {
    const c = current.value;
    if (!c || c.before === null) return false;
    const from = first.value.get(c.key)!.from!;
    return from.key !== c.before || from.group !== c.group;
});
</script>

<template>
    <main class="trainer proof">
        <header class="task-head">
            <a class="small" href="templates.html">← cards</a>
            <span>Proof: {{ card ? (cardById.get(id) ?? card).name : id }}</span>
        </header>
        <p v-if="missing">No proof is shown for this template.</p>
        <template v-else-if="current && setup">
            <p class="small crumbs">
                <template v-for="(step, k) in current.steps" :key="k">
                    <span v-if="k"> › {{ letter(step.group!) }} › </span>
                    <button class="link" :disabled="k === current.steps.length - 1" @click="back(k)">n°{{ numberOf(step.key) }}</button>
                </template>
            </p>
            <p v-if="reachedOtherwise" class="small">
                Position n°{{ numberOf(current.key) }} is also reached by another line:
                <button class="link" @click="firstLine(current.key)">see the line that first reaches it</button>.
            </p>
            <HexBoard :hexes="setup.region.hexes" :look="look" :edge="edge" @tap="tap" />
            <p v-if="current.before !== null && current.group !== AS" class="small">
                Numbers: the moves since n°{{ numberOf(current.before) }}, Blue first.
                = : Blue's other moves that Red answers the same way. × : cells no one needs, filled for Blue.
            </p>
            <template v-if="current.node.chain">
                <p>Red is connected{{ current.node.chain.length ? ' by:' : '.' }}</p>
                <ul class="legend">
                    <li v-for="(link, k) in current.node.chain" :key="k">
                        <span class="swatch" :style="{ background: COLOURS[k % COLOURS.length] }" /> {{ nameOf(link.pattern) }}
                    </li>
                </ul>
            </template>
            <p v-else-if="current.node.as">
                Blue to move. Red answers as in <button class="link" @click="open(AS)">n°{{ numberOf(current.node.as) }}</button>:
                the stones that differ from there change none of Red's answers.
            </p>
            <template v-else>
                <p v-if="current.node.groups.length">
                    Blue to move. Blue's moves that need an answer are lettered; choose one to see Red's answer.
                </p>
                <p v-else>Blue to move, but Red has threats whose cells do not all overlap: Blue cannot stop them all.</p>
                <ul class="groups">
                    <li v-for="(group, k) in current.node.groups" :key="k">
                        <button class="link" @click="open(k)">{{ letter(k) }}: {{ group.blue.length }} Blue move{{ group.blue.length > 1 ? 's' : '' }},
                            {{ Math.ceil(group.line.length / 2) }} Red move{{ group.line.length > 1 ? 's' : '' }}
                            → n°{{ numberOf(group.next) }}</button>
                    </li>
                </ul>
                <details v-if="current.node.threats.length" open>
                    <summary>Why Blue must play there</summary>
                    <p class="small">Red threatens to play + and connect by the shaded templates. Blue has to play in the
                        shaded cells of every threat at once.</p>
                    <ul class="threats">
                        <li v-for="(threat, k) in current.node.threats" :key="k">
                            <HexBoard :hexes="setup.region.hexes" :look="lookThreat(current.node, k, current.key)" :edge="edge" @tap="() => {}" />
                            <span>{{ threat.patterns.map(nameOf).join(', ') || 'connected at once' }}</span>
                        </li>
                    </ul>
                </details>
            </template>
        </template>
        <p v-else>Loading…</p>
    </main>
</template>

<style>
.proof .crumbs button.link:disabled { color: #222; opacity: 1; }
.proof .groups li { border: none; }
.proof .threats { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.proof .threats li { flex-direction: column; align-items: center; width: 15rem; border: none; font-size: 0.85rem; }
</style>
