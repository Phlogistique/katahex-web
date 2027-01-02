<script lang="ts">
import type { Card } from './cards.js';

type TaskKind = 'intro' | 'draw' | 'defend' | 'solve' | 'sequence' | 'carrier' | 'stones' | 'cells' | 'kill';
export interface Task {
    card: Card;
    kind: TaskKind;
    /** The item this task reviews; none for an introduction. */
    item?: string;
    intrusion?: number;
    /** For a ladder escape's defence: which of its proof positions it starts from. */
    arrival?: number;
    /** For a `run` card: the ladder drawn for this exercise (see flanks.ts). */
    run?: string;
}
</script>

<script setup lang="ts">
/*
 * One exercise of a session, or a card's introduction. The component lives as long as the
 * exercise is on screen.
 */
import { nextTick, onBeforeMount, ref, shallowRef } from 'vue';
import HexBoard, { type CellLook, diagramLook, fillOf, SHADE, shownLabel } from './HexBoard.vue';
import { CARDS, cardById, goalText, ladderGoal } from './cards.js';
import { call } from './client.js';
import kills from './data/kills.json';
import seeAlso from './data/see-also.json';
import { type CardEngine, defenceSetupOf, drawingMatches, isRoomIn, otherEscape, type Known, LEARN_ALL_MS, type Lemma, markCount, marksOf, type Part, type Setup, setupOf, type Sides } from './engine.js';
import { withRun } from './flanks.js';
import { type Fluency, fluentNow, miss, practise as practisePattern } from './fluency.js';
import { type Hex, hexKey } from './geometry.js';
import { cellsOf, killerOf, type Proof, targetsOf } from './kill.js';
import { nameOf } from './proofLegend.js';
import { BLUE, EDGE, EMPTY, RED } from './solver.js';
import { defenceGrade, gradeOf, type Grade } from './srs.js';
import { positionFromHexboard, positionOf } from './template.js';
import type { Subject } from './worker.js';

const KILLS: Record<string, Proof> = kills;

const { task, introduced, waiting, firstMoves } = defineProps<{
    task: Task;
    introduced: Set<string>;
    /** The card's other defences still to come in the session. */
    waiting: Task[];
    /** The card's defences in the session, one for each of Blue's first moves. */
    firstMoves: number;
    /** The card being learned failed: it goes back among the cards to learn. */
    sentBack: boolean;
}>();
const fluency = defineModel<Record<string, Fluency>>('fluency', { required: true });
const emit = defineEmits<{
    /** The exercise is over; `items` are those it reviewed. */
    graded: [grade: Grade, items: string[]];
    /** Waiting defences that the player need not play any more. */
    settled: [tasks: Task[]];
    next: [];
}>();

const setup: Setup = task.kind === 'defend' ? defenceSetupOf(task.run ? withRun(task.card, task.run) : task.card, task.arrival) : setupOf(task.card, task.arrival);
/** Every card has one: cards.test.ts checks it. */
const note = task.card.note!;
const state = ref(setup.start.slice());
const message = ref('');
/** Under the instruction: what the pattern does. */
const aside = ref('');
const busy = ref(false);
const finished = ref(false);
const rings = ref(new Map<number, string>());
const tints = ref(new Map<number, string>());
const legend = ref<{ colour: string; name: string; card?: Card }[]>([]);
const lastBlue = ref<number>();
/** After a losing answer: how Blue cuts. */
const cut = shallowRef<ReturnType<CardEngine['blueCut']>>(null);
let mistakes = 0;
/** Answers that connected what they had to, but gave up stones that another answer kept. */
let wasteful = 0;
let seconds: number[] = [];
/**
 * A position after Red's answer, while Blue's tries from it are defended: the cells the lines
 * from it have used, Blue's moves in it (`tries`), and those whose lines are not over yet (`open`).
 */
interface Node { state: Uint8Array; parts: Part[]; cells: Set<number>; tries: number; open: number; parent: Node | null }
/** The position whose Blue try the player is answering; null before Red's first answer of a defence. */
let node: Node | null = null;
/** The connections the player's lines proved on this card during the session. */
const lemmas = ref<Lemma[]>([]);
/** Those the last line added. */
const newLemmas = ref(new Set<number>());
/** The other moves Blue could have tried in this defence, each to be defended in turn. */
let branches: { state: Uint8Array; blue: number; node: Node | null }[] = [];
/** A line is over and another of Blue's tries waits for the player: how many. */
const branchWaiting = ref(0);
/** The parts of Red's connection that what the player knows settles: coloured, and Blue does not play there. */
const settled = shallowRef<Part[]>([]);
/** Those of the starting position. */
let firstParts: Part[] = [];
/** Other intrusions the same answer settles, graded with this one. */
let alsoSettled: string[] = [];
/** A defence that branches a lot stops after this many answers. */
const MAX_ANSWERS = 30;
let shownAt = 0;

let fluent = fluentNow(fluency.value, introduced);
const subject = (): Subject => ({
    cardId: task.card.id, known: [...introduced], arrival: task.arrival ?? 0, run: task.run, fluent,
});
/** Also drops the card's waiting first intrusions that Blue no longer plays. */
const setFluency = async (next: Record<string, Fluency>) => {
    fluency.value = next;
    fluent = fluentNow(next, introduced);
    const asked = await call('intrusions', subject());
    emit('settled', waiting.filter(q => q.arrival === task.arrival && !asked.includes(q.intrusion!)));
};

/* Drawing */
const drawHexes = shallowRef<Hex[]>([]);
/**
 * `up`, `down`: a stone marked with an arrow, for the side it is connected to outside the diagram.
 * `in`, `out`: an empty cell where a ladder escape's ladder comes in, or a switchback's goes out.
 */
type Drawn = 'carrier' | 'stone' | 'up' | 'down' | 'in' | 'out';
const isStone = (v?: Drawn) => v === 'stone' || v === 'up' || v === 'down';
const drawing = ref(new Map<string, Drawn>());
const reveal = ref(false);
/** When painting a carrier: what is already on the board, and what to paint. */
const given = shallowRef(new Map<string, CellLook>());
/** Under the instruction of a drawing: what each tap on a cell draws. */
const taps = shallowRef<{ sign?: string; look: 'carrier' | 'stone' | 'gate'; text: string }[]>([]);
/** In the carrier exercise of a ladder escape: the arrows the player marks cells with. */
let gates: ('in' | 'out')[] = [];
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

onBeforeMount(async () => {
    if (task.kind === 'intro') return;
    if (task.kind === 'draw') {
        drawHexes.value = blankBoard(setup);
        message.value = `Draw ${task.card.name}.`;
        taps.value = [{ look: 'carrier', text: 'Tap once, or drag: the empty cells it needs' }, { look: 'stone', text: 'Tap twice: a red stone' }];
    } else if (task.kind === 'carrier') {
        const { position, region, start } = setup;
        const labelOf = (h: Hex) => position.labels.get(hexKey(h));
        const escape = task.card.kind === 'escape';
        const stones = [...position.red.map(h => [h, 'red'] as const), ...position.blue.map(h => [h, 'blue'] as const)];
        // A pivot's empty B, and a ladder creation template's arrowed cells: given, already painted.
        // How far before the escape the ladder arrives is the point of an escape: the player marks its arrows.
        const lettered = escape ? [] : region.hexes.filter((h, i) => start[i] === EMPTY && /^[A-Z→←]$/.test(labelOf(h) ?? ''));
        given.value = new Map<string, CellLook>([
            ...stones.map(([h, fill]): [string, CellLook] => {
                return [hexKey(h), { fill, label: shownLabel(labelOf(h)) }];
            }),
            ...lettered.map((h): [string, CellLook] => [hexKey(h), { fill: position.gates.has(hexKey(h)) ? 'gate' : 'carrier', label: labelOf(h) }]),
        ]);
        const drawnAs = (h: Hex) => !escape ? 'carrier' : labelOf(h) === '→' ? 'in' : labelOf(h) === '←' ? 'out' : 'carrier';
        wanted = new Map(region.hexes.filter((h, i) => start[i] === EMPTY && labelOf(h) !== '*').map(h => [hexKey(h), drawnAs(h)] as const));
        if (escape) gates = [...wanted.values()].includes('out') ? ['in', 'out'] : ['in'];
        const near = new Set(blankBoard(setup).map(hexKey));
        drawHexes.value = [...blankBoard(setup), ...position.red.filter(h => !near.has(hexKey(h)))];
        drawing.value = new Map(lettered.map(h => [hexKey(h), 'carrier']));
        message.value = escape
            ? `Paint the cells this pattern needs, and mark where the ladder comes in${gates.length > 1 ? ' and where it goes out' : ''}.`
            : task.card.kind === 'pivot'
            ? 'Paint the cells this pattern needs: tap or drag.'
            : task.card.kind === 'template'
            ? `Paint the empty cells that ${task.card.name} needs: tap or drag.`
            : 'Paint the cells this ladder stone needs empty, for a ladder going right: tap or drag.';
        if (escape) taps.value = [{ look: 'carrier', text: 'Tap once, or drag: a cell it needs' }, { look: 'gate', sign: '→', text: 'Tap twice: where the ladder comes in' },
            ...gates.length > 1 ? [{ look: 'gate' as const, sign: '←', text: 'Tap three times: where it goes out again' }] : []];
    } else if (task.kind === 'stones') {
        const { position, region, start } = setup;
        const marks = marksOf(position);
        const side = (h: Hex) => marks.up.some(m => hexKey(m) === hexKey(h)) ? 'up' : marks.down.some(m => hexKey(m) === hexKey(h)) ? 'down' : 'stone';
        const arrowed = region.hexes.filter((h, i) => start[i] === EMPTY && /^[→←]$/.test(position.labels.get(hexKey(h)) ?? ''));
        given.value = new Map<string, CellLook>([
            ...position.blue.map((h): [string, CellLook] => [hexKey(h), { fill: 'blue' }]),
            ...arrowed.map((h): [string, CellLook] => [hexKey(h), { fill: position.gates.has(hexKey(h)) ? 'gate' : 'carrier', label: position.labels.get(hexKey(h)) }]),
        ]);
        wanted = new Map(region.hexes.flatMap((h, i) => start[i] === BLUE || position.labels.get(hexKey(h)) === '*' ? []
            : [[hexKey(h), start[i] !== RED ? 'carrier' : side(h)] as const]));
        drawHexes.value = blankBoard(setup);
        drawing.value = new Map([...wanted.keys()].map(k => [k, 'carrier']));
        const [up, down] = glyphs();
        const count = markCount(marks), red = position.red.length;
        const signs = [...marks.up.length ? [up] : [], ...marks.down.length ? [down] : []];
        const marked = count ? `, ${red === 1 ? '' : `${count} of them `}marked ${signs.join(' or ')}` : '';
        message.value = `Place the ${red === 1 ? 'red stone' : `${red} red stones`} of ${task.card.name}${marked}.`;
        taps.value = ['Tap once', 'Tap twice', 'Tap three times'].slice(0, 1 + signs.length)
            .map((tap, k) => ({ look: 'stone', sign: signs[k - 1], text: `${tap}: a red stone${k ? ` marked ${signs[k - 1]}` : ''}` }));
    }
    if (task.kind === 'carrier' || task.kind === 'stones' || task.kind === 'defend') {
        // A ladder's note describes its carrier: the exercise is to recall it.
        aside.value = task.kind === 'defend' && task.card.kind === 'escape' ? `Goal: ${ladderGoal(task.card)}` : task.card.kind === 'template' || task.card.kind === 'run' ? `Goal: ${goalText(task.card, task.arrival)}` : task.card.kind === 'carrier' ? '' : note;
    }
    if (task.kind === 'defend') {
        state.value[task.intrusion!] = BLUE;
        lastBlue.value = task.intrusion;
        const { position } = setup;
        const { ladders } = position;
        const ladder = ladders.length > 1 ? 'both ladders' : ladders.length && `the ladder marked ${ladders[0].arrow}`;
        message.value = `Blue intrudes. Keep Red connected${ladder ? `, or get ${ladder}` : ''}.`;
        showTries();
    } else if (task.kind === 'solve') {
        message.value = note;
    } else if (task.kind === 'sequence') {
        const position = positionFromHexboard(task.card.hexboard);
        const red = new Set(position.red.map(hexKey));
        sequence = [...position.labels]
            .filter(([, label]) => /^\d+$/.test(label))
            .map(([k, label]) => ({ cell: setup.region.index.get(k)!, colour: red.has(k) ? RED : BLUE, label }))
            .sort((a, b) => Number(a.label) - Number(b.label));
        step = 0;
        message.value = note;
        playBlueSteps();
    } else if (task.kind === 'cells') {
        targets.value = new Set(cellsOf(task.card, setup));
        const shaded = [...targets.value].some(i => setup.position.labels.get(hexKey(setup.region.hexes[i])) !== '*');
        const ask = `Find the ${targets.value.size} cells the diagram ${shaded ? 'shades red' : 'marks *'}, then press Check.`;
        // Most written notes already ask ("Find the dead cell").
        const asks = /\bFind\b/.test(note);
        message.value = asks ? note : ask;
        if (!asks) aside.value = note;
    } else if (task.kind === 'kill') {
        killer = killerOf(task.card, setup);
        targets.value = new Set(targetsOf(task.card, setup));
        playBlueKill();
    }
    if (task.kind === 'defend' || task.kind === 'solve') {
        // The instruction shows at once; the board takes no answer until the solver has the card.
        busy.value = true;
        lemmas.value = await call('lemmas', subject());
        if (task.kind === 'defend') showParts(firstParts = await call('settledParts', subject(), setup.start));
        busy.value = false;
    }
    shownAt = performance.now();
    // Solve the position while the player thinks: the solver keeps what it proves, so judging
    // the answer is then quick.
    if (task.kind === 'defend' || task.kind === 'solve') void call('warmUp', subject(), state.value.slice());
});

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

/** `grade` is null for an answer that does not count. */
const finish = (grade: Grade | null) => {
    finished.value = true;
    if (task.kind === 'solve') aside.value = task.card.reason ?? '';
    if (grade !== null) emit('graded', grade, [task.item!, ...alsoSettled]);
};

const average = (list: number[]) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
const finishDefence = () => finish(defenceGrade(mistakes, average(seconds), wasteful > 0));

/** After an answer that also beats other Blue moves, marked ✓. */
const CHECKED = 'This answer would also have worked had Blue played at a ✓. ';
/** The ring of a right answer. */
const RIGHT = '#1a9850';
/** The ring of a cell the player should have marked. */
const MISSED = '#f28e2b';
/** The ring of a wrong answer, or of a cell the player marked and should not have, crossed out. */
const WRONG = '#d73027';
/** Tints for the templates that connect Red: no red or blue, the players' colours, and no green, the colour of the rings around good answers. */
const COLOURS = ['#ff9f45', '#b39ddb', '#ffee58', '#a1887f', '#9e9e9e'];
const TURNED = 'Red turns the ladder back. It now runs to the left, along the red stones, until it meets the stones it came from.';
/** The legend's name for the ladder back of a switchback. */
const LADDER_BACK = 'the ladder back';
/** Whether Blue plays a single line, his hardest moves: in a full run, and in a puzzle with several diagrams, whose lesson is the first move. */
const oneLine = !!task.run || task.kind === 'solve' && task.card.claims.length > 1;
const isRoom = (h: Hex) => isRoomIn(setup, h);
/** The ladder back's cells and their colour, once Red has it. */
const back = ref(new Map<string, string>());
/** By name of a tinted template, its colour in this exercise. */
const colours = new Map<string, string>();
const patternName = (id: string) => id === 'ladder' ? 'the cells the ladder needs, which Blue must not take'
    : id.startsWith('lemma-') ? `your lemma ${id.slice('lemma-'.length)}` : nameOf(id);

const tap = async (h: Hex) => {
    if (busy.value) return;
    const i = setup.region.at(h);
    if (finished.value || branchWaiting.value > 0) {
        explain(h);
        return;
    }
    if (task.kind === 'draw' || task.kind === 'carrier' || task.kind === 'stones') return tapDrawing(h);
    if (isRoom(h)) {
        message.value = 'This is room for a ladder back: the template works without a stone there.';
        return;
    }
    if (i === undefined) return;
    if (task.kind === 'cells') {
        const next = new Set(marked.value);
        if (next.has(i)) next.delete(i);
        else next.add(i);
        marked.value = next;
        return;
    }
    if (state.value[i] !== EMPTY) return;
    if (task.kind === 'sequence') return tapSequence(i);
    if (task.kind === 'kill') return tapKill(i);
    await redMove(i);
};

/** Says why Blue does not play in a cell, if there is a reason. */
const explain = (h: Hex): boolean => {
    const i = setup.region.at(h);
    const why = !busy.value && i !== undefined && state.value[i] === EMPTY && whySkipped(i);
    if (why) message.value = why;
    return !!why;
};

/** Why Blue does not play in a coloured or ✓ cell. */
const whySkipped = (i: number): string | undefined => {
    const part = settled.value.find(p => p.carrier.includes(i));
    if (part) return `${patternName(part.pattern)}: if Blue plays here, ${part.carrier.length === 2 ? 'take the other cell' : 'answer inside these cells'}.`;
    return played.value.get(i) === '✓' ? 'Your last answer would also have worked had Blue played here.' : undefined;
};

/** Red's move in a defence or a puzzle: judged, then answered by Blue unless the line is over. */
const redMove = async (i: number) => {
    const took = elapsed();
    rings.value = new Map();
    played.value = new Map([...played.value].filter(([, label]) => label !== '✓'));
    const before = state.value.slice();
    const after = before.slice();
    after[i] = RED;
    state.value = after;
    busy.value = true;
    message.value = 'Checking...';
    const holds = await call('redWins', subject(), after, BLUE);
    if (holds === undefined) {
        const { wins } = await call('redAnswers', subject(), before);
        busy.value = false;
        wins.forEach(w => rings.value.set(w, RIGHT));
        message.value = 'I could not check this move in time, so it does not count. Proven answers are ringed.';
        finish(null);
        return;
    }
    if (!holds) {
        mistakes++;
        rings.value.set(i, WRONG);
        played.value.set(i, '✗');
        message.value = 'Blue can now cut. Looking for the moves that keep Red connected...';
        const wins = await ringAnswers(before);
        await missPatterns(before, wins);
        const some = wins.length > 0 && await call('holdsSome', subject(), after);
        message.value = !wins.length ? 'Blue can now cut. Red had already lost here.'
            : some ? 'Blue can now cut a stone off. Your answer keeps some stones connected, but every stone of this template has to reach the edge. The moves that keep them all connected are ringed in green.'
            : 'Blue can now cut. The moves that keep Red connected are ringed in green.';
        cut.value = await call('blueCut', subject(), after);
        busy.value = false;
        seconds.push(took);
        finishDefence();
        return;
    }
    seconds.push(took);
    const lesson = (await call('practised', subject(), before, i))?.lesson;
    if (lesson) await setFluency(practisePattern(fluency.value, lesson, gradeOf(0, took, 2)));
    const beaten = await settleTries(before, i);
    const better = await call('betterAnswers', subject(), before, i);
    const inferior = better.length ? null : await call('inferior', subject(), before, i);
    let remark = '';
    if (better.length) {
        remark = 'This works, but the answers ringed in green also keep every stone connected. ';
        rings.value = new Map(better.map(w => [w, RIGHT]));
    } else if (inferior === 'dead') {
        remark = 'This works, but the cell is dead: a stone there can never matter. ';
    } else if (inferior !== null) {
        remark = 'This works, but the cell ringed in green is better: it touches every cell and stone this one touches, and more. ';
        rings.value = new Map([[inferior, RIGHT]]);
    }
    const gaveUp = remark !== '';
    if (gaveUp) wasteful++;
    const cheaper = gaveUp ? null : await call('cheaper', subject(), before, i);
    if (cheaper) {
        const memorise = ([level, hard]: number[]) => !hard ? 'nothing to memorise'
            : `${hard} answer${hard > 1 ? 's' : ''} to memorise${level > 1 ? `, up to ${level} in a row` : ''}`;
        remark = `This works, but ${cheaper.cells.length > 1 ? 'the cells ringed in green are' : 'the cell ringed in green is'} simpler here: after it, ${memorise(cheaper.best)}; after yours, ${memorise(cheaper.yours)}. `;
        rings.value = new Map(cheaper.cells.map(c => [c, RIGHT]));
    }
    if (beaten) remark += CHECKED;
    const known = await call('knownStatus', subject(), after);
    const { chain, fork, split } = known;
    if (chain || fork || split) {
        const { cells, text } = showConnection(known);
        const settles = lastBlue.value !== undefined && !gaveUp && settleOthers(after, cells);
        message.value = remark + (settles && !beaten ? CHECKED : '') + text;
        settled.value = [];
        await closeLine(after, cells);
        await lineOver();
        return;
    }
    const made = await call('completed', subject(), before, i);
    if (made.length) {
        remark += `Completed: ${[...new Set(made.map(m => patternName(m.pattern)))].join(', ')}. `;
    }
    const parts = await call('settledParts', subject(), after);
    showParts(parts);
    const open = known.mustplay.filter(c => !parts.some(part => part.carrier.includes(c)));
    const easy = known.mustplay.length > 0 && !open.length;
    const turned = easy && ladderBack().length > 0 && toEdge(parts.map(part => part.carrier));
    if (easy && (!setup.room || turned)) {
        if (turned) tint([...parts.map(tintOf), { cells: [], name: LADDER_BACK }]);
        message.value = remark + (turned ? TURNED : 'Connected: outside the coloured cells, wherever Blue plays, one of your easy answers connects at once.');
        await closeLine(after, [...parts.flatMap(part => part.carrier), ...await call('threatCover', subject(), after)]);
        await lineOver();
        return;
    }
    // A switchback's line goes on until Red has turned the ladder: Blue plays his best move.
    const rest = [...after.keys()].filter(c => after[c] === EMPTY && !parts.some(part => part.carrier.includes(c)));
    await blueIntrudes(after, i, easy ? rest : open, parts, `${remark}Blue intrudes again.`, oneLine || easy);
};

/** Rings Red's winning answers, but dead and dominated ones, which would be marked down too; returns every winning answer. */
const ringAnswers = async (before: Uint8Array) => {
    const { wins } = await call('redAnswers', subject(), before);
    for (const w of wins) if (await call('inferior', subject(), before, w) === null) rings.value.set(w, RIGHT);
    return wins;
};

/** After a failure: the patterns that the winning answers which connect at once need stop being fluent. */
const missPatterns = async (before: Uint8Array, wins: number[]) => {
    const needed: string[] = [];
    for (const w of wins) {
        const p = await call('practised', subject(), before, w);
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

interface Tint { cells: number[]; name: string; card?: Card }

/** Colours the templates and threats that connect Red, named in the legend; returns them. */
const tintParts = (known: Known): Tint[] => {
    const part = (pattern: string, cells: number[]): Tint => ({ cells, name: patternName(pattern), card: cardById.get(pattern) });
    const partsOf = (k: Known): Tint[] => k.chain
        ? k.chain.links.flatMap(({ pattern, carrier, creation, creationCarrier }) => !creation ? [part(pattern, carrier)]
            : [part(creation, creationCarrier!), part(pattern, carrier.filter(i => !creationCarrier!.includes(i)))])
        : k.fork ? [{ cells: k.fork.flatMap(t => [t.move, ...t.chain.carrier]), name: 'each ★ connects Red at once' }]
        : k.split!.flatMap(partsOf);
    const parts = partsOf(known);
    if (ladderBack().length && toEdge(parts.map(part => part.cells))) parts.splice(0, parts.length, ...parts.filter(part => part.name !== patternName('ladder')), { cells: [], name: LADDER_BACK });
    // The parts settled earlier stay on the board, except those the connection goes through.
    const used = new Set(parts.flatMap(part => part.cells));
    tint([...parts, ...settled.value.filter(part => !part.carrier.some(c => used.has(c))).map(tintOf)]);
    return parts;
};

/**
 * In a switchback, the empty cells that Red's ladder back runs along, once Red has turned it: its
 * first stone is two rows above the ladder, whose stones reach under the cells to its left.
 */
const ladderBack = (): Hex[] => {
    if (!setup.room) return [];
    const ladder = setup.position.terminals[0], top = ladder.r + 2;
    const column = (h: Hex) => h.c + h.r;
    const at = (x: number, r: number) => setup.region.at({ c: x - r, r });
    const colourAt = (x: number, r: number) => { const i = at(x, r); return i === undefined ? EMPTY : state.value[i]; };
    const head = headOf(top);
    for (let x = column(ladder); x <= head - 2; x++) if (colourAt(x, ladder.r) !== RED) return [];
    if (head === Infinity || [top, top - 1].some(r => colourAt(head - 1, r) === BLUE && !isRoom({ c: head - 1 - r, r }))) return [];
    return setup.position.hexes.filter(h => h.r > ladder.r && h.r <= top && column(h) < head);
};

/** The column of Red's leftmost stone on a row. */
const headOf = (row: number) => Math.min(...setup.region.hexes.filter((h, i) => h.r === row && state.value[i] === RED).map(h => h.c + h.r));

/** Whether the stone that the ladder back starts from reaches the edge through red stones and these parts, given by their cells. */
const toEdge = (parts: number[][]): boolean => {
    const { hexes, nbrs } = setup.region, top = setup.position.terminals[0].r + 2, head = headOf(top);
    const seen = new Set([setup.region.at({ c: head - top, r: top })!]);
    for (const i of seen) {
        if (hexes[i].r === 1) return true;
        for (const j of nbrs[i]) {
            if (state.value[j] === RED) seen.add(j);
            else parts.filter(cells => cells.includes(j)).flat().forEach(c => seen.add(c));
        }
    }
    return false;
};

/** Colours these cells and names them in the legend. A template keeps its colour during the exercise. */
const tint = (parts: Tint[]) => {
    const shown = new Map(parts.map(part => [part.name, part]));
    for (const name of shown.keys()) {
        if (colours.has(name)) continue;
        const taken = new Set(colours.values()), here = new Set([...shown.keys()].map(other => colours.get(other)));
        colours.set(name, COLOURS.find(c => !taken.has(c)) ?? COLOURS.find(c => !here.has(c)) ?? COLOURS[0]);
    }
    tints.value = new Map(parts.flatMap(part => part.cells.map(c => [c, colours.get(part.name)!] as const)));
    back.value = new Map(shown.has(LADDER_BACK) ? ladderBack().map(h => [hexKey(h), colours.get(LADDER_BACK)!]) : []);
    legend.value = [...shown.values()].map(({ name, card }) => ({ colour: colours.get(name)!, name, card }));
};

const tintOf = ({ pattern, carrier }: Part): Tint => ({ cells: carrier, name: patternName(pattern), card: cardById.get(pattern) });

const showParts = (parts: Part[]) => {
    settled.value = parts;
    tint(parts.map(tintOf));
};

/** Colours the templates and threats that connect Red; returns their cells and what to say. */
const showConnection = (known: Known): { cells: number[]; text: string } => {
    const forksOf = (k: Known): { move: number }[] => k.fork ?? k.split?.flatMap(forksOf) ?? [];
    const parts = tintParts(known);
    forksOf(known).forEach(t => played.value.set(t.move, '★'));
    const text = known.split ? 'Connected in two parts that do not overlap: wherever Blue attacks, Red answers in the same part.'
        : known.fork ? 'A fork: each ★ connects Red at once with patterns you use fluently, and no Blue move stops them all.'
        : parts.some(part => part.name === LADDER_BACK) ? TURNED
        : parts.some(part => part.name === patternName('ladder')) ? 'Red has the ladder, joined by what you know.'
        : parts.length ? 'Connected by templates and lemmas you know.' : 'Connected.';
    return { cells: parts.flatMap(part => part.cells), text };
};

/**
 * Blue's move after Red's `last`, its other tries kept for later. With `oneLine`, Blue has no other
 * tries, so the line proves no lemma. `parts`: the settled parts, already shown.
 */
const blueIntrudes = async (after: Uint8Array, last: number, mustplay: number[], parts: Part[], text: string, hardestOnly: boolean) => {
    const [b, ...others] = hardestOnly ? [await call('hardest', subject(), after, mustplay, last)] : await call('blueMoves', subject(), after, mustplay);
    // Blue's tries cover the cells every easy answer needs; elsewhere, one of the threats stays.
    const cover = await call('threatCover', subject(), after);
    if (!oneLine) node = { state: after, parts, cells: new Set([...cover, ...parts.flatMap(part => part.carrier)]), tries: 1 + others.length, open: 1 + others.length, parent: node };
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
    if (task.kind !== 'defend' || task.run) return;
    const path: Node[] = [];
    for (let n = node; n; n = n.parent) path.unshift(n);
    tries.value = [
        { done: firstMoves - 1 - waiting.length, waiting: waiting.length },
        ...path.map(n => {
            const waiting = branches.filter(b => b.node === n).length;
            return { done: n.tries - 1 - waiting, waiting };
        }),
    ];
};
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** A line is over: next comes another of Blue's tries, or the end. */
const lineOver = async () => {
    // Only now: until the lemmas are found, a tap would play a Red move with no Blue move before it.
    busy.value = false;
    if (seconds.length < MAX_ANSWERS && branches.length) {
        branchWaiting.value = branches.length;
        return;
    }
    const left = branches.length;
    if (left) {
        message.value += ` The exercise stops here, after ${seconds.length} answers: Blue had ${left} more move${left > 1 ? 's' : ''} to try.`;
        showTries();
    }
    finishDefence();
};

/**
 * A line is over at `end`, connected with `cells`. Every position on the way to it used them. A position whose tries are all over is proven with the
 * cells its lines used: it becomes lemmas (see `learn` in engine.ts), if Blue has a move left on this card that they could settle.
 */
const closeLine = async (end: Uint8Array, cells: number[]) => {
    // `waiting` no longer holds the defences this answer settled.
    await nextTick();
    if (!waiting.length && (!branches.length || seconds.length >= MAX_ANSWERS)) return;
    for (let n = node; n; n = n.parent) {
        cells.forEach(c => n!.cells.add(c));
        end.forEach((c, i) => c !== n!.state[i] && n!.cells.add(i));
    }
    const learnt: Lemma[] = [], stop = performance.now() + LEARN_ALL_MS;
    for (let n = node; n && --n.open === 0; n = n.parent) learnt.push(...await call('learn', subject(), n.state, [...n.cells], stop - performance.now()));
    if (!learnt.length) return;
    // A lemma found higher up the line replaces those that are steps of it.
    lemmas.value = await call('lemmas', subject());
    const found = learnt.filter(l => lemmas.value.some(k => k.number === l.number));
    newLemmas.value = new Set(found.map(l => l.number));
    message.value += ` Your lines proved ${found.length > 1 ? 'new lemmas' : 'a new lemma'}: ${found.map(l => l.number).join(', ')} (below).`;
};

/**
 * After an answer that connects with known templates: had Blue intruded anywhere else outside
 * their carriers, the same answer would work. Those cells get a ✓, if they have no colour; after the first
 * answer, the intrusions waiting in the queue are settled with this one. Returns whether it marked any.
 */
const settleOthers = (after: Uint8Array, carrier: number[]): boolean => {
    const used = new Set(carrier);
    const free = [...after.keys()].filter(i => after[i] === EMPTY && !used.has(i));
    if (!free.length) return false;
    const marks = free.filter(i => !tints.value.has(i) && !back.value.has(hexKey(setup.region.hexes[i])));
    marks.forEach(i => played.value.set(i, '✓'));
    if (seconds.length === 1) {
        const settled = waiting.filter(q => free.includes(q.intrusion!));
        alsoSettled = settled.map(q => q.item!);
        emit('settled', settled);
    }
    return marks.length > 0;
};

/** Blue's other tries from the same position that this answer also beats: dropped, and marked ✓. Those the solver has no time to judge stay. */
const settleTries = async (before: Uint8Array, i: number): Promise<number> => {
    if (lastBlue.value === undefined) return 0;
    const parent = (s: Uint8Array, blue: number) => s.map((c, j) => j === blue ? EMPTY : c).join();
    const here = parent(before, lastBlue.value);
    const tries = branches.filter(b => parent(b.state, b.blue) === here && b.state[i] === EMPTY);
    let beaten = 0;
    const end = performance.now() + 2000;
    for (const b of tries) {
        const answered = b.state.slice();
        answered[i] = RED;
        if (await call('redWinsWithin', subject(), answered, BLUE, end - performance.now()) !== true) continue;
        branches = branches.filter(other => other !== b);
        if (b.node) b.node.open--;
        played.value.set(b.blue, '✓');
        beaten++;
    }
    return beaten;
};

/** Back to where Blue had a choice: Blue tries the latest move not yet defended. */
const nextBranch = () => {
    const { state: branch, blue, node: from } = branches.pop()!;
    node = from;
    state.value = branch;
    lastBlue.value = blue;
    tints.value = new Map();
    showParts(from?.parts ?? firstParts);
    played.value = new Map([...played.value].filter(([, label]) => label !== '✓' && label !== '★'));
    branchWaiting.value = 0;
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
    const kind = task.kind;
    const marks = marksOf(setup.position);
    // On the stones exercise, only the carrier's cells can change, between carrier and stone.
    if (current === undefined) { if (kind !== 'stones') next.set(k, 'carrier'); }
    else if (kind === 'carrier') {
        const then = gates[current === 'carrier' ? 0 : gates.indexOf(current as 'in' | 'out') + 1];
        if (then) next.set(k, then);
        else next.delete(k);
    } else if (current === 'carrier') next.set(k, 'stone');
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
    const stones = task.kind === 'stones';
    const ink: Drawn = stones ? 'stone' : 'carrier', ground = stones ? 'carrier' : undefined;
    const inked = (v?: Drawn) => stones ? isStone(v) : v === 'carrier';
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
    if (busy.value) return;
    const took = elapsed();
    const cells = [...drawing.value];
    const parse = (k: string): Hex => { const [c, r] = k.split(',').map(Number); return { c, r }; };
    const { position } = setup;
    const stones = task.kind === 'carrier' ? position.red : cells.filter(([, v]) => isStone(v)).map(([k]) => parse(k));
    const carrier = cells.filter(([, v]) => !isStone(v)).map(([k]) => parse(k));
    // Only the stones exercise asks for marks; elsewhere the stones are given with theirs, or the template has none.
    const side = (s: Drawn) => cells.filter(([, v]) => v === s).map(([k]) => parse(k));
    const marks = task.kind === 'stones' ? { up: side('up'), down: side('down') } : undefined;
    const escape = task.kind === 'stones' && task.card.kind === 'escape' ? otherEscape(task.card, stones, carrier) : undefined;
    if (escape) {
        message.value = `That is ${escape.name}, a valid escape too, but not ${task.card.name}. Try again.`;
        return;
    }
    if (task.kind === 'carrier' && gates.length) {
        const entry = side('in');
        const own = [...wanted].filter(([, v]) => v === 'in').map(([k]) => parse(k));
        const later = entry.length === own.length ? entry[0].c + entry[0].r - own[0].c - own[0].r : 0;
        busy.value = true;
        const wins = later > 0 && await call('drawnEscapeWins', task.card.id, carrier, entry);
        busy.value = false;
        if (wins) {
            message.value = `That is a valid escape too, but in ${task.card.name} the ladder comes in ${later} column${later > 1 ? 's' : ''} further left. Try again.`;
            return;
        }
    }
    if (task.kind !== 'draw' && task.card.kind !== 'template') return checkCarrier(took);
    if (drawingMatches(task.card, stones, carrier, true, marks)) {
        message.value = 'Correct.';
        finish(gradeOf(0, took, setup.position.region.length));
        return;
    }
    const other = await otherTemplate(task.card, stones, carrier, marks ?? (task.kind === 'carrier' ? position : { up: [], down: [] }));
    if (other) message.value = `${other} Try again.`;
    else if (task.kind !== 'draw') checkCarrier(took);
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
        return other.kind === 'template' && position.edge === setup.position.edge && !markCount(marksOf(position)) && !position.ladders.length;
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
    const marksDiffer = (k: string) => drawing.value.has(k) && isStone(wanted.get(k)) === isStone(drawing.value.get(k));
    if (missing.length && !extra.length && missing.every(marksDiffer)) {
        drawRings.value = new Map(missing.map(k => [k, MISSED]));
        message.value = 'Right cells, but those ringed in orange need another mark: tap one to change its mark, then Check again.';
        return;
    }
    drawRings.value = new Map([...missing.map(k => [k, MISSED] as const), ...extra.map(k => [k, WRONG] as const)]);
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
    if (task.kind === 'carrier' || task.kind === 'stones') drawing.value = new Map(wanted);
    if (task.kind === 'cells') rings.value = new Map([...targets.value].map(i => [i, RIGHT]));
    message.value = task.kind === 'cells' ? `Here they are, ringed in green.${reason()}` : 'Here it is:';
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
        rings.value = new Map([[expected.cell, RIGHT], [i, WRONG]]);
        message.value = `Not this one: Red plays ${expected.label} at the cell ringed in green. Go on from there.`;
    } else {
        rings.value = new Map();
        message.value = note;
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
    const proof = KILLS[task.card.id];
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
    const outside = targetsOf(task.card, setup, 'space').length > 0;
    message.value = `Blue plays into the shaded cells. Answer ${outside ? '' : 'inside them '}so that Blue's stone is dead.`;
    shownAt = performance.now();
};

const tapKill = (i: number) => {
    const before = state.value.slice();
    before[lastBlue.value!] = EMPTY;
    const answers = KILLS[task.card.id][killer.keyOf(before)][killer.nameOf(lastBlue.value!)];
    if (!answers.includes(killer.nameOf(i))) {
        rings.value = new Map([...answers.filter(a => a !== '-').map(a => [killer.cellOf(a), RIGHT] as const), [i, WRONG]]);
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

/** Why the cells of a cells card are its answer. */
const reason = () => task.card.reason ? ` ${task.card.reason}` : killerOf(task.card, setup).isDead()
    ? ' Blue stones there would connect nothing new: around each group of them, any two cells that are not red already touch each other, or the same blue stones.'
    : '';

const checkCells = () => {
    const took = elapsed();
    const found = [...targets.value].filter(i => marked.value.has(i));
    const extra = [...marked.value].filter(i => !targets.value.has(i));
    const right = found.length === targets.value.size && !extra.length;
    rings.value = new Map([
        ...[...targets.value].map(i => [i, marked.value.has(i) ? RIGHT : MISSED] as const),
        ...extra.map(i => [i, WRONG] as const),
    ]);
    const missed = targets.value.size - found.length;
    const parts = [
        `you found ${found.length} of the ${targets.value.size} cells${found.length ? ' (ringed in green)' : ''}`,
        missed && `missed ${missed} (orange)`,
        extra.length && `marked ${extra.length} wrong (red)`,
    ];
    message.value = `${right ? 'Correct.' : `Not quite: ${parts.filter(Boolean).join(', ')}.`}${reason()}`;
    finish(right ? gradeOf(0, took, 2 * targets.value.size) : 1);
};

/* ---- How cells look ---- */

const lookPlay = (h: Hex): CellLook => {
    const k = hexKey(h);
    const i = setup.region.at(h);
    const label = shownLabel(setup.position.labels.get(k));
    // Room for a ladder back is empty on the board, even where the solver gives it to Blue.
    if (isRoom(h)) return { fill: 'gate', tint: back.value.get(k) };
    if (i === undefined) {
        const off = setup.position.red.some(r => hexKey(r) === k) ? 'red' : setup.position.blue.some(b => hexKey(b) === k) ? 'blue' : 'off';
        return { fill: off, label };
    }
    // An arrow goes once a stone takes its cell.
    const gate = setup.position.gates.has(k), open = state.value[i] === EMPTY;
    const look: CellLook = {
        fill: open && gate ? 'gate' : fillOf(state.value[i]),
        label: played.value.get(i) ?? (gate && !open ? undefined : label),
        ring: rings.value.get(i),
        tint: back.value.get(k) ?? tints.value.get(i) ?? (task.kind === 'kill' && targets.value.has(i) ? SHADE : undefined),
    };
    if (task.kind === 'cells' && marked.value.has(i) && !finished.value) look.ring = '#333';
    if (task.kind === 'defend' || task.kind === 'solve' || task.kind === 'kill') {
        if (i === lastBlue.value && !look.ring) look.label = '•';
    }
    return look;
};

const lookCut = (h: Hex): CellLook => {
    const look = { ...lookPlay(h), ring: undefined };
    const i = setup.region.at(h);
    if (i === undefined) return look;
    const move = cut.value!.moves.indexOf(i), pair = cut.value!.pairs.findIndex(cells => cells.includes(i));
    if (move >= 0) return { ...look, fill: move % 2 ? 'red' : 'blue', label: `${move + 1}` };
    return pair < 0 ? look : { ...look, label: String.fromCharCode(97 + pair), tint: COLOURS[1] };
};

const lookDraw = (h: Hex): CellLook => {
    const k = hexKey(h);
    const v = drawing.value.get(k);
    const fill = isStone(v) ? 'red' : v === 'in' || v === 'out' ? 'gate' : v ?? 'plain';
    const stone = given.value.get(k);
    const [up, down] = glyphs();
    const label = v === 'up' ? up : v === 'down' ? down : v === 'stone' ? undefined : v === 'in' ? '→' : v === 'out' ? '←' : stone?.label;
    const ring = drawRings.value.get(k);
    return { ...stone, fill: fixed(k) ? stone!.fill : fill, label: ring === WRONG ? '×' : label, ring };
};

/** The arrows the player marks the two sides with: the diagram's own. */
const glyphs = () => {
    const { up, down, labels } = setup.position;
    return [labels.get(hexKey(up[0] ?? { c: 0, r: 0 })) ?? '↑', labels.get(hexKey(down[0] ?? { c: 0, r: 0 })) ?? '↓'];
};

/** A lemma's stones, those it joins ringed, and its carrier: alone, or on the whole board if it holds there only. */
const lemmaHexes = (lemma: Lemma) => lemma.goal ? setup.position.hexes : [...lemma.stones, ...lemma.carrier].map(i => setup.region.hexes[i]);
const lookLemma = (lemma: Lemma, h: Hex): CellLook => {
    const i = setup.region.at(h) ?? -1;
    return {
        fill: lemma.stones.includes(i) ? 'red' : lemma.carrier.includes(i) ? 'carrier' : 'off',
        ring: i >= 0 && lemma.ends.includes(i) ? '#222' : undefined,
        label: lemma.goal && shownLabel(setup.position.labels.get(hexKey(h))),
    };
};

/** In an introduction: another card shown below it, from its "See also". */
const peek = shallowRef<{ card: Card; setup: Setup }>();
const SEE_ALSO: Record<string, string[]> = seeAlso;

const siteOf = (url: string) => new URL(url).host.replace(/^www\./, '');

/** What the colours of a diagram mean. */
const diagramKey = (s: Setup) => [
    task.card.kind !== 'cells' && 'Beige: the pattern\'s empty cells (a template\'s carrier).',
    s.position.hexes.map(diagramLook(s.position)).some(look => look.fill === 'off') && 'Grey: cells outside the pattern, which Blue may own.',
    s.position.gates.size > 0 && 'Light grey with an arrow: where a ladder comes in or goes out. These cells are the ladder\'s, and have to be empty too.',
    s.position.edge && 'Red band: Red\'s edge.',
].filter(Boolean).join(' ');
</script>

<template>
    <template v-if="task.kind === 'intro'">
        <HexBoard :hexes="setup.position.hexes" :look="diagramLook(setup.position)" :edge="setup.position.edge" :sides="setup.position.sides" />
        <p>{{ task.card.note }}</p>
        <p v-if="task.card.kind === 'puzzle' && task.card.reason">{{ task.card.reason }}</p>
        <p v-if="diagramKey(setup)" class="small">{{ diagramKey(setup) }}</p>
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
            <HexBoard :hexes="peek.setup.position.hexes" :look="diagramLook(peek.setup.position)" :edge="peek.setup.position.edge" :sides="peek.setup.position.sides" />
            <p class="small">{{ peek.card.name }}: {{ peek.card.note }}</p>
        </template>
        <p v-if="task.card.source"><a :href="task.card.source" target="_blank">Read about it on {{ siteOf(task.card.source) }}</a></p>
        <button @click="$emit('next')">Start</button>
    </template>

    <template v-else-if="task.kind === 'draw' || task.kind === 'carrier' || task.kind === 'stones'">
        <HexBoard :hexes="drawHexes" :look="lookDraw" :edge="setup.position.edge" paint @tap="tap" @paint="paintDrawing" />
        <p>{{ message }}</p>
        <ul v-if="!finished" class="legend">
            <li v-for="{ sign, look, text } in taps" :key="text">
                <span class="swatch" :class="look">{{ sign }}</span>{{ text }}
            </li>
        </ul>
        <p v-if="aside" class="small">{{ aside }}</p>
        <HexBoard v-if="reveal && task.kind === 'draw'" :hexes="setup.position.hexes" :look="diagramLook(setup.position)" :edge="setup.position.edge" />
        <p v-if="!finished">
            <button :disabled="busy" @click="checkDrawing">Check</button>
            <button class="secondary" :disabled="busy" @click="giveUp">Show me</button>
        </p>
    </template>

    <template v-else>
        <HexBoard :hexes="setup.position.hexes" :look="lookPlay" :edge="setup.position.edge" :sides="setup.position.sides" :hold="explain" @tap="tap" />
        <p :class="{ busy }">{{ message }}</p>
        <template v-if="cut">
            <p>After your move, Blue cuts like this:</p>
            <HexBoard :hexes="setup.position.hexes" :look="lookCut" :edge="setup.position.edge" :sides="setup.position.sides" />
            <p class="small">
                <template v-if="cut.pairs.length">If Red takes one of two cells with the same letter, Blue takes the other.</template>
                The cells outside the diagram count as Blue's.
            </p>
        </template>
        <p v-if="aside" class="small">{{ aside }}</p>
        <div v-if="tries.length" class="tries">
            <div v-for="(row, k) in tries" :key="k">
                <span class="depth">{{ ordinal(k + 1) }} Blue move</span>
                <span v-for="i in row.done" :key="'done' + i" class="dot done" /><span class="dot now" /><span v-for="i in row.waiting" :key="'waiting' + i" class="dot" />
            </div>
            <p class="small">● defended, ◉ this line, ○ waiting</p>
        </div>
        <p v-if="settled.length && !finished" class="small">Blue no longer plays in the coloured cells: what you know settles them. Hold one to see how.</p>
        <ul v-if="legend.length" class="legend">
            <li v-for="entry in legend" :key="entry.name + entry.colour">
                <span class="swatch" :style="{ background: entry.colour }" />
                <button v-if="entry.card" class="link" @click="peek = { card: entry.card, setup: setupOf(entry.card) }">{{ entry.name }}</button>
                <template v-else>{{ entry.name }}</template>
            </li>
        </ul>
        <template v-if="peek && legend.some(entry => entry.card === peek!.card)">
            <HexBoard :hexes="peek.setup.position.hexes" :look="diagramLook(peek.setup.position)" :edge="peek.setup.position.edge" :sides="peek.setup.position.sides" />
            <p class="small">{{ peek.card.name }}: {{ peek.card.note }}</p>
        </template>
        <p v-if="task.kind === 'cells' && !finished">
            <button @click="checkCells">Check</button>
            <button class="secondary" @click="giveUp">Show me</button>
        </p>
        <p v-if="branchWaiting"><button @click="nextBranch">Blue tries another move ({{ branchWaiting }} waiting)</button></p>
        <p v-if="(task.kind === 'defend' || task.kind === 'solve') && !finished && !branchWaiting && !busy">
            <button class="secondary" @click="showAnswers">Show me</button>
        </p>
        <details v-if="lemmas.length" class="lemmas" :open="newLemmas.size > 0">
            <summary>Lemmas your lines proved on this card ({{ lemmas.length }})</summary>
            <p class="small">Each lemma joins the ringed stones{{ setup.position.edge ? ', or a ringed stone and the edge,' : '' }}
                with its empty cells, wherever it fits on the board, turned or mirrored{{ lemmas.some(lemma => lemma.goal) ? ', except those marked "on this spot": they reach the goal one way or another, and only there' : '' }}. A line ends once your templates and lemmas connect Red.</p>
            <ul>
                <li v-for="lemma in lemmas" :key="lemma.number" :class="{ new: newLemmas.has(lemma.number), whole: lemma.goal }">
                    <HexBoard :hexes="lemmaHexes(lemma)" :look="h => lookLemma(lemma, h)" :edge="setup.position.edge" />
                    <span>Lemma {{ lemma.number }}{{ lemma.goal ? ', on this spot' : lemma.ends.includes(EDGE) ? ', to the edge' : '' }}{{ newLemmas.has(lemma.number) ? ' (new)' : '' }}</span>
                </li>
            </ul>
        </details>
    </template>

    <p v-if="sentBack">This card goes back among the cards to learn.</p>
    <p v-if="finished"><button @click="$emit('next')">Next</button></p>
</template>

<style>
.busy { color: #777; }
.swatch.carrier, .swatch.stone, .swatch.gate { flex: none; width: 1.4rem; height: 1.4rem; text-align: center; line-height: 1.4rem; background: #e2c48c; }
.swatch.gate { background: #cfcfcf; }
.swatch.stone { border-radius: 50%; background: #d0312d; color: white; }
.lemmas { margin-top: 1rem; }
.lemmas ul { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.lemmas li { flex-direction: column; align-items: center; width: 9.5rem; border: none; font-size: 0.85rem; }
.lemmas li.whole { width: 19.6rem; }
.lemmas li.new { background: #eaf6e6; border-radius: 6px; }
</style>
