<script setup lang="ts">
/*
 * The template trainer: a list of cards, and sessions that drill them. A template card has
 * several items, each scheduled on its own: drawing it, and defending it against each first
 * intrusion. Grades come from mistakes and from how long each answer took.
 */
import { computed, ref, shallowRef } from 'vue';
import HexBoard, { type CellLook } from './HexBoard.vue';
import { type Card, CARDS, cardById, CATEGORY_ORDER, goalText } from './cards.js';
import { call, solverWork } from './client.js';
import kills from './data/kills.json';
import seeAlso from './data/see-also.json';
import { defenceSetupOf, drawingMatches, type Known, type Lemma, markCount, marksOf, type Setup, setupOf, type Sides } from './engine.js';
import { type Hex, hexKey } from './geometry.js';
import { killerOf, type Proof, targetsOf } from './kill.js';
import { escapeOf } from './ladders.js';
import { BLUE, EDGE, EMPTY, type Goal, RED } from './solver.js';
import { type Fluency, fluentNow, loadFluency, miss, practise as practisePattern, saveFluency } from './fluency.js';
import { afterLearning, defenceGrade, gradeOf, type Grade, type ItemState, loadItems, review, saveItems } from './srs.js';
import StatsView from './StatsView.vue';
import { positionFromHexboard, positionOf } from './template.js';

type TaskKind = 'intro' | 'draw' | 'defend' | 'solve' | 'sequence' | 'carrier' | 'stones' | 'cells' | 'kill';
const KILLS: Record<string, Proof> = kills;
interface Task {
    card: Card;
    kind: TaskKind;
    /** The item this task reviews; none for an introduction. */
    item?: string;
    intrusion?: number;
    /** For a ladder escape's defence: which of its proof positions it starts from. */
    arrival?: number;
}

/** Templates whose name says their shape: the player draws them whole. Others are drawn half given: the stones, or the carrier. */
const DRAWN_WHOLE = new Set(['bridge', 'edge-ii', 'ziggurat', 'wheel', 'crescent', 'trapezoid']);
const INTRODUCED = 'hex-templates-introduced';
/** A template's carrier and stones items, which older versions saved, become its draw item: the one due first. */
const items = ref<Record<string, ItemState>>((() => {
    const saved = loadItems();
    for (const [id, item] of Object.entries(saved)) {
        const [card, kind, ...rest] = id.split('/');
        if (cardById.get(card)?.kind !== 'template' || !['carrier', 'stones'].includes(kind) || rest.length) continue;
        delete saved[id];
        if (!saved[`${card}/draw`] || item.due < saved[`${card}/draw`].due) saved[`${card}/draw`] = item;
    }
    return saved;
})());
const fluency = ref(loadFluency());
/** Also drops the card's waiting first intrusions that Blue no longer plays. */
const setFluency = async (next: Record<string, Fluency>) => {
    fluency.value = next;
    saveFluency(next);
    const t = task.value!;
    const asked: number[] = await call('setFluent', fluentNow(next));
    queue.value = queue.value.filter(q => q.card.id !== t.card.id || q.kind !== 'defend' || q.arrival !== t.arrival || asked.includes(q.intrusion!));
};
const introduced = ref<Set<string>>(new Set(JSON.parse(localStorage.getItem(INTRODUCED) ?? '[]')));

const now = ref(Date.now());
const isUnlocked = (card: Card) => card.prerequisites.every(id => introduced.value.has(id));
const itemsOf = (card: Card) => Object.keys(items.value).filter(id => id.startsWith(`${card.id}/`));
const dueItems = computed(() => Object.entries(items.value).filter(([, s]) => s.due <= now.value).map(([id]) => id));
const nextNew = computed(() => CARDS.find(card => !introduced.value.has(card.id) && isUnlocked(card)));

/** The card list: by category, or all in the order they are taught, each after its prerequisites. */
const ORDER = 'hex-templates-in-order';
const inOrder = ref(localStorage.getItem(ORDER) === 'yes');
const toggleOrder = () => {
    inOrder.value = !inOrder.value;
    localStorage.setItem(ORDER, inOrder.value ? 'yes' : 'no');
};
/**
 * Experimental: split a defence in two links whose areas do not overlap. Either the solver picks
 * the smallest area for the first link, and the links are played one after the other; or, once
 * the player's answers settle one link with known templates, Blue attacks only the other one.
 */
type SplitMode = 'off' | 'solver' | 'answers';
const SPLIT_LINKS = 'hex-templates-split-links';
const splitMode = ref((localStorage.getItem(SPLIT_LINKS) ?? 'off') as SplitMode);
const setSplitMode = (event: Event) => {
    splitMode.value = (event.target as HTMLSelectElement).value as SplitMode;
    localStorage.setItem(SPLIT_LINKS, splitMode.value);
};
const sections = computed(() => inOrder.value
    ? new Map([['In the order they are taught', CARDS]])
    : new Map(CATEGORY_ORDER.map(category => [category, CARDS.filter(card => card.category === category)] as const).filter(([, cards]) => cards.length)));

const siteOf = (url: string) => new URL(url).host.replace(/^www\./, '');

const describe = (card: Card) => {
    const missing = card.prerequisites.filter(id => !introduced.value.has(id)).map(id => cardById.get(id)!.name);
    if (!introduced.value.has(card.id)) return missing.length ? `after ${missing.join(', ')}` : 'new';
    const states = itemsOf(card).map(id => items.value[id]);
    const due = states.filter(s => s.due <= now.value).length;
    if (due) return `${due} due`;
    if (!states.length) return 'no exercise done';
    const next = Math.min(...states.map(s => s.due));
    const days = Math.max(1, Math.round((next - now.value) / 86400000));
    return `in ${days} day${days > 1 ? 's' : ''}`;
};

/* ---- Sessions ---- */

const queue = ref<Task[]>([]);
const task = shallowRef<Task>();
const setup = shallowRef<Setup>();

const knownIds = () => [...introduced.value];

/** The items of a card, the first intrusions coming from the solver. */
const tasksOf = async (card: Card): Promise<Task[]> => {
    // A ladder escape is drawn half given, like a template: the stones, or the carrier.
    const spaceKind: TaskKind = card.kind === 'escape' && Math.random() < 0.5 ? 'stones' : 'carrier';
    const space = card.space ? [{ card, kind: spaceKind, item: `${card.id}/carrier` }] : [];
    if (card.kind === 'template' || card.kind === 'pivot') {
        const defend: Task[] = [];
        for (let arrival = 0; arrival < card.claims.length; arrival++) {
            await call('open', card.id, knownIds(), arrival, fluentNow(fluency.value));
            const s = defenceSetupOf(card, arrival);
            const cells = await call('intrusions');
            const side = arrival ? `${arrival}/` : '';
            defend.push(...cells.map(i => ({ card, kind: 'defend' as const, intrusion: i, arrival, item: `${card.id}/defend/${side}${hexKey(s.region.hexes[i])}` })));
        }
        const kind = DRAWN_WHOLE.has(card.id) ? 'draw' : Math.random() < 0.5 ? 'carrier' : 'stones';
        const draw = card.kind === 'template' ? [{ card, kind: kind as TaskKind, item: `${card.id}/draw` }] : [];
        return [...draw, ...space, ...shuffle(defend)];
    }
    if (card.kind === 'escape') {
        const defend: Task[] = [];
        for (const arrival of escapeOf(card)!.drills) {
            await call('open', card.id, knownIds(), arrival, fluentNow(fluency.value));
            const s = defenceSetupOf(card, arrival);
            const cells = await call('intrusions');
            defend.push(...shuffle(cells.map(i => ({ card, kind: 'defend' as const, intrusion: i, arrival, item: `${card.id}/defend/${arrival}/${hexKey(s.region.hexes[i])}` }))));
        }
        // The shortest ladder first: the lemmas its lines prove settle the longer ladder's lines that reach it.
        return [...space, ...defend];
    }
    const kind = card.kind === 'puzzle' ? 'solve' : card.kind;
    const kill = card.id in KILLS ? [{ card, kind: 'kill' as const, item: `${card.id}/kill` }] : [];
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

/** While the solver lists a session's exercises: up to a few seconds. */
const preparing = ref(false);
/** The exercises graded in the last session, and those passed. */
const graded = ref({ done: 0, passed: 0 });
const learnedCount = computed(() => CARDS.filter(card => introduced.value.has(card.id)).length);

/** The session's exercises, for "exercise N of M". */
const sessionSize = ref(0);
/** By card: its defences in the session, one for each of Blue's first moves. */
let firstMoves = new Map<string, number>();

const prepare = async (card: Card | null, tasks: () => Promise<Task[]>) => {
    if (preparing.value) return;
    preparing.value = true;
    learning = card;
    graded.value = { done: 0, passed: 0 };
    await call('forget');
    queue.value = await tasks();
    sessionSize.value = queue.value.length;
    firstMoves = new Map();
    for (const q of queue.value) if (q.kind === 'defend') firstMoves.set(q.card.id, (firstMoves.get(q.card.id) ?? 0) + 1);
    preparing.value = false;
    advance();
};

const learn = (card: Card) => prepare(card, async () => [{ card, kind: 'intro' }, ...await tasksOf(card)]);

const practise = (card: Card) => prepare(null, () => tasksOf(card));

const reviewDue = () => prepare(null, async () => {
    const due = new Set(dueItems.value);
    const tasks: Task[] = [];
    for (const card of CARDS) {
        if (!itemsOf(card).some(id => due.has(id))) continue;
        tasks.push(...(await tasksOf(card)).filter(t => t.item && due.has(t.item)));
    }
    // A due item that no exercise reviews, such as an intrusion the solver no longer lists, would stay due forever.
    const reviewed = new Set(tasks.map(t => t.item));
    items.value = Object.fromEntries(Object.entries(items.value).filter(([id]) => !due.has(id) || reviewed.has(id)));
    saveItems(items.value);
    return tasks;
});

const advance = () => {
    const next = queue.value.shift();
    task.value = next;
    if (next) void start(next);
    else now.value = Date.now();
};

const quit = () => {
    queue.value = [];
    task.value = undefined;
    now.value = Date.now();
};

/* ---- One task ---- */

const state = ref<Uint8Array>(new Uint8Array());
const message = ref('');
/** Under the instruction: what the pattern does. */
const aside = ref('');
const busy = ref(false);
const finished = ref(false);
/** The card being learned failed: it goes back among the cards to learn. */
const sentBack = ref(false);
const rings = ref(new Map<number, string>());
const tints = ref(new Map<number, string>());
const legend = ref<{ colour: string; name: string; card?: Card }[]>([]);
const lastBlue = ref<number>();
let mistakes = 0;
/** Answers that connected what they had to, but gave up stones that another answer kept. */
let wasteful = 0;
let seconds: number[] = [];
/**
 * A position after Red's answer, while Blue's tries from it are defended: the cells the lines
 * from it have used, and how many tries are still open.
 */
/** `tries`: Blue's moves in this position, `open` those whose lines are not over yet. */
interface Node { goal: Goal; state: Uint8Array; cells: Set<number>; tries: number; open: number; parent: Node | null }
/** The position whose Blue try the player is answering; null before Red's first answer of a defence or a part. */
let node: Node | null = null;
/** The connections the player's lines proved on this card during the session. */
const lemmas = ref<Lemma[]>([]);
/** Those the last line added. */
const newLemmas = ref(new Set<number>());
/** The goal now defended: the card's, or one link of a split. */
let goal: Goal = [];
/** The other moves Blue could have tried in this defence, each to be defended in turn. */
let branches: { state: Uint8Array; blue: number; node: Node | null }[] = [];
/** A line is over and another of Blue's tries waits for the player. */
const branchWaiting = ref(false);
/** "Blue tries another move", or the next link of a split. */
const nextLabel = ref('');
/** While one link of a split is played: the empty cells outside it, dimmed. */
const outside = ref(new Set<number>());
/**
 * A defence split in two links: the second, to play once the first is done, and Blue's other
 * tries from before the split, to play once both are. The position where it split, and its node,
 * whose line ends once both links do, with every cell either link used.
 */
let parts: {
    second: { link: Goal; outside: number[]; state: Uint8Array } | null;
    branches: typeof branches;
    node: Node | null;
    state: Uint8Array;
    cells: Set<number>;
} | null = null;
/** Other intrusions the same answer settles, graded with this one. */
let alsoSettled: string[] = [];
/** A defence that branches a lot stops after this many answers. */
const MAX_ANSWERS = 30;
let shownAt = 0;

/* Drawing */
const drawHexes = shallowRef<Hex[]>([]);
/** `up`, `down`: a stone marked with an arrow, for the side it is connected to outside the diagram. */
type Drawn = 'carrier' | 'stone' | 'up' | 'down';
const drawing = ref(new Map<string, Drawn>());
const reveal = ref(false);
/** When painting a carrier: what is already on the board, and what to paint. */
const given = shallowRef(new Map<string, CellLook>());
/** In the carrier exercise of a ladder escape: the row of the ladder, whose cells the player paints. */
let ladderRow = 0;
/** The diagonal the ladder comes in by: the leftmost one painted on its rows, as ladders arrive from the left. */
const entryDiagonal = computed(() => Math.min(...[...drawing.value]
    .filter(([k, v]) => v === 'carrier' && Number(k.split(',')[1]) <= ladderRow)
    .map(([k]) => k.split(',').map(Number).reduce((c, r) => c + r))));
let wanted = new Map<string, Drawn>();
const drawRings = ref(new Map<string, string>());

/* Sequences */
let sequence: { cell: number; colour: number; label: string }[] = [];
let step = 0;
const played = ref(new Map<number, string>());

/* Cells */
const targets = ref(new Set<number>());
const marked = ref(new Set<number>());
let killer: ReturnType<typeof killerOf>;

const start = async (t: Task) => {
    setup.value = t.kind === 'defend' ? defenceSetupOf(t.card, t.arrival) : setupOf(t.card);
    state.value = setup.value.start.slice();
    message.value = '';
    aside.value = '';
    busy.value = false;
    finished.value = false;
    sentBack.value = false;
    rings.value = new Map();
    tints.value = new Map();
    legend.value = [];
    lastBlue.value = undefined;
    played.value = new Map();
    marked.value = new Set();
    reveal.value = false;
    mistakes = 0;
    wasteful = 0;
    seconds = [];
    branches = [];
    parts = null;
    node = null;
    newLemmas.value = new Set();
    goal = setup.value.goal;
    outside.value = new Set();
    alsoSettled = [];
    branchWaiting.value = false;
    tries.value = [];
    if (t.kind === 'intro') {
        peek.value = undefined;
        return;
    }
    drawRings.value = new Map();
    given.value = new Map();
    ladderRow = 0;
    if (t.kind === 'draw') {
        drawHexes.value = blankBoard(setup.value);
        drawing.value = new Map();
        message.value = `Draw ${t.card.name}: tap a cell once for the carrier (the empty cells the template needs), twice for a red stone; drag to colour several.`;
    } else if (t.kind === 'carrier') {
        const { position, region, start } = setup.value;
        const plus = region.hexes.filter(h => position.labels.get(hexKey(h)) === '+');
        // How far before the escape the ladder arrives is the point of an escape: the player paints the + cells too.
        if (t.card.kind === 'escape') ladderRow = plus.length;
        const entry = t.card.kind === 'template' || ladderRow ? [] : plus;
        const stones = [...position.red.map(h => [h, 'red'] as const), ...position.blue.map(h => [h, 'blue'] as const)];
        // A pivot's empty B, and a ladder creation template's arrowed cells: given, already painted.
        const lettered = region.hexes.filter((h, i) => start[i] === EMPTY && /^[A-Z→←]$/.test(position.labels.get(hexKey(h)) ?? ''));
        given.value = new Map<string, CellLook>([
            ...stones.map(([h, fill]): [string, CellLook] => {
                const label = position.labels.get(hexKey(h));
                return [hexKey(h), { fill, label: label && /^[A-Z↑↗↘↓↙↖→←]$/.test(label) ? label : undefined }];
            }),
            ...[...entry, ...lettered].map((h): [string, CellLook] => [hexKey(h), { fill: 'carrier', label: position.labels.get(hexKey(h)) }]),
        ]);
        wanted = new Map(region.hexes.filter((h, i) => start[i] === EMPTY && position.labels.get(hexKey(h)) !== '*').map(h => [hexKey(h), 'carrier'] as const));
        const near = new Set(blankBoard(setup.value).map(hexKey));
        drawHexes.value = [...blankBoard(setup.value), ...position.red.filter(h => !near.has(hexKey(h)))];
        drawing.value = new Map([...entry, ...lettered].map(h => [hexKey(h), 'carrier']));
        message.value = t.card.kind === 'escape'
            ? `Paint the cells this escape needs, around its stones, for a ladder coming in on row ${ladderRow}: tap or drag. The + cells show where your carrier lets it come in.`
            : t.card.kind === 'pivot'
            ? 'Paint the cells this pattern needs: tap or drag.'
            : t.card.kind === 'template'
            ? `Paint the carrier of ${t.card.name} around its stones: tap or drag.`
            : 'Paint the cells this ladder stone needs empty, for a ladder going right: tap or drag.';
    } else if (t.kind === 'stones') {
        const { position, region, start } = setup.value;
        const marks = marksOf(position);
        const side = (h: Hex) => marks.up.some(m => hexKey(m) === hexKey(h)) ? 'up' : marks.down.some(m => hexKey(m) === hexKey(h)) ? 'down' : 'stone';
        const arrowed = region.hexes.filter((h, i) => start[i] === EMPTY && /^[→←+]$/.test(position.labels.get(hexKey(h)) ?? ''));
        given.value = new Map<string, CellLook>([
            ...position.blue.map((h): [string, CellLook] => [hexKey(h), { fill: 'blue' }]),
            ...arrowed.map((h): [string, CellLook] => [hexKey(h), { fill: 'carrier', label: position.labels.get(hexKey(h)) }]),
        ]);
        wanted = new Map(region.hexes.flatMap((h, i) => start[i] === BLUE || position.labels.get(hexKey(h)) === '*' ? []
            : [[hexKey(h), start[i] !== RED ? 'carrier' : side(h)] as const]));
        drawHexes.value = blankBoard(setup.value);
        drawing.value = new Map([...wanted.keys()].map(k => [k, 'carrier']));
        const [up, down] = glyphs();
        const both = marks.up.length && marks.down.length ? `, a third time for ${down}` : '';
        const mark = !markCount(marks) ? '' : `, again to mark it ${marks.up.length ? up : down}${both} (${markCount(marks) === 1 ? 'one stone has it' : `${markCount(marks)} stones have it`})`;
        const place = `Place ${position.red.length > 1 ? `the ${position.red.length} red stones` : 'the red stone'} of ${t.card.name} on its carrier`;
        message.value = t.card.kind === 'escape'
            ? `${place}, for a ladder coming in by the + cells: tap a cell for a stone${mark}.`
            : `${place}: tap a cell for a stone${mark}.`;
    }
    if (t.kind === 'carrier' || t.kind === 'stones' || t.kind === 'defend') {
        // A ladder's note describes its carrier: the exercise is to recall it.
        aside.value = t.card.kind === 'template' ? `Goal: ${goalText(t.card, t.arrival)}` : t.card.kind === 'carrier' ? '' : t.card.note ?? '';
    }
    if (t.kind === 'defend') {
        state.value[t.intrusion!] = BLUE;
        lastBlue.value = t.intrusion;
        const { position } = setup.value!;
        const { ladders } = position;
        const ladder = ladders.length > 1 ? 'both ladders' : ladders.length && `the ladder marked ${ladders[0].arrow}`;
        message.value = `Blue intrudes. Keep Red connected${ladder ? `, or get ${ladder}` : ''}.`;
        showTries();
    } else if (t.kind === 'solve') {
        message.value = t.card.note ?? 'Red to move: connect.';
    } else if (t.kind === 'sequence') {
        const position = positionFromHexboard(t.card.hexboard);
        const red = new Set(position.red.map(hexKey));
        sequence = [...position.labels]
            .filter(([, label]) => /^\d+$/.test(label))
            .map(([k, label]) => ({ cell: setup.value!.region.index.get(k)!, colour: red.has(k) ? RED : BLUE, label }))
            .sort((a, b) => Number(a.label) - Number(b.label));
        step = 0;
        message.value = t.card.note ?? 'Play Red\'s moves.';
        playBlueSteps();
    } else if (t.kind === 'cells') {
        targets.value = new Set(cellsOf(t.card, setup.value));
        const shaded = [...targets.value].some(i => setup.value!.position.labels.get(hexKey(setup.value!.region.hexes[i])) !== '*');
        const ask = `Find the ${targets.value.size} cells the diagram ${shaded ? 'shades red' : 'marks *'}, then press Check.`;
        // Most written notes already ask ("Find the dead cell").
        message.value = /\bFind\b/.test(t.card.note ?? '') ? t.card.note! : `${t.card.note ?? ''} ${ask}`;
    } else if (t.kind === 'kill') {
        killer = killerOf(t.card, setup.value);
        targets.value = new Set(targetsOf(t.card, setup.value));
        playBlueKill();
    }
    if (t.kind === 'defend' || t.kind === 'solve') {
        // The instruction shows at once; the board takes no answer until the solver has the card.
        busy.value = true;
        await call('open', t.card.id, knownIds(), t.arrival ?? 0, fluentNow(fluency.value));
        lemmas.value = await call('lemmas');
        busy.value = false;
    }
    shownAt = performance.now();
    // Solve the position while the player thinks: the solver keeps what it proves, so judging
    // the answer is then quick.
    if (t.kind === 'defend' || t.kind === 'solve') void call('warmUp', state.value.slice());
};

/** The template's rows, one more, and two columns either side, all empty. */
const blankBoard = (s: Setup): Hex[] => {
    const hexes = s.position.hexes;
    const xs = hexes.map(h => h.c + h.r / 2);
    const rs = hexes.map(h => h.r);
    const edge = s.position.edge;
    const rMin = edge ? 1 : Math.min(...rs) - 1, rMax = Math.max(...rs) + 1;
    const xMin = Math.min(...xs) - 2, xMax = Math.max(...xs) + 2;
    const result: Hex[] = [];
    for (let r = rMin; r <= rMax; r++) {
        for (let c = Math.ceil(xMin - r / 2); c + r / 2 <= xMax; c++) result.push({ c, r });
    }
    return result;
};

const elapsed = () => (performance.now() - shownAt) / 1000;

const finish = (grade: Grade | null) => {
    finished.value = true;
    const t = task.value!;
    if (t.item && grade !== null) {
        graded.value = { done: graded.value.done + 1, passed: graded.value.passed + (grade >= 3 ? 1 : 0) };
        const next = { ...items.value };
        for (const item of [t.item, ...alsoSettled]) next[item] = review(next[item], grade);
        items.value = next;
        saveItems(items.value);
    }
    if (grade === null || learning?.id !== t.card.id) return;
    const after = afterLearning(introduced.value, items.value, learning.id, grade);
    introduced.value = after.introduced;
    localStorage.setItem(INTRODUCED, JSON.stringify([...introduced.value]));
    if (!after.sentBack) return;
    learning = null;
    items.value = after.items;
    saveItems(items.value);
    queue.value = [];
    sentBack.value = true;
};

const average = (list: number[]) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
const finishDefence = () => finish(defenceGrade(mistakes, average(seconds), wasteful > 0));

/** After an answer that also beats other Blue moves, marked ✓. */
const CHECKED = 'This answer would also have worked had Blue played at a ✓. ';
/** A diagram's red shading. */
const SHADE = '#f4a3a3';
/** The ring of a cell the player should have marked. */
const MISSED = '#f28e2b';
/** The ring of a cell the player marked and should not have, crossed out. */
const EXTRA = '#d73027';
/** Tints for the templates that connect Red: no green, the colour of the rings around good answers. */
const COLOURS = ['#fdc086', '#80b1d3', '#f0a3c8', '#beaed4', '#ffff99'];
const patternName = (id: string) => id === 'double' ? 'two common empty neighbours'
    : id === 'ladder' ? 'the cells the ladder needs, which Blue must not take'
    : id.startsWith('lemma-') ? `your lemma ${id.slice('lemma-'.length)}`
    : cardById.get(id)?.name ?? id;

const tap = async (h: Hex) => {
    const t = task.value;
    if (!t || busy.value || finished.value || branchWaiting.value) return;
    if (t.kind === 'draw' || t.kind === 'carrier' || t.kind === 'stones') return tapDrawing(h);
    const i = setup.value!.region.at(h);
    if (i === undefined) return;
    if (t.kind === 'cells') {
        const next = new Set(marked.value);
        if (next.has(i)) next.delete(i);
        else next.add(i);
        marked.value = next;
        return;
    }
    if (state.value[i] !== EMPTY) return;
    if (outside.value.has(i)) {
        message.value = 'This part is played inside the bright cells.';
        return;
    }
    if (t.kind === 'sequence') return tapSequence(i);
    if (t.kind === 'kill') return tapKill(i);
    await redMove(i);
};

/** Red's move in a defence or a puzzle: judged, then answered by Blue unless the line is over. */
const redMove = async (i: number) => {
    const took = elapsed();
    rings.value = new Map();
    tints.value = new Map();
    played.value = new Map([...played.value].filter(([, label]) => label !== '✓'));
    legend.value = [];
    const before = state.value.slice();
    const after = before.slice();
    after[i] = RED;
    state.value = after;
    busy.value = true;
    message.value = 'Checking...';
    const holds = await call('redWins', after, BLUE);
    if (holds === undefined) {
        busy.value = false;
        const { wins } = await call('redAnswers', before);
        wins.forEach(w => rings.value.set(w, '#1a9850'));
        message.value = 'I could not check this move in time, so it does not count. Proven answers are ringed.';
        finish(null);
        return;
    }
    if (!holds) {
        mistakes++;
        rings.value.set(i, '#d73027');
        played.value.set(i, '✗');
        message.value = 'Blue can now cut. Looking for the moves that keep Red connected...';
        const wins = await ringAnswers(before);
        await missPatterns(before, wins);
        const some = wins.length > 0 && await call('holdsSome', after);
        busy.value = false;
        message.value = !wins.length ? 'Blue can now cut. Red had already lost here.'
            : some ? 'Blue can now cut a stone off. Your answer keeps some stones connected, but every stone of this template has to reach the edge. The moves that keep them all connected are ringed in green.'
            : 'Blue can now cut. The moves that keep Red connected are ringed in green.';
        seconds.push(took);
        finishDefence();
        return;
    }
    seconds.push(took);
    const lesson = (await call('practised', before, i))?.lesson;
    if (lesson) await setFluency(practisePattern(fluency.value, lesson, gradeOf(0, took, 2)));
    const beaten = await settleTries(before, i);
    const better = await call('betterAnswers', before, i);
    const inferior = better.length ? null : await call('inferior', before, i);
    let remark = '';
    if (better.length) {
        remark = 'This works, but the answers ringed in green also keep every stone connected. ';
        rings.value = new Map(better.map(w => [w, '#1a9850']));
    } else if (inferior === 'dead') {
        remark = 'This works, but the cell is dead: a stone there can never matter. ';
    } else if (inferior !== null) {
        remark = 'This works, but the cell ringed in green is better: it touches every cell and stone this one touches, and more. ';
        rings.value = new Map([[inferior, '#1a9850']]);
    }
    const gaveUp = remark !== '';
    if (gaveUp) wasteful++;
    if (beaten) remark += CHECKED;
    const known = await call('knownStatus', after);
    const { chain, fork, split } = known;
    if (chain || fork || split) {
        const { cells, text } = showConnection(known);
        const settles = lastBlue.value !== undefined && !gaveUp && settleOthers(after, cells);
        message.value = remark + (settles && !beaten ? CHECKED : '') + text;
        await closeLine(after, cells);
        await lineOver();
        return;
    }
    const made = await call('completed', before, i);
    if (made.length) {
        tints.value = new Map(made.flatMap((m, k) => m.carrier.map(c => [c, COLOURS[k % COLOURS.length]] as const)));
        legend.value = made.map((m, k) => ({ colour: COLOURS[k % COLOURS.length], name: patternName(m.pattern), card: cardById.get(m.pattern) }));
        remark += `Completed: ${made.map(m => patternName(m.pattern)).join(', ')}. `;
    }
    if (splitMode.value === 'solver' && !parts) {
        message.value = 'Looking for a split...';
        const plan = await call('splitPlan', after);
        if (plan) {
            const area = new Set(plan.area);
            parts = { second: { link: plan.links[1], outside: plan.area, state: after }, branches, node, state: after, cells: new Set() };
            branches = [];
            remark += 'Red\'s connection splits in two parts that need no common cell. First the part inside the bright cells. ';
            if (!await playLink(after, plan.links[0], [...after.keys()].filter(c => after[c] === EMPTY && !area.has(c)), remark)) await lineOver();
            return;
        }
    }
    if (splitMode.value === 'answers' && !parts) {
        const settled = await call('settledLink', after);
        if (settled) {
            parts = { second: null, branches, node, state: after, cells: new Set(settled.area) };
            branches = [];
            remark += 'Part of Red\'s connection is settled: the tinted cells join it with templates or lemmas you know (below). Blue cannot cut them, so it attacks the rest. ';
            if (await playLink(after, settled.other, settled.area, remark)) tintParts(settled.known);
            else await lineOver();
            return;
        }
    }
    await blueIntrudes(after, known.mustplay, `${remark}Blue intrudes again.`);
};

/** Rings Red's winning answers, but dead and dominated ones, which would be marked down too; returns every winning answer. */
const ringAnswers = async (before: Uint8Array) => {
    const { wins } = await call('redAnswers', before);
    for (const w of wins) if (await call('inferior', before, w) === null) rings.value.set(w, '#1a9850');
    return wins;
};

/** After a failure: the patterns that the winning answers which connect at once need stop being fluent. */
const missPatterns = async (before: Uint8Array, wins: number[]) => {
    const needed: string[] = [];
    for (const w of wins) {
        const p = await call('practised', before, w);
        if (p) needed.push(...p.fluent, ...p.lesson ? [p.lesson] : []);
    }
    if (needed.length) await setFluency(miss(fluency.value, needed));
};

/** In a defence or a puzzle: the player gives up, and sees the answers. */
const showAnswers = async () => {
    busy.value = true;
    message.value = 'Looking for the moves that keep Red connected...';
    await missPatterns(state.value, await ringAnswers(state.value));
    busy.value = false;
    message.value = 'The moves that keep Red connected are ringed in green.';
    finish(0);
};

/** Colours the templates and threats that connect Red, named in the legend; returns them. */
const tintParts = (known: Known): { cells: number[]; name: string; card?: Card }[] => {
    const partsOf = (k: Known): { cells: number[]; name: string; card?: Card }[] => k.chain
        ? k.chain.links.map(link => ({ cells: link.carrier, name: patternName(link.pattern), card: cardById.get(link.pattern) }))
        : k.fork ? [{ cells: k.fork.flatMap(t => [t.move, ...t.chain.carrier]), name: 'each + connects Red at once' }]
        : k.split!.flatMap(partsOf);
    const parts = partsOf(known);
    tints.value = new Map(parts.flatMap((part, k) => part.cells.map(c => [c, COLOURS[k % COLOURS.length]] as const)));
    legend.value = parts.map((part, k) => ({ colour: COLOURS[k % COLOURS.length], name: part.name, card: part.card }));
    return parts;
};

/** Colours the templates and threats that connect Red; returns their cells and what to say. */
const showConnection = (known: Known): { cells: number[]; text: string } => {
    const forksOf = (k: Known): { move: number }[] => k.fork ?? k.split?.flatMap(forksOf) ?? [];
    const parts = tintParts(known);
    forksOf(known).forEach(t => played.value.set(t.move, '+'));
    const text = known.split ? 'Connected in two parts that do not overlap: wherever Blue attacks, Red answers in the same part.'
        : known.fork ? 'A fork: each + connects Red at once with patterns you use fluently, and no Blue move stops them all.'
        : parts.some(part => part.name === patternName('ladder')) ? 'Red has the ladder, joined by what you know.'
        : parts.length ? 'Connected by templates and lemmas you know.' : 'Connected.';
    return { cells: parts.flatMap(part => part.cells), text };
};

/** Blue's move in a line, its other tries kept for later. */
const blueIntrudes = async (after: Uint8Array, mustplay: number[], text: string) => {
    const [b, ...others] = await call('blueMoves', after, mustplay);
    // Blue's tries cover the cells every easy answer needs; elsewhere, one of the threats stays.
    const cover = await call('threatCover', after);
    node = { goal, state: after, cells: new Set(cover), tries: 1 + others.length, open: 1 + others.length, parent: node };
    for (const other of others) {
        const branch = after.slice();
        branch[other] = BLUE;
        branches.push({ state: branch, blue: other, node });
    }
    const next = after.slice();
    next[b] = BLUE;
    state.value = next;
    lastBlue.value = b;
    busy.value = false;
    message.value = text;
    showTries();
    shownAt = performance.now();
};

/** For each Blue move of the line on the board, from the first: Blue's other tries there, defended and waiting. */
const tries = ref<{ done: number; waiting: number }[]>([]);
const showTries = () => {
    const t = task.value!;
    if (t.kind !== 'defend') return;
    const first = queue.value.filter(q => q.card.id === t.card.id && q.kind === 'defend').length;
    // In the second link of a split, the line goes on from the position where it split.
    const path: Node[] = [];
    for (const start of [node, parts?.node ?? null]) for (let n = start; n; n = n.parent) path.unshift(n);
    const all = [...branches, ...parts?.branches ?? []];
    tries.value = [
        { done: firstMoves.get(t.card.id)! - 1 - first, waiting: first },
        ...path.map(n => {
            const waiting = all.filter(b => b.node === n).length;
            return { done: n.tries - 1 - waiting, waiting };
        }),
    ];
};
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** Starts one link of a split, unless what the player knows already settles it: then shows that, and returns false. */
const playLink = async (start: Uint8Array, link: Goal, cells: number[], text: string): Promise<boolean> => {
    // The line that led here proves nothing on its own: its proof would need both links.
    node = null;
    goal = link;
    await call('focus', link, cells);
    outside.value = new Set(cells);
    tints.value = new Map();
    legend.value = [];
    const known = await call('knownStatus', start);
    if (known.chain || known.fork || known.split) {
        const shown = showConnection(known);
        shown.cells.forEach(c => parts?.cells.add(c));
        message.value = `${text}It needs no answer. ${shown.text}`;
        return false;
    }
    await blueIntrudes(start, known.mustplay, `${text}Blue intrudes.`);
    return true;
};

/** A line is over: next comes another of Blue's tries, the next link of a split, or the end. */
const lineOver = async () => {
    if (seconds.length < MAX_ANSWERS && !branches.length && parts && !parts.second) {
        await call('focus', null, []);
        outside.value = new Set();
        goal = setup.value!.goal;
        const { branches: waiting, node: from, state: split, cells } = parts;
        branches = waiting;
        parts = null;
        node = from;
        await closeLine(split, [...cells]);
    }
    // Only now: until the lemmas are found, a tap would play a Red move with no Blue move before it.
    busy.value = false;
    if (seconds.length >= MAX_ANSWERS) return finishDefence();
    if (!branches.length && !parts) return finishDefence();
    nextLabel.value = branches.length ? `Blue tries another move (${branches.length} waiting)` : 'Next part';
    branchWaiting.value = true;
};

/**
 * A line is over at `end`, connected with `cells`. Every position on the way to it used them,
 * and so does the split it is part of. A position whose tries are all over is proven with the
 * cells its lines used: it becomes lemmas (see `learn` in engine.ts).
 */
const closeLine = async (end: Uint8Array, cells: number[]) => {
    if (parts) {
        cells.forEach(c => parts!.cells.add(c));
        end.forEach((c, i) => c !== parts!.state[i] && parts!.cells.add(i));
    }
    for (let n = node; n; n = n.parent) {
        cells.forEach(c => n!.cells.add(c));
        end.forEach((c, i) => c !== n!.state[i] && n!.cells.add(i));
    }
    const learnt: Lemma[] = [];
    for (let n = node; n && --n.open === 0; n = n.parent) learnt.push(...await call('learn', n.goal, n.state, [...n.cells]));
    if (!learnt.length) return;
    // A lemma found higher up the line replaces those that are steps of it.
    lemmas.value = await call('lemmas');
    const found = learnt.filter(l => lemmas.value.some(k => k.number === l.number));
    newLemmas.value = new Set(found.map(l => l.number));
    message.value += ` Your lines proved ${found.length > 1 ? 'new lemmas' : 'a new lemma'}: ${found.map(l => l.number).join(', ')} (below).`;
};

/** The second link of a split, played outside the first one's area. */
const nextLink = async () => {
    const { link, outside: cells, state: start } = parts!.second!;
    parts!.second = null;
    branchWaiting.value = false;
    busy.value = true;
    state.value = start;
    lastBlue.value = undefined;
    tints.value = new Map();
    legend.value = [];
    played.value = new Map();
    if (!await playLink(start, link, cells, 'Now the other part, inside the bright cells. ')) await lineOver();
};

/**
 * After an answer that connects with known templates: had Blue intruded anywhere else outside
 * their carriers, the same answer would work. Those cells get a ✓; after the first answer, the
 * intrusions waiting in the queue are settled with this one.
 */
const settleOthers = (after: Uint8Array, carrier: number[]): boolean => {
    const t = task.value!;
    const used = new Set(carrier);
    const free = [...after.keys()].filter(i => after[i] === EMPTY && !used.has(i) && !outside.value.has(i));
    if (!free.length) return false;
    free.forEach(i => played.value.set(i, '✓'));
    if (seconds.length === 1) {
        const settled = queue.value.filter(q => q.card.id === t.card.id && q.kind === 'defend' && free.includes(q.intrusion!));
        alsoSettled = settled.map(q => q.item!);
        queue.value = queue.value.filter(q => !settled.includes(q));
    }
    return true;
};

/** Blue's other tries from the same position that this answer also beats: dropped, and marked ✓. */
const settleTries = async (before: Uint8Array, i: number): Promise<number> => {
    if (lastBlue.value === undefined) return 0;
    const parent = (s: Uint8Array, blue: number) => s.map((c, j) => j === blue ? EMPTY : c).join();
    const here = parent(before, lastBlue.value);
    const tries = branches.filter(b => parent(b.state, b.blue) === here && b.state[i] === EMPTY);
    let beaten = 0;
    for (const b of tries) {
        const answered = b.state.slice();
        answered[i] = RED;
        if (await call('redWins', answered, BLUE) !== true) continue;
        branches = branches.filter(other => other !== b);
        if (b.node) b.node.open--;
        played.value.set(b.blue, '✓');
        beaten++;
    }
    return beaten;
};

/** Back to where Blue had a choice: Blue tries the latest move not yet defended. */
const nextBranch = () => {
    if (!branches.length) {
        void nextLink();
        return;
    }
    const { state: branch, blue, node: from } = branches.pop()!;
    node = from;
    state.value = branch;
    lastBlue.value = blue;
    tints.value = new Map();
    legend.value = [];
    played.value = new Map([...played.value].filter(([, label]) => label !== '✓' && label !== '+'));
    branchWaiting.value = false;
    newLemmas.value = new Set();
    message.value = 'Back to an earlier position: Blue tries this instead.';
    showTries();
    shownAt = performance.now();
};

/** The cell a press started on, and what it held before the press tapped it. */
let pressed: { k: string; before?: Drawn } | undefined;

const tapDrawing = (h: Hex) => {
    const k = hexKey(h);
    pressed = { k, before: drawing.value.get(k) };
    if (fixed(k)) return;
    const next = new Map(drawing.value);
    const current = next.get(k);
    const kind = task.value!.kind;
    const marks = marksOf(setup.value!.position);
    // On the stones exercise, only the carrier's cells can change, between carrier and stone.
    if (current === undefined) { if (kind !== 'stones') next.set(k, 'carrier'); }
    else if (current === 'carrier' && kind !== 'carrier') next.set(k, 'stone');
    else if (current === 'stone' && kind === 'stones' && markCount(marks)) next.set(k, marks.up.length ? 'up' : 'down');
    else if (current === 'up' && marks.down.length) next.set(k, 'down');
    else if (kind === 'stones') next.set(k, 'carrier');
    else next.delete(k);
    drawing.value = next;
};

const fixed = (k: string) => given.value.has(k);

/**
 * A drag draws what the exercise asks for (red stones on the given carrier, or the carrier) on the
 * cells it passes over, or erases it if the drag started on some. It changes nothing else.
 */
const paintDrawing = (h: Hex) => {
    if (!pressed || busy.value || finished.value) return;
    const stones = task.value!.kind === 'stones';
    const ink: Drawn = stones ? 'stone' : 'carrier', ground = stones ? 'carrier' : undefined;
    const inked = (v?: Drawn) => stones ? v !== undefined && v !== 'carrier' : v === 'carrier';
    const erase = inked(pressed.before);
    const next = new Map(drawing.value);
    // The drag replaces what the press's tap did to the cell it started on.
    const cells: [string, Drawn | undefined][] = [[pressed.k, pressed.before], [hexKey(h), next.get(hexKey(h))]];
    for (const [k, v] of cells) {
        if (fixed(k)) continue;
        const after = erase ? (inked(v) ? ground : v) : (v === ground ? ink : v);
        if (after === undefined) next.delete(k);
        else next.set(k, after);
    }
    drawing.value = next;
};

const checkDrawing = async () => {
    const t = task.value!;
    if (busy.value) return;
    const took = elapsed();
    const cells = [...drawing.value];
    const parse = (k: string): Hex => { const [c, r] = k.split(',').map(Number); return { c, r }; };
    const { position } = setup.value!;
    const stones = t.kind === 'carrier' ? position.red : cells.filter(([, v]) => v !== 'carrier').map(([k]) => parse(k));
    const carrier = cells.filter(([, v]) => v === 'carrier').map(([k]) => parse(k));
    // Only the stones exercise asks for marks; elsewhere the stones are given with theirs, or the template has none.
    const side = (s: Drawn) => cells.filter(([, v]) => v === s).map(([k]) => parse(k));
    const marks = t.kind === 'stones' ? { up: side('up'), down: side('down') } : undefined;
    if (t.kind !== 'draw' && t.card.kind !== 'template') return checkCarrier(took);
    if (drawingMatches(t.card, stones, carrier, true, marks)) {
        message.value = 'Correct.';
        finish(gradeOf(0, took, setup.value!.position.region.length));
        return;
    }
    const other = await otherTemplate(t.card, stones, carrier, marks ?? (t.kind === 'carrier' ? position : { up: [], down: [] }));
    if (other) message.value = `${other} Try again.`;
    else if (t.kind !== 'draw') checkCarrier(took);
    else {
        reveal.value = true;
        message.value = 'Not quite. Here it is:';
        finish(1);
    }
};

/** What a drawing that is not the card's template gets right: it is another template, or a valid one. */
const otherTemplate = async (card: Card, stones: Hex[], carrier: Hex[], marks: Sides): Promise<string | null> => {
    if (!stones.length) return null;
    const connectsAll = (other: Card) => {
        const position = positionOf(other);
        return other.kind === 'template' && position.edge === setup.value!.position.edge && !markCount(marksOf(position)) && !position.ladders.length;
    };
    const templates = CARDS.filter(connectsAll);
    const same = templates.find(other => drawingMatches(other, stones, carrier));
    if (same) return `That is ${same.name}, a valid template, but not ${card.name}.`;
    const inside = [card, ...templates].find(other => drawingMatches(other, stones, carrier, false, other === card ? marks : undefined));
    if (inside) return `Valid, but not minimal: ${inside.name} needs only some of these cells.`;
    busy.value = true;
    const wins = await call('drawingWins', card.id, stones, carrier, { up: marks.up, down: marks.down });
    busy.value = false;
    if (wins) return `Valid, but this is not ${card.name}.`;
    return wins === undefined ? `This is not ${card.name}, and I could not check in time whether it is valid.` : null;
};

const checkCarrier = (took: number) => {
    const missing = [...wanted].filter(([k, v]) => drawing.value.get(k) !== v).map(([k]) => k);
    const extra = [...drawing.value.keys()].filter(k => !wanted.has(k));
    const stone = (v?: Drawn) => v !== undefined && v !== 'carrier';
    if (missing.length && !extra.length && missing.every(k => stone(wanted.get(k)) && stone(drawing.value.get(k)))) {
        drawRings.value = new Map(missing.map(k => [k, MISSED]));
        message.value = 'Right cells, but the stones ringed in orange need another mark: tap a stone to change its mark, then Check again.';
        return;
    }
    drawRings.value = new Map([...missing.map(k => [k, MISSED] as const), ...extra.map(k => [k, EXTRA] as const)]);
    if (!missing.length && !extra.length) {
        message.value = 'Correct.';
        finish(gradeOf(0, took, wanted.size));
    } else {
        const remarked = missing.some(k => drawing.value.has(k));
        message.value = ['Not quite. Here is the answer.',
            missing.length && `Ringed in orange: ${remarked ? 'what you left out or marked differently' : 'the cells you left out'}.`,
            extra.length && 'Crossed out: the cells you painted that it does not need.'].filter(Boolean).join(' ');
        drawing.value = new Map(wanted);
        finish(1);
    }
};

const giveUp = () => {
    reveal.value = true;
    if (task.value!.kind === 'carrier' || task.value!.kind === 'stones') drawing.value = new Map(wanted);
    if (task.value!.kind === 'cells') rings.value = new Map([...targets.value].map(i => [i, '#1a9850']));
    message.value = task.value!.kind === 'cells' ? 'Here they are, ringed in green.' : 'Here it is:';
    finish(0);
};

const playBlueSteps = () => {
    const next = state.value.slice();
    while (step < sequence.length && sequence[step].colour === BLUE) {
        next[sequence[step].cell] = BLUE;
        played.value.set(sequence[step].cell, sequence[step].label);
        step++;
    }
    state.value = next;
    if (step >= sequence.length) {
        message.value = mistakes ? `Done, with ${mistakes} wrong move${mistakes > 1 ? 's' : ''}.` : 'Correct.';
        finish(gradeOf(mistakes, average(seconds), 2));
    }
};

const tapSequence = (i: number) => {
    const expected = sequence[step];
    seconds.push(elapsed());
    if (i !== expected.cell) {
        mistakes++;
        rings.value = new Map([[expected.cell, '#1a9850'], [i, '#d73027']]);
        message.value = `Not this one: Red plays ${expected.label} at the cell ringed in green. Go on from there.`;
    } else {
        rings.value = new Map();
        message.value = task.value!.card.note ?? 'Play Red\'s moves.';
    }
    const next = state.value.slice();
    next[expected.cell] = RED;
    state.value = next;
    played.value.set(expected.cell, expected.label);
    step++;
    playBlueSteps();
    shownAt = performance.now();
};

/** Blue plays where Red must answer, in a position of the stored proof; none left ends the task. */
const playBlueKill = () => {
    const proof = KILLS[task.value!.card.id];
    const moves = Object.entries(proof[killer.keyOf(state.value)] ?? {}).filter(([, answers]) => !answers.includes('-'));
    if (!moves.length) {
        message.value = 'Correct: Blue\'s stones there are dead.';
        finish(gradeOf(0, average(seconds), 3));
        return;
    }
    const [blue] = moves[Math.floor(Math.random() * moves.length)];
    const next = state.value.slice();
    next[killer.cellOf(blue)] = BLUE;
    state.value = next;
    lastBlue.value = killer.cellOf(blue);
    message.value = 'Blue plays into the shaded cells. Answer so that Blue\'s stone is dead.';
    shownAt = performance.now();
};

const tapKill = (i: number) => {
    const t = task.value!;
    const before = state.value.slice();
    before[lastBlue.value!] = EMPTY;
    const answers = KILLS[t.card.id][killer.keyOf(before)][killer.nameOf(lastBlue.value!)];
    if (!answers.includes(killer.nameOf(i))) {
        rings.value = new Map([...answers.filter(a => a !== '-').map(a => [killer.cellOf(a), '#1a9850'] as const), [i, '#d73027']]);
        message.value = 'Not quite: Red kills it at the cells ringed in green.';
        finish(1);
        return;
    }
    seconds.push(elapsed());
    const next = state.value.slice();
    next[i] = RED;
    state.value = next;
    playBlueKill();
};

/** A cells card's answer: the empty cells of its claim. */
const cellsOf = (card: Card, s: Setup) => targetsOf(card, s).filter(i => s.start[i] === EMPTY);

const checkCells = () => {
    const took = elapsed();
    const found = [...targets.value].filter(i => marked.value.has(i));
    const extra = [...marked.value].filter(i => !targets.value.has(i));
    const right = found.length === targets.value.size && !extra.length;
    rings.value = new Map([
        ...[...targets.value].map(i => [i, marked.value.has(i) ? '#1a9850' : MISSED] as const),
        ...extra.map(i => [i, '#d73027'] as const),
    ]);
    const missed = targets.value.size - found.length;
    const parts = [
        `you found ${found.length} of the ${targets.value.size} cells${found.length ? ' (ringed in green)' : ''}`,
        missed && `missed ${missed} (orange)`,
        extra.length && `marked ${extra.length} wrong (red)`,
    ];
    message.value = right ? 'Correct.' : `Not quite: ${parts.filter(Boolean).join(', ')}.`;
    finish(right ? gradeOf(0, took, 2 * targets.value.size) : 1);
};

/* ---- How cells look ---- */

const lookPlay = (h: Hex): CellLook => {
    const s = setup.value!;
    const k = hexKey(h);
    const i = s.region.at(h);
    const t = task.value!;
    const label = s.position.labels.get(k);
    const shownLabel = label && /^[A-Z↑↗↘↓↙↖→←]$/.test(label) ? label : undefined;
    if (i === undefined) {
        const off = s.position.red.some(r => hexKey(r) === k) ? 'red' : s.position.blue.some(b => hexKey(b) === k) ? 'blue' : 'off';
        return { fill: off, label: shownLabel };
    }
    const colour = state.value[i];
    const look: CellLook = {
        fill: colour === RED ? 'red' : colour === BLUE ? 'blue' : 'carrier',
        label: played.value.get(i) ?? shownLabel,
        ring: rings.value.get(i),
        tint: tints.value.get(i) ?? (t.kind === 'kill' && targets.value.has(i) ? SHADE : undefined),
        dim: outside.value.has(i),
    };
    if (t.kind === 'cells' && marked.value.has(i) && !finished.value) look.ring = '#333';
    if (t.kind === 'defend' || t.kind === 'solve' || t.kind === 'kill') {
        if (i === lastBlue.value && !look.ring) look.label = '•';
    }
    return look;
};

const lookDraw = (h: Hex): CellLook => {
    const k = hexKey(h);
    const v = drawing.value.get(k);
    const fill = v === 'carrier' ? 'carrier' : v ? 'red' : 'plain';
    const stone = given.value.get(k);
    const [up, down] = glyphs();
    const entry = v === 'carrier' && h.r <= ladderRow && h.c + h.r === entryDiagonal.value;
    const label = v === 'up' ? up : v === 'down' ? down : v === 'stone' ? undefined : entry ? '+' : stone?.label;
    const ring = drawRings.value.get(k);
    return { ...stone, fill: fixed(k) ? stone!.fill : fill, label: ring === EXTRA ? '×' : label, ring };
};

/** The arrows the player marks the two sides with: the diagram's own. */
const glyphs = () => {
    const { up, down, labels } = setup.value!.position;
    return [labels.get(hexKey(up[0] ?? { c: 0, r: 0 })) ?? '↑', labels.get(hexKey(down[0] ?? { c: 0, r: 0 })) ?? '↓'];
};

/** A lemma's cells alone: its stones, those it joins ringed, and its carrier. */
const lemmaHexes = (lemma: Lemma) => [...lemma.stones, ...lemma.carrier].map(i => setup.value!.region.hexes[i]);
const lookLemma = (lemma: Lemma, h: Hex): CellLook => {
    const i = setup.value!.region.at(h)!;
    return lemma.stones.includes(i) ? { fill: 'red', ring: lemma.ends.includes(i) ? '#222' : undefined } : { fill: 'carrier' };
};

/** The card's own diagram, as HexWiki shows it. */
/** In an introduction: another card shown below it, from its "See also". */
const peek = shallowRef<{ card: Card; setup: Setup }>();
const SEE_ALSO: Record<string, string[]> = seeAlso;

const lookDiagram = (h: Hex): CellLook => diagramLook(setup.value!, h);

/** What the colours of a diagram mean. */
const diagramKey = (s: Setup) => [
    'Beige: the pattern\'s empty cells (a template\'s carrier)',
    s.position.hexes.some(h => diagramLook(s, h).fill === 'off') && 'grey: outside it, Blue may own them',
    s.position.edge && 'the red band: Red\'s edge',
].filter(Boolean).join('; ') + '.';

const diagramLook = (s: Setup, h: Hex): CellLook => {
    const k = hexKey(h);
    const inRegion = s.region.at(h) !== undefined;
    const red = s.position.red.some(r => hexKey(r) === k);
    const blue = s.position.blue.some(b => hexKey(b) === k);
    const label = s.position.labels.get(k);
    return {
        fill: red ? 'red' : blue ? 'blue' : inRegion ? 'carrier' : 'off',
        label: label && !/^\d+$/.test(label) ? label : undefined,
        tint: s.position.shades.get(k) === 'red' ? SHADE : undefined,
    };
};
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
            <p class="small">
                <template v-if="graded.done">Last session: {{ graded.passed }} of {{ graded.done }} exercises passed.</template>
                {{ learnedCount }} of {{ CARDS.length }} cards learned.
            </p>
            <p class="actions">
                <button :disabled="!dueItems.length" @click="reviewDue">Review ({{ dueItems.length }} due)</button>
                <button v-if="nextNew" @click="learn(nextNew)">Learn: {{ nextNew.name }}</button>
                <button class="link" @click="toggleOrder">{{ inOrder ? 'Show by category' : 'Show in the order they are taught' }}</button>
                <label class="setting">Split defences into parts (experimental):
                    <select :value="splitMode" @change="setSplitMode">
                        <option value="off">no</option>
                        <option value="solver">in the smallest area</option>
                        <option value="answers">once your answers settle one part</option>
                    </select>
                </label>
            </p>
            <details v-for="[category, cards] in sections" :key="category" :open="sections.size === 1">
                <summary><h2>{{ category }}</h2> <span class="status">{{ cards.filter(card => introduced.has(card.id)).length }} of {{ cards.length }} learned</span></summary>
                <ul>
                    <li v-for="card in cards" :key="card.id" :class="{ locked: !isUnlocked(card) }">
                        <button class="link" :disabled="!isUnlocked(card)"
                            @click="introduced.has(card.id) ? practise(card) : learn(card)">{{ card.name }}</button>
                        <span v-if="inOrder" class="status category">{{ card.category }}</span>
                        <span class="status">{{ describe(card) }}</span>
                    </li>
                </ul>
            </details>
            <details>
                <summary><h2>Statistics</h2></summary>
                <StatsView :items="items" :fluency="fluency" :now="now" />
            </details>
        </template>

        <template v-else-if="setup">
            <header class="task-head">
                <button class="link" @click="quit">← cards</button>
                <span>{{ task.card.name }}</span>
                <span class="left">exercise {{ sessionSize - queue.length }} of {{ sessionSize }}</span>
            </header>

            <template v-if="task.kind === 'intro'">
                <HexBoard :hexes="setup.position.hexes" :look="lookDiagram" :edge="setup.position.edge" :sides="setup.position.sides" @tap="() => {}" />
                <p>{{ task.card.note }}</p>
                <p class="small">{{ diagramKey(setup) }}</p>
                <p v-if="task.card.prerequisites.length" class="small">
                    Builds on: {{ task.card.prerequisites.map(id => cardById.get(id)?.name).join(', ') }}.
                </p>
                <p v-if="SEE_ALSO[task.card.id]" class="small">
                    See also, the templates its defence ends on:
                    <template v-for="(id, k) in SEE_ALSO[task.card.id]" :key="id">
                        {{ k ? ', ' : '' }}<button class="link" @click="peek = { card: cardById.get(id)!, setup: setupOf(cardById.get(id)!) }">{{ cardById.get(id)!.name }}</button>
                    </template>.
                </p>
                <template v-if="peek">
                    <HexBoard :hexes="peek.setup.position.hexes" :look="h => diagramLook(peek!.setup, h)" :edge="peek.setup.position.edge" :sides="peek.setup.position.sides" @tap="() => {}" />
                    <p class="small">{{ peek.card.name }}: {{ peek.card.note }}</p>
                </template>
                <p><a :href="task.card.source" target="_blank">Read about it on {{ siteOf(task.card.source) }}</a></p>
                <button @click="advance">Start</button>
            </template>

            <template v-else-if="task.kind === 'draw' || task.kind === 'carrier' || task.kind === 'stones'">
                <HexBoard :hexes="drawHexes" :look="lookDraw" :edge="setup.position.edge" paint @tap="tap" @paint="paintDrawing" />
                <p>{{ message }}</p>
                <p v-if="aside" class="small">{{ aside }}</p>
                <HexBoard v-if="reveal && task.kind === 'draw'" :hexes="setup.position.hexes" :look="lookDiagram" :edge="setup.position.edge" @tap="() => {}" />
                <p v-if="!finished">
                    <button @click="checkDrawing">Check</button>
                    <button class="secondary" @click="giveUp">Show me</button>
                </p>
            </template>

            <template v-else>
                <HexBoard :hexes="setup.position.hexes" :look="lookPlay" :edge="setup.position.edge" :sides="setup.position.sides" @tap="tap" />
                <p :class="{ busy }">{{ message }}</p>
                <p v-if="aside" class="small">{{ aside }}</p>
                <div v-if="tries.length" class="tries">
                    <div v-for="(row, k) in tries" :key="k">
                        <span class="depth">{{ ordinal(k + 1) }} Blue move</span>
                        <span v-for="i in row.done" :key="'done' + i" class="dot done" /><span class="dot now" /><span v-for="i in row.waiting" :key="'waiting' + i" class="dot" />
                    </div>
                    <p class="small">● defended, ◉ this line, ○ waiting</p>
                </div>
                <ul v-if="legend.length" class="legend">
                    <li v-for="entry in legend" :key="entry.name + entry.colour">
                        <span class="swatch" :style="{ background: entry.colour }" />
                        <button v-if="entry.card" class="link" @click="peek = { card: entry.card, setup: setupOf(entry.card) }">{{ entry.name }}</button>
                        <template v-else>{{ entry.name }}</template>
                    </li>
                </ul>
                <template v-if="peek && legend.some(entry => entry.card === peek!.card)">
                    <HexBoard :hexes="peek.setup.position.hexes" :look="h => diagramLook(peek!.setup, h)" :edge="peek.setup.position.edge" :sides="peek.setup.position.sides" @tap="() => {}" />
                    <p class="small">{{ peek.card.name }}: {{ peek.card.note }}</p>
                </template>
                <p v-if="task.kind === 'cells' && !finished">
                    <button @click="checkCells">Check</button>
                    <button class="secondary" @click="giveUp">Show me</button>
                </p>
                <p v-if="branchWaiting"><button @click="nextBranch">{{ nextLabel }}</button></p>
                <p v-if="(task.kind === 'defend' || task.kind === 'solve') && !finished && !branchWaiting && !busy">
                    <button class="secondary" @click="showAnswers">Show me</button>
                </p>
                <details v-if="lemmas.length" class="lemmas" :open="newLemmas.size > 0">
                    <summary>Lemmas your lines proved on this card ({{ lemmas.length }})</summary>
                    <p class="small">Each joins the ringed stones{{ setup.position.edge ? ', or a ringed stone and the edge,' : '' }}
                        with its empty cells, wherever it fits on the board, turned or mirrored. A line ends once your templates and lemmas connect Red.</p>
                    <ul>
                        <li v-for="lemma in lemmas" :key="lemma.number" :class="{ new: newLemmas.has(lemma.number) }">
                            <HexBoard :hexes="lemmaHexes(lemma)" :look="h => lookLemma(lemma, h)" :edge="setup.position.edge" @tap="() => {}" />
                            <span>Lemma {{ lemma.number }}{{ lemma.ends.includes(EDGE) ? ', to the edge' : '' }}{{ newLemmas.has(lemma.number) ? ' (new)' : '' }}</span>
                        </li>
                    </ul>
                </details>
            </template>

            <p v-if="sentBack">This card goes back among the cards to learn.</p>
            <p v-if="finished"><button @click="advance">Next</button></p>
        </template>
        <p v-if="preparing" class="preparing">Preparing the exercises...</p>
        <div v-if="solverWork.calls || solverWork.answers" class="solver-bar"
            :class="{ unknown: !solverWork.answers }"
            :style="solverWork.answers ? { width: `${100 * solverWork.answers.done / solverWork.answers.total}%` } : {}" />
    </main>
</template>

<style>
.setting { display: block; margin-top: 0.5em; }
.busy { color: #777; }
/* While the solver works. Hidden for the first 0.3 s, so that quick calls do not flash it. */
.preparing { position: fixed; top: 0.5rem; left: 50%; transform: translateX(-50%); margin: 0; padding: 0.4rem 0.9rem; border-radius: 6px; background: #333; color: white; white-space: nowrap; }
.solver-bar { position: fixed; left: 0; bottom: 0; height: 3px; background: #d0312d; opacity: 0; animation: solver-show 0s 0.3s forwards; }
.solver-bar.unknown { width: 30%; animation: solver-show 0s 0.3s forwards, solver-slide 1.2s linear infinite; }
@keyframes solver-show { to { opacity: 0.6; } }
@keyframes solver-slide { from { left: -30%; } to { left: 100%; } }
.lemmas { margin-top: 1rem; }
.lemmas ul { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.lemmas li { flex-direction: column; align-items: center; width: 9.5rem; border: none; font-size: 0.85rem; }
.lemmas li.new { background: #eaf6e6; border-radius: 6px; }
</style>
