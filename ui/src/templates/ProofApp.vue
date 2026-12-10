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
import { computed, ref, shallowRef, watch } from 'vue';
import HexBoard, { type CellLook } from './HexBoard.vue';
import { cardById, goalText, problemById } from './cards.js';
import { proofSetupOf } from './engine.js';
import { EXPLAINED, type Explained, type ExplainedNode } from './explained.js';
import { type Hex, hexKey } from './geometry.js';
import { BLUE, EMPTY, RED } from './solver.js';
import { positionFromHexboard } from './template.js';

const props = defineProps<{ id: string }>();

const COLOURS = ['#7fc97f', '#beaed4', '#fdc086', '#80b1d3', '#f0a3c8', '#bfe0a0'];
/** In a path, the step from a position to the one whose fight it shares. */
const AS = -1;
/** In a path, the step from a split to its link j. */
const LINK = (j: number) => -2 - j;
const letter = (k: number) => k === AS ? '≈' : k < AS ? `link ${-1 - k}` : String.fromCharCode(97 + k);
const nameOf = (pattern: string) => pattern === 'double' ? 'two common empty neighbours'
    : pattern === 'or' ? 'two Red moves that each connect, through cells that do not overlap'
    : pattern === 'ladder' ? 'a ladder' : problemById.get(pattern)?.name ?? pattern;

const card = problemById.get(props.id);
const setup = card && proofSetupOf(card);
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
// Another template's hash reloads the page (catalogue.ts).
addEventListener('popstate', () => graph.value && location.hash.split('/')[1] === props.id && readHash());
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

/** The labels the current position shows: the moves that led here, numbered, and Blue's moves, lettered. */
const look = (h: Hex): CellLook => {
    const c = current.value!;
    const i = setup!.region.at(h)!;
    const state = cells(c.key);
    if (c.node.off?.includes(i)) return { fill: 'off' };
    const fill = state[i] === RED ? 'red' : state[i] === BLUE ? 'blue' : 'carrier';
    const end = ends.value.has(i) ? { ring: '#222' } : {};
    const label = moved.value.get(i);
    if (c.node.split) return { fill, ...end, label, tint: c.node.split.area.includes(i) ? COLOURS[0] : undefined };
    if (label) return { fill, label };
    const chain = c.node.chain?.findIndex(link => link.cells.includes(i)) ?? -1;
    if (chain >= 0) return { fill, ...end, tint: COLOURS[chain % COLOURS.length] };
    const k = c.node.groups.findIndex(g => g.blue.includes(i));
    return k >= 0 ? { fill, label: letter(k), ring: '#2259a8' } : { fill, ...end, label: markOf(h) };
};

const toEdge = computed(() => {
    const part = current.value?.node.part;
    return !!part && graph.value!.goals![part].every(alternative => alternative.includes(-1));
});

/** The red stones the current position's goal joins, when it is a link of a split, or a ladder escape's ladder stone. */
const ends = computed(() => {
    const part = current.value?.node.part ?? (card?.kind === 'escape' ? 0 : undefined);
    return new Set(part === undefined ? [] : graph.value!.goals![part].flat().filter(t => t >= 0));
});

/** The diagram's arrows and capital letters, which name the stones and cells the goal is about. */
const marks = card ? positionFromHexboard(card.hexboard).labels : new Map<string, string>();
const markOf = (h: Hex) => /^[A-Z↑↓↗↘↖↙→←]$/.test(marks.get(hexKey(h)) ?? '') ? marks.get(hexKey(h)) : undefined;
const goal = card?.kind === 'template' ? goalText(card.hexboard)
    : card?.kind === 'pivot' ? 'Red connects A to the edge, or plays B and connects B.'
    : 'A ladder arrives: Red connects the ringed ladder stone to the edge.';

const lookThreat = (node: ExplainedNode, k: number, key: string) => (h: Hex): CellLook => {
    const i = setup!.region.at(h)!;
    const state = cells(key);
    const threat = node.threats[k];
    if (node.off?.includes(i)) return { fill: 'off' };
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
            <a class="small" href="catalogue.html">← templates</a>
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
            <p v-if="current.steps.length === 1">{{ goal }}</p>
            <HexBoard :hexes="setup.region.hexes" :look="look" :edge="edge" @tap="tap" />
            <p v-if="current.node.part" class="small">
                This position proves one link only: Red connects the ringed stones{{ toEdge ? ' to the edge' : '' }}.
                Grey cells belong to the other link.
            </p>
            <p v-if="moved.size" class="small">
                Numbers: the moves since n°{{ numberOf(current.before!) }}, Blue first.
                <template v-if="markShown('=')">= : Blue's other moves that Red answers the same way.</template>
                <template v-if="markShown('×')">× : cells no one needs, filled for Blue.</template>
            </p>
            <template v-if="current.node.chain">
                <p>Red is connected{{ current.node.chain.length ? ' by:' : '.' }}</p>
                <ul class="legend">
                    <li v-for="(link, k) in current.node.chain" :key="k">
                        <span class="swatch" :style="{ background: COLOURS[k % COLOURS.length] }" />
                        <a v-if="EXPLAINED[link.pattern]" :href="`#proof/${link.pattern}`">{{ nameOf(link.pattern) }}</a><template v-else>{{ nameOf(link.pattern) }}</template>
                    </li>
                </ul>
            </template>
            <p v-else-if="current.node.as">
                Blue to move. Red answers as in <button class="link" @click="open(AS)">n°{{ numberOf(current.node.as) }}</button>:
                the stones that differ from there change none of Red's answers.
            </p>
            <template v-else-if="current.node.split">
                <p>
                    Blue to move. Red's connection goes through a red group, in two links: one in the shaded cells,
                    the other in the rest. Blue's move breaks at most one of them, and Red answers in that one.
                </p>
                <ul class="groups">
                    <li v-for="(part, j) in current.node.split.parts" :key="j">
                        <button class="link" @click="open(LINK(j))">link {{ j + 1 }}{{ j ? ', in the other cells' : ', in the shaded cells' }} → n°{{ numberOf(part) }}</button>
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
                            → n°{{ numberOf(group.next) }}</button>
                    </li>
                </ul>
                <details v-if="current.node.threats.length" open>
                    <summary>{{ current.node.groups.length ? 'Why Blue must play there' : 'Red\'s threats' }}</summary>
                    <p class="small">Red threatens to play + and connect by the shaded templates. Blue has to play in the
                        shaded cells of every threat at once.</p>
                    <ul class="threats">
                        <li v-for="(threat, k) in current.node.threats" :key="k">
                            <HexBoard :hexes="setup.region.hexes" :look="lookThreat(current.node, k, current.key)" :edge="edge" @tap="() => {}" />
                            <span>
                                <template v-for="(pattern, j) in threat.patterns" :key="j">{{ j ? ', ' : '' }}<a v-if="EXPLAINED[pattern]" :href="`#proof/${pattern}`">{{ nameOf(pattern) }}</a><template v-else>{{ nameOf(pattern) }}</template></template>
                                <template v-if="!threat.patterns.length">connected at once</template>
                            </span>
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
