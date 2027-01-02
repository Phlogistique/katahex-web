<script setup lang="ts">
/*
 * The template trainer: a list of cards, and sessions that drill them. A template card has
 * several items, each scheduled on its own: drawing it, and defending it against each first
 * intrusion. Grades come from mistakes and from how long each answer took.
 */
import { useEventListener, useLocalStorage, useTimestamp } from '@vueuse/core';
import { computed, ref, shallowRef } from 'vue';
import Exercise, { type Task } from './Exercise.vue';
import { type Card, CARDS, cardById, CATEGORY_ORDER } from './cards.js';
import { call, endSession, solverWork } from './client.js';
import kills from './data/kills.json';
import { defenceSetupOf, setupOf } from './engine.js';
import { randomRun, withRun } from './flanks.js';
import { type Fluency, fluentNow } from './fluency.js';
import { type Hex, hexKey } from './geometry.js';
import { cellsOf } from './kill.js';
import { escapeOf, switchbackRuns } from './ladders.js';
import { STORED } from './progress.js';
import { useQueryParam } from './queryParam.js';
import SavedProgress from './SavedProgress.vue';
import { EMPTY } from './solver.js';
import { afterLearning, type Grade, type ItemState, newItem, review } from './srs.js';
import StatsView from './StatsView.vue';

/** Templates whose name says their shape: the player draws them whole. Others are drawn half given: the stones, or the carrier. */
const DRAWN_WHOLE = new Set(['bridge', 'edge-ii', 'ziggurat', 'wheel', 'crescent', 'trapezoid']);
const items = useLocalStorage<Record<string, ItemState>>(STORED.items, {});
/** A template's carrier and stones items, which older versions saved, become its draw item: the one due first. */
for (const [id, item] of Object.entries(items.value)) {
    const [card, kind, ...rest] = id.split('/');
    if (cardById.get(card)?.kind !== 'template' || !['carrier', 'stones'].includes(kind) || rest.length) continue;
    delete items.value[id];
    if (!items.value[`${card}/draw`] || item.due < items.value[`${card}/draw`].due) items.value[`${card}/draw`] = item;
}
const fluency = useLocalStorage<Record<string, Fluency>>(STORED.fluency, {});
const introduced = useLocalStorage(STORED.introduced, new Set<string>());

const now = useTimestamp({ interval: 10_000 });
const missingFor = (card: Card) => card.prerequisites.filter(id => !introduced.value.has(id)).map(id => cardById.get(id)!);
const isUnlocked = (card: Card) => introduced.value.has(card.id) || !missingFor(card).length;
const itemsOf = (card: Card) => Object.keys(items.value).filter(id => id.startsWith(`${card.id}/`));
/** None for a card still to learn, even if the player has drawn it. */
const dueOf = (card: Card) => introduced.value.has(card.id) ? itemsOf(card).filter(id => items.value[id].due <= now.value) : [];
const dueCount = computed(() => CARDS.flatMap(dueOf).length);
const nextNew = computed(() => CARDS.find(card => !introduced.value.has(card.id) && isUnlocked(card)));

/** The card list: by category, or all in the order they are taught, each after its prerequisites. */
const order = useQueryParam<'category' | 'taught'>('order', 'category');
const inOrder = computed({ get: () => order.value === 'taught', set: taught => order.value = taught ? 'taught' : 'category' });
const sections = computed(() => inOrder.value
    ? new Map([['In the order they are taught', CARDS]])
    : new Map(CATEGORY_ORDER.map(category => [category, CARDS.filter(card => card.category === category)] as const).filter(([, cards]) => cards.length)));
/** The sections the player opened or closed. */
const opened = useLocalStorage<Record<string, boolean>>('hex-templates-opened', {});
const keepOpened = (section: string, event: Event) => opened.value[section] = (event.target as HTMLDetailsElement).open;

const describe = (card: Card) => {
    const missing = missingFor(card).map(({ name }) => name);
    if (!introduced.value.has(card.id)) return missing.length ? `after ${missing.join(', ')}` : 'new';
    const due = dueOf(card).length;
    if (due) return `${due} due`;
    const states = itemsOf(card).map(id => items.value[id]);
    if (!states.length) return 'no exercise done';
    const next = Math.min(...states.map(s => s.due));
    const days = Math.max(1, Math.round((next - now.value) / 86400000));
    return `in ${days} day${days > 1 ? 's' : ''}`;
};

/* ---- Sessions ---- */

const queue = ref<Task[]>([]);
const task = shallowRef<Task>();
/** Makes each exercise a component of its own, even if two in a row are of the same item. */
const taskNumber = ref(0);

/** A ladder to run until it connects. Blue first blocks it: it plays between the ladder stone and the floor. */
const runTask = (card: Card, run: string): Task => {
    const { region: { hexes, nbrs }, goal: [[ladder, floor]] } = setupOf(withRun(card, run));
    const intrusion = card.kind === 'escape'
        ? nbrs[ladder].find(i => hexes[i].r < hexes[ladder].r && hexes[i].c > hexes[ladder].c)
        : nbrs[ladder].find(i => nbrs[floor].includes(i));
    return { card, kind: 'defend', intrusion, run, item: `${card.id}/defend/run` };
};

/** A card's exercises. The solver lists the defences, in up to a second or more: only with `defences`. */
const tasksOf = async (card: Card, defences = true): Promise<Task[]> => {
    // A ladder escape is drawn half given, like a template: the stones, or the carrier.
    const spaceKind: Task['kind'] = card.kind === 'escape' && Math.random() < 0.5 ? 'stones' : 'carrier';
    const space = card.space ? [{ card, kind: spaceKind, item: `${card.id}/carrier` }] : [];
    if (card.kind === 'template' || card.kind === 'pivot' || card.kind === 'escape') {
        const escape = card.kind === 'escape';
        const defend: Task[][] = [];
        // A switchback's ladder arrives from a new distance each time.
        const ladder = escapeOf(card), distances = ladder?.distances;
        for (const arrival of !defences ? [] : distances ? [Math.floor(Math.random() * distances.length)] : escape ? escapeOf(card)!.drills : card.claims.keys()) {
            const subject = { cardId: card.id, known: [...introduced.value], arrival, fluent: fluentNow(fluency.value, introduced.value) };
            const s = defenceSetupOf(card, arrival);
            const side = !distances && (escape || arrival) ? `${arrival}/` : '';
            // Named by its place from the ladder stone, so that the distance does not change the item.
            const shift = distances ? arrival : 0;
            const nameOf = ({ c, r }: Hex) => hexKey({ c: c + shift, r });
            defend.push((await call('intrusions', subject)).map(i => ({ card, kind: 'defend' as const, intrusion: i, arrival, item: `${card.id}/defend/${side}${nameOf(s.region.hexes[i])}` })));
        }
        if (defences && distances) defend.push([runTask(card, randomRun(switchbackRuns(ladder!)))]);
        // A ladder escape's shortest ladder first: the lemmas its lines prove settle the longer ladder's lines that reach it.
        if (escape) return [...space, ...defend.flatMap(shuffle)];
        const kind = DRAWN_WHOLE.has(card.id) ? 'draw' : Math.random() < 0.5 ? 'carrier' : 'stones';
        const draw = card.kind === 'template' ? [{ card, kind: kind as Task['kind'], item: `${card.id}/draw` }] : [];
        return [...draw, ...space, ...shuffle(defend.flat())];
    }
    if (card.kind === 'run') return [runTask(card, randomRun())];
    const kind = card.kind === 'puzzle' ? 'solve' : card.kind;
    const kill = card.id in kills ? [{ card, kind: 'kill' as const, item: `${card.id}/kill` }] : [];
    // Finding the cells is no exercise when they are all the empty cells: the kill exercise drills those.
    const s = setupOf(card);
    const all = kind === 'cells' && kill.length && cellsOf(card, s).length === s.start.filter(c => c === EMPTY).length;
    const own: Task = { card, kind, item: `${card.id}/${kind}` };
    return [...all ? [] : [own], ...space, ...kill];
};

const shuffle = <T,>(list: T[]) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};

/** The card a session introduces for the first time: failing one of its exercises sends it back. */
let learning: Card | null = null;

/** The cards still to come in the session. */
interface Part { count: number; tasks: () => Promise<Task[]> }
const parts = ref<Part[]>([]);
/** The next card's exercises, asked for once the last exercise before them is graded. */
let nextTasks: Promise<Task[]> | undefined;
/** While the player waits for a card's exercises. */
const preparing = ref(false);
/** The exercises graded in the last session, and those passed. */
const graded = ref({ done: 0, passed: 0 });
const learnedCount = computed(() => CARDS.filter(card => introduced.value.has(card.id)).length);

/** The card being learned failed: it goes back among the cards to learn. */
const sentBack = ref(false);

/** The session's exercises, for "exercise N of M": for a card still to come, its due items. */
const sessionSize = ref(0);
const left = computed(() => parts.value.reduce((sum, part) => sum + part.count, queue.value.length));
/** By card: its defences in the session, one for each of Blue's first moves. */
let firstMoves = new Map<string, number>();

/** A session is a history entry, #card/<id> or #session for a review: the browser's back button leaves it. */
const start = async (hash: string, card: Card | null, cards: Part[]) => {
    if (preparing.value) return;
    // A link may have opened the entry already.
    if (location.hash !== hash) history.pushState({ fromList: true }, '', hash);
    refused.value = undefined;
    learning = card;
    graded.value = { done: 0, passed: 0 };
    sentBack.value = false;
    solverWork.value.failure = null;
    parts.value = cards;
    sessionSize.value = left.value;
    firstMoves = new Map();
    ungraded = [];
    await advance();
};

const learn = (card: Card) => start(`#card/${card.id}`, card, [{ count: 0, tasks: async () => [{ card, kind: 'intro' }, ...await tasksOf(card)] }]);

const practise = (card: Card) => start(`#card/${card.id}`, null, [{ count: 0, tasks: () => learnedTasks(card) }]);

const open = (card: Card) => introduced.value.has(card.id) ? practise(card) : learn(card);

const reviewDue = () => start('#session', null, CARDS.map(card => ({ card, due: dueOf(card) })).filter(({ due }) => due.length)
    .map(({ card, due }) => ({ count: due.length, tasks: () => dueTasks(card, due) })));

const isDefence = (item: string) => item.split('/')[1] === 'defend';

/** A learned card's exercises. An older version let the player leave before the defences and saved none of them: they are due now. */
const learnedTasks = async (card: Card, defences = true) => {
    const undefended = !itemsOf(card).some(isDefence);
    const tasks = await tasksOf(card, defences || undefended);
    if (undefended) saveUndone(tasks.map(t => t.item!));
    return tasks;
};

const dueTasks = async (card: Card, due: string[]) => {
    const tasks = (await learnedTasks(card, due.some(isDefence))).filter(({ item }) => {
        const saved = items.value[item!];
        return saved && (saved.lastGrade === undefined || due.includes(item!));
    });
    // A due item that no exercise reviews, such as an intrusion the solver no longer lists, would stay due forever.
    const reviewed = new Set(tasks.map(t => t.item));
    items.value = Object.fromEntries(Object.entries(items.value).filter(([id]) => !due.includes(id) || reviewed.has(id)));
    return tasks;
};

const prepareNext = () => {
    nextTasks ??= parts.value[0]?.tasks();
    // A failure is for `advance`, when the player gets there.
    nextTasks?.catch(() => {});
    return nextTasks;
};

const advance = async () => {
    if (preparing.value) return;
    preparing.value = true;
    try {
        while (!queue.value.length && parts.value.length) {
            const tasks = (await prepareNext())!;
            nextTasks = undefined;
            sessionSize.value += tasks.length - parts.value.shift()!.count;
            queue.value = tasks;
            for (const t of tasks) if (t.kind === 'defend') firstMoves.set(t.card.id, (firstMoves.get(t.card.id) ?? 0) + 1);
        }
    } catch (error) {
        leave();
        throw error;
    }
    preparing.value = false;
    if (task.value?.item && !items.value[task.value.item]) ungraded.push(task.value.item, ...settled);
    settled = [];
    task.value = queue.value.shift();
    taskNumber.value++;
    if (!task.value) leave();
};

const toList = () => history.replaceState(null, '', location.pathname + location.search);

const leave = () => {
    if (history.state?.fromList) return history.back();
    toList();
    quit();
};

const quit = () => {
    endSession();
    preparing.value = false;
    queue.value = [];
    parts.value = [];
    nextTasks = undefined;
    task.value = undefined;
    now.value = Date.now();
};

/** Exercises of a learned card that the player has not done yet are due at once, even if the session stops here. */
const saveUndone = (listed: string[]) => {
    const undone = listed.filter(id => !items.value[id]);
    items.value = { ...items.value, ...Object.fromEntries(undone.map(id => [id, newItem()])) };
};

/** The items of the defences settled by the exercise on screen. */
let settled: string[] = [];
/** The items of the session's defences that the solver could not judge in time. */
let ungraded: string[] = [];
const settle = (tasks: Task[]) => {
    queue.value = queue.value.filter(q => !tasks.includes(q));
    settled.push(...tasks.map(t => t.item!));
};

const recordGrade = (grade: Grade, reviewed: string[]) => {
    if (!queue.value.length) void prepareNext();
    graded.value = { done: graded.value.done + 1, passed: graded.value.passed + (grade >= 3 ? 1 : 0) };
    const { card, kind } = task.value!;
    const next = { ...items.value };
    for (const item of reviewed) next[item] = review(next[item], grade);
    // Never done and not graded with this exercise: Blue does not play them any more.
    for (const item of settled) if (next[item]?.lastGrade === undefined) delete next[item];
    items.value = next;
    if (learning?.id !== card.id) return;
    const after = afterLearning(introduced.value, items.value, card.id, grade, kind === 'defend', firstMoves.has(card.id));
    introduced.value = after.introduced;
    if (after.introduced.has(card.id)) saveUndone([...ungraded, ...queue.value.map(t => t.item!)]);
    if (!after.sentBack) return;
    learning = null;
    items.value = after.items;
    queue.value = [];
    sentBack.value = true;
};

/** What a link asked for that has no card, or a card still locked. */
const refused = ref<{ id: string; card?: Card }>();
/** The cards to learn now on the way to a locked one. */
const learnFirst = (card: Card): Card[] => isUnlocked(card) ? [card] : [...new Set(missingFor(card).flatMap(learnFirst))];

/** Follows the address: #card/<id>, which the list of templates links to, opens that card. */
const route = () => {
    const id = location.hash.match(/^#card\/(.+)/)?.[1];
    const card = cardById.get(id ?? '');
    if (card && isUnlocked(card)) return void open(card);
    refused.value = id ? { id, card } : undefined;
    if (location.hash) toList();
};
route();
useEventListener('popstate', () => {
    quit();
    route();
});
</script>

<template>
    <main class="trainer">
        <template v-if="!task">
            <h1>Hex templates</h1>
            <p class="intro">
                Learn Hex's templates by drawing and defending them. Each card has its items scheduled by
                spaced repetition, from your mistakes and how fast you answer. Diagrams come from
                <a href="https://www.hexwiki.net">HexWiki</a>, <a href="https://www.drking.org.uk/hexagons/hex/templates.html">David King</a>
                and <a href="https://www.mseymour.ca">Matthew Seymour</a>.
                <a href="catalogue.html">The list of templates</a> shows how often each occurs in real games, and its proof.
            </p>
            <p v-if="refused" class="refused">
                <template v-if="refused.card">
                    {{ refused.card.name }} is still locked. Learn first:
                    <template v-for="(card, k) in learnFirst(refused.card)" :key="card.id">{{ k ? ', ' : '' }}<a :href="`#card/${card.id}`">{{ card.name }}</a></template>.
                </template>
                <template v-else>The trainer has no card "{{ refused.id }}".</template>
            </p>
            <p class="small">
                <template v-if="graded.done">Last session: {{ graded.passed }} of {{ graded.done }} exercises passed.</template>
                {{ learnedCount }} of {{ CARDS.length }} cards learned.
            </p>
            <p class="actions">
                <button :disabled="!dueCount" @click="reviewDue">Review ({{ dueCount }} due)</button>
                <button v-if="nextNew" @click="learn(nextNew)">Learn: {{ nextNew.name }}</button>
                <button class="link" @click="inOrder = !inOrder">{{ inOrder ? 'Show by category' : 'Show in the order they are taught' }}</button>
            </p>
            <details v-for="[category, cards] in sections" :key="category"
                :open="opened[category] ?? sections.size === 1" @toggle="keepOpened(category, $event)">
                <summary><h2>{{ category }}</h2> <span class="status">{{ cards.filter(card => introduced.has(card.id)).length }} of {{ cards.length }} learned</span></summary>
                <ul>
                    <li v-for="card in cards" :key="card.id" :class="{ locked: !isUnlocked(card) }">
                        <button class="link" :disabled="!isUnlocked(card)"
                            @click="open(card)">{{ card.name }}</button>
                        <span v-if="inOrder" class="status category">{{ card.category }}</span>
                        <span class="status">{{ describe(card) }}</span>
                    </li>
                </ul>
            </details>
            <details :open="opened.Statistics" @toggle="keepOpened('Statistics', $event)">
                <summary><h2>Statistics</h2></summary>
                <StatsView :items="items" :introduced="introduced" :fluency="fluency" :now="now" />
            </details>
            <details :open="opened['Saved progress']" @toggle="keepOpened('Saved progress', $event)">
                <summary><h2>Saved progress</h2></summary>
                <SavedProgress :learned="learnedCount" />
            </details>
        </template>

        <template v-else>
            <header class="task-head">
                <button class="link" @click="leave">← cards</button>
                <span>{{ task.card.name }}</span>
                <span class="left">exercise {{ sessionSize - left }} of {{ sessionSize }}</span>
            </header>

            <Exercise :key="taskNumber" v-model:fluency="fluency" :task :introduced :sent-back="sentBack"
                :waiting="queue.filter(q => q.card.id === task!.card.id && q.kind === 'defend')" :first-moves="firstMoves.get(task.card.id) ?? 0"
                @graded="recordGrade" @settled="settle" @next="advance" />
        </template>
        <p v-if="preparing" class="preparing">Preparing the exercises...</p>
        <p v-if="solverWork.failure" class="solver-failure">The solver failed: {{ solverWork.failure }}. Start again from the cards.</p>
        <div v-if="solverWork.calls || solverWork.answers" class="solver-bar"
            :class="{ unknown: !solverWork.answers }"
            :style="solverWork.answers ? { width: `${100 * solverWork.answers.done / solverWork.answers.total}%` } : {}" />
    </main>
</template>

<style>
/* While the solver works. Hidden for the first 0.3 s, so that quick calls do not flash it. */
.preparing { position: fixed; top: 0.5rem; left: 50%; transform: translateX(-50%); margin: 0; padding: 0.4rem 0.9rem; border-radius: 6px; background: #333; color: white; white-space: nowrap; }
.refused { padding: 0.4rem 0.9rem; border-radius: 6px; background: #f1eee4; }
.solver-failure { padding: 0.4rem 0.9rem; border-radius: 6px; background: #fbe3e1; }
.solver-bar { position: fixed; left: 0; bottom: 0; height: 3px; background: #d0312d; opacity: 0; animation: solver-show 0s 0.3s forwards; }
.solver-bar.unknown { width: 30%; animation: solver-show 0s 0.3s forwards, solver-slide 1.2s linear infinite; }
@keyframes solver-show { to { opacity: 0.6; } }
@keyframes solver-slide { from { left: -30%; } to { left: 100%; } }
</style>
