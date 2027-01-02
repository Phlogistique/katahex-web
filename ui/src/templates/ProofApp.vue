<script setup lang="ts">
/*
 * A template's validity proof, from data/explained/<id>.json (scripts/explain-proofs.ts): one
 * position at a time, with Blue to move. The page shows Red's threats that leave Blue only some
 * cells, and Blue's moves there, lettered by Red's answer. Choosing a letter shows the next
 * position, its moves numbered; the breadcrumb goes back. A position reached by several lines is
 * numbered once, in the order a breadth-first walk from the start finds it. A position whose fight
 * another one shows points there. A position where Red's connection goes through a red group in two
 * links whose cells do not overlap is split: each link has its own positions.
 */
import { useEventListener } from '@vueuse/core';
import { computed, ref, shallowRef, watch } from 'vue';
import HexBoard, { type CellLook, fillOf, shownLabel } from './HexBoard.vue';
import { cardById, goalText, ladderGoal, problemById } from './cards.js';
import { defenceSetupOf, isRoomIn, proofSetupOf } from './engine.js';
import { EXPLAINED, type Explained, type ExplainedNode } from './explained.js';
import { type Hex, hexKey } from './geometry.js';
import { BLUE, EDGE, EMPTY, RED } from './solver.js';
import ProofLinks from './ProofLinks.vue';
import { COLOURS } from './proofLegend.js';

const props = defineProps<{ id: string }>();

/** In a path, the step from a position to the one whose fight it shares. */
const AS = -1;
/** In a path, the step from a split to its link j. */
const LINK = (j: number) => -2 - j;
const letter = (k: number) => k === AS ? '≈' : k < AS ? `link ${-1 - k}` : String.fromCharCode(97 + k);

const card = problemById.get(props.id);
const setup = card && proofSetupOf(card);
/** The board to draw: for a ladder escape, as in its defence, without the cells that only the proof gives to Blue. */
const drawn = card && defenceSetupOf(card);
const hexes = card?.kind === 'escape' ? drawn!.position.hexes : setup?.region.hexes ?? [];
const graph = shallowRef<Explained | null>(null);
const missing = ref(!card || !EXPLAINED[props.id]);
if (!missing.value) EXPLAINED[props.id]().then(g => {
    graph.value = g;
    readHash();
});

/** How each position was first reached, walking breadth first from the start, and its number. */
const first = computed(() => {
    const g = graph.value;
    const found = new Map<string, { number: number; from?: { key: string; group: number } }>();
    if (!g) return found;
    found.set(g.root, { number: 1 });
    for (const key of found.keys()) {
        const node = g.nodes[key];
        const nexts = node.as ? [node.as] : node.split ? node.split.parts : node.groups.map(group => group.next);
        nexts.forEach((next, k) => {
            if (!found.has(next)) found.set(next, { number: found.size + 1, from: { key, group: node.as ? AS : node.split ? LINK(k) : k } });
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

const nextOf = (node: ExplainedNode, group: number) =>
    group === AS ? node.as : group < AS ? node.split?.parts[-2 - group] : node.groups[group]?.next;
const open = (group: number) => {
    const c = current.value!;
    path.value = [...c.steps, { key: nextOf(c.node, group)!, group }];
};
// The URL's hash holds the groups chosen from the start, after the id (#proof/<id>/1.0), so that
// the browser's back button and links reach a position.
const readHash = () => {
    const g = graph.value!;
    const steps: { key: string; group?: number }[] = [{ key: g.root }];
    for (const group of (location.hash.split('/')[2] ?? '').split('.').filter(Boolean).map(Number)) {
        const key = nextOf(g.nodes[steps.at(-1)!.key], group);
        if (!key) break;
        steps.push({ key, group });
    }
    path.value = steps;
};
useEventListener('popstate', () => graph.value && location.hash.split('/')[1] === props.id && readHash());
watch(path, steps => {
    const groups = steps.slice(1).map(s => s.group).join('.');
    const hash = `#proof/${props.id}${groups ? `/${groups}` : ''}`;
    if (hash !== location.hash) history.pushState(null, '', hash);
});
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

const cells = (key: string) => [...key.slice(key.indexOf(':') + 1)].map(Number);

/** The moves that led to the current position, by cell: numbered, = for Blue's other moves, × for cells filled for Blue. */
const moved = computed(() => {
    const c = current.value;
    const marks = new Map<number, string>();
    if (!c || c.before === null || c.group === undefined || c.group < 0) return marks;
    const group = graph.value!.nodes[c.before].groups[c.group];
    const state = cells(c.key), before = cells(c.before);
    state.forEach((s, i) => s === BLUE && before[i] === EMPTY && marks.set(i, '×'));
    group.blue.forEach(i => marks.set(i, '='));
    [group.blue[0], ...group.line].forEach((i, k) => marks.set(i, `${k + 1}`));
    return marks;
});
const markShown = (mark: string) => [...moved.value.values()].includes(mark);

/** How a cell looks in a position, before any other label or tint: a ladder's empty cells keep their arrows. */
const plain = (h: Hex, state: number[]): CellLook => {
    const { region, start, position: { red, blue, gates } } = drawn!;
    const i = region.at(h), k = hexKey(h);
    if (isRoomIn(drawn!, h)) return { fill: 'gate' };
    if (i === undefined) return { fill: red.some(r => hexKey(r) === k) ? 'red' : blue.some(b => hexKey(b) === k) ? 'blue' : 'off' };
    if (state[i] === EMPTY && gates.has(k)) return { fill: 'gate', label: markOf(h) };
    return { fill: start[i] === RED ? 'red' : fillOf(state[i]) };
};

/** The labels the current position shows: the moves that led here, numbered, and Blue's moves, lettered. */
const look = (h: Hex): CellLook => {
    const c = current.value!;
    const i = setup!.region.at(h);
    const look = plain(h, cells(c.key));
    if (i === undefined) return look;
    if (c.node.off?.includes(i)) return { fill: 'off' };
    const end = ends.value.has(i) ? { ring: '#222' } : {};
    const label = moved.value.get(i);
    if (c.node.split) return { ...look, ...end, label: label ?? look.label, tint: c.node.split.area.includes(i) ? COLOURS[0] : undefined };
    if (label) return { ...look, label };
    const chain = c.node.chain?.findIndex(link => link.cells.includes(i)) ?? -1;
    if (chain >= 0) return { ...look, ...end, tint: COLOURS[chain % COLOURS.length] };
    const k = c.node.groups.findIndex(g => g.blue.includes(i));
    if (k >= 0) return { ...look, label: letter(k), ring: '#2259a8' };
    return { ...look, ...end, label: drawn!.position.gates.has(hexKey(h)) ? look.label : markOf(h) };
};

const toEdge = computed(() => {
    const part = current.value?.node.part;
    return !!part && graph.value!.goals![part].every(alternative => alternative.includes(-1));
});

/** Whether a ladder would do for the current position's link: its goal then also names cells to keep empty. */
const orLadder = computed(() => {
    const part = current.value?.node.part;
    return !!part && graph.value!.goals![part].flat().some(t => t < EDGE);
});

/** The red stones the current position's goal joins, when it is a link of a split, or a ladder escape's ladder stone. */
const ends = computed(() => {
    const part = current.value?.node.part;
    const state = cells(current.value?.key ?? '');
    if (part === undefined) return new Set(card?.kind === 'escape' ? [graph.value!.goals![0][0][0]] : []);
    return new Set(graph.value!.goals![part].flat().filter(t => state[t] === RED));
});

/** The diagram's arrows and capital letters, which name the stones and cells the goal is about: not an escape's →, where the ladder stands. */
const markOf = (h: Hex) => shownLabel(drawn!.position.labels.get(hexKey(h)));
const goal = card?.kind === 'template' || card?.kind === 'pivot' ? goalText(card)
    : card && `A ladder arrives, its stone ringed. ${ladderGoal(card)}`;

const lookThreat = (node: ExplainedNode, k: number, key: string) => (h: Hex): CellLook => {
    const i = setup!.region.at(h);
    const look = plain(h, cells(key));
    const threat = node.threats[k];
    if (i === undefined) return look;
    if (node.off?.includes(i)) return { fill: 'off' };
    return {
        ...look,
        label: i === threat.move ? '+' : look.label,
        tint: threat.area.includes(i) ? COLOURS[k % COLOURS.length] : undefined,
    };
};

const threatBoard = computed(() => ({ hexes, edge, look: (k: number) => lookThreat(current.value!.node, k, current.value!.key) }));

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
            <a class="small" href="#">← templates</a>
            <span>Proof: {{ card ? (cardById.get(id) ?? card).name : id }}</span>
        </header>
        <p v-if="missing">No proof is shown for this template.</p>
        <template v-else-if="current && setup">
            <p class="small crumbs">
                <template v-for="(step, k) in current.steps" :key="k">
                    <span v-if="k"> › {{ letter(step.group!) }} › </span>
                    <button class="link" :disabled="k === current.steps.length - 1" @click="back(k)">#{{ numberOf(step.key) }}</button>
                </template>
            </p>
            <p v-if="reachedOtherwise" class="small">
                Position #{{ numberOf(current.key) }} is also reached by another line:
                <button class="link" @click="firstLine(current.key)">see the line that first reaches it</button>.
            </p>
            <p v-if="current.steps.length === 1">{{ goal }}</p>
            <HexBoard :hexes="hexes" :look="look" :edge="edge" @tap="tap" />
            <p v-if="current.node.part" class="small">
                This position proves one link only: Red connects the ringed stones{{ toEdge ? ' to the edge' : '' }}{{ orLadder ? ', or gets a ladder' : '' }}.
                Dark grey cells belong to the other link.
            </p>
            <p v-if="current.steps.length === 1 && drawn?.room" class="small">Light grey: room for the ladder back, where the proof needs no move.</p>
            <p v-if="moved.size" class="small">
                Numbers: the moves since #{{ numberOf(current.before!) }}, Blue first.
                <template v-if="markShown('=')">= : Blue's other moves that Red answers the same way.</template>
                <template v-if="markShown('×')">× : cells no one needs, filled for Blue.</template>
            </p>
            <ProofLinks v-if="current.node.chain" player="Red" :chain="current.node.chain" :threats="[]" :board="threatBoard" />
            <p v-else-if="current.node.as">
                Blue to move. Red answers as in <button class="link" @click="open(AS)">#{{ numberOf(current.node.as) }}</button>:
                the stones that differ from there change none of Red's answers.
            </p>
            <template v-else-if="current.node.split">
                <p>
                    Blue to move. Red's connection goes through a red group, in two links: one in the shaded cells,
                    the other in the rest. Blue's move breaks at most one of them, and Red answers in that one.
                </p>
                <ul class="groups">
                    <li v-for="(part, j) in current.node.split.parts" :key="j">
                        <button class="link" @click="open(LINK(j))">link {{ j + 1 }}{{ j ? ', in the other cells' : ', in the shaded cells' }} → #{{ numberOf(part) }}</button>
                    </li>
                </ul>
            </template>
            <template v-else>
                <p v-if="current.node.groups.length">
                    Blue to move. Blue's moves that need an answer are lettered; choose one to see Red's answer.
                </p>
                <p v-else>Blue to move, but Red has threats whose cells do not all overlap: Blue cannot stop them all.</p>
                <ul class="groups">
                    <li v-for="(group, k) in current.node.groups" :key="k">
                        <button class="link" @click="open(k)">{{ letter(k) }}: {{ group.blue.length }} Blue move{{ group.blue.length > 1 ? 's' : '' }},
                            {{ Math.ceil(group.line.length / 2) }} Red move{{ group.line.length > 1 ? 's' : '' }}
                            → #{{ numberOf(group.next) }}</button>
                    </li>
                </ul>
                <ProofLinks player="Red" :threats="current.node.threats" :board="threatBoard"
                    :why="current.node.groups.length ? 'Why Blue must play there' : undefined">
                    Blue has to play in the shaded cells of every threat at once.</ProofLinks>
            </template>
        </template>
        <p v-else>Loading…</p>
    </main>
</template>

<style>
.proof .crumbs button.link:disabled { color: #222; opacity: 1; }
.proof .groups li { border: none; }
</style>
