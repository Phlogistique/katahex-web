<script lang="ts">
import { type Hex, hexKey, type Side } from './geometry.js';
import { BLUE, RED } from './solver.js';
import type { Position } from './template.js';

export interface CellLook {
    /** Fill: in the template (carrier), outside it (off), where a ladder comes in or goes out (gate), or a stone. */
    fill: 'carrier' | 'off' | 'gate' | 'red' | 'blue' | 'plain';
    label?: string;
    /** A ring around the cell, for answers and highlights. */
    ring?: string;
    /** A tint over the cell, for showing which template a cell belongs to. */
    tint?: string;
}

/** A diagram's red shading. */
export const SHADE = '#f4a3a3';

export const fillOf = (colour: number) => colour === RED ? 'red' : colour === BLUE ? 'blue' : 'carrier';

/** The labels a board shows of a diagram's: arrows and capital letters, which name stones and cells. */
export const shownLabel = (label?: string) => label && /^[A-Z↑↗↘↓↙↖→←]$/.test(label) ? label : undefined;

/** A diagram as HexWiki draws it, but its move numbers, and with `shaded` its red shading. */
export const diagramLook = (position: Position, shaded = true) => {
    const region = new Set(position.region.map(hexKey));
    const red = new Set(position.red.map(hexKey));
    const blue = new Set(position.blue.map(hexKey));
    return (h: Hex): CellLook => {
        const k = hexKey(h);
        const label = position.labels.get(k);
        return {
            fill: red.has(k) ? 'red' : blue.has(k) ? 'blue' : position.gates.has(k) ? 'gate' : region.has(k) ? 'carrier' : 'off',
            label: label && !/^\d+$/.test(label) ? label : undefined,
            tint: shaded && !position.gates.has(k) && position.shades.get(k) === 'red' ? SHADE : undefined,
        };
    };
};
</script>

<script setup lang="ts">
/*
 * An SVG board of the trainer's cells, Red's edge at the bottom, and the diagram's other edges if
 * given. The parent says how each cell looks; the board reports taps, and with `paint`, the cells
 * a drag passes over.
 */
import { computed } from 'vue';

const props = defineProps<{
    hexes: Hex[];
    look: (h: Hex) => CellLook;
    edge: boolean;
    sides?: { side: Side; hexes: Hex[] }[];
    paint?: boolean;
    /** Called when a cell is held: true if that had a meaning, so that letting go is no tap. */
    hold?: (h: Hex) => boolean;
    /** Pixels per unit of the drawing at most: boards drawn at one scale show their cells at one size. */
    scale?: number;
}>();

const emit = defineEmits<{ tap: [h: Hex]; paint: [h: Hex] }>();

const SIZE = 20;
const W = Math.sqrt(3) * SIZE;
const centre = (h: Hex) => ({ x: (h.c + h.r / 2) * W, y: -h.r * 1.5 * SIZE });

const corners = (x: number, y: number, size = SIZE) => Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 180 * (60 * i - 30);
    return `${(x + size * Math.cos(angle)).toFixed(2)},${(y + size * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

const cells = computed(() => props.hexes.map(h => ({ h, key: hexKey(h), ...centre(h), look: props.look(h) })));

/** The cells the drag in progress has passed over. */
let stroke: Set<string> | null = null;

/** How long a press must last to be a hold, in milliseconds. */
const HOLD = 450;
let holding: ReturnType<typeof setTimeout> | undefined;
let held = false;

const press = (h: Hex) => {
    held = false;
    if (!props.paint) {
        clearTimeout(holding);
        holding = setTimeout(() => { held = props.hold?.(h) ?? false; }, HOLD);
        return;
    }
    stroke = new Set([hexKey(h)]);
    emit('tap', h);
};

const drag = (event: PointerEvent) => {
    if (!stroke) return;
    // A touch keeps sending its events to the cell it started on: ask what is under it.
    const key = (document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-cell]') as SVGElement | null)?.dataset.cell;
    const cell = cells.value.find(c => c.key === key);
    if (!cell || stroke.has(cell.key)) return;
    stroke.add(cell.key);
    emit('paint', cell.h);
};

const end = () => {
    clearTimeout(holding);
    stroke = null;
};

type Point = { x: number; y: number };

/** For each side, the direction out of the board. */
const ANGLES: Record<Side, number> = { top: -90, left: 150, right: -30 };

/** An edge as a band along `on`, a row of cells, on their outer side: `angle` points out of the board. */
const band = (on: Point[], angle: number, colour: string) => {
    const a = angle * Math.PI / 180;
    const n = { x: Math.cos(a), y: Math.sin(a) }, t = { x: -n.y, y: n.x };
    const along = on.map(c => c.x * t.x + c.y * t.y);
    const out = on[0].x * n.x + on[0].y * n.y + SIZE * 1.15;
    const at = (s: number) => ({ x: out * n.x + s * t.x, y: out * n.y + s * t.y });
    return { from: at(Math.min(...along) - W / 2), to: at(Math.max(...along) + W / 2), colour };
};

type Band = ReturnType<typeof band>;
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

/** Two bands that meet at a corner of the board: each runs on to where the other's line crosses it. */
const join = (a: Band, b: Band) => {
    const d = { x: a.to.x - a.from.x, y: a.to.y - a.from.y }, e = { x: b.to.x - b.from.x, y: b.to.y - b.from.y };
    const det = d.x * e.y - d.y * e.x;
    if (Math.abs(det) < 1e-6) return;
    const u = ((b.from.x - a.from.x) * e.y - (b.from.y - a.from.y) * e.x) / det;
    const p = { x: a.from.x + u * d.x, y: a.from.y + u * d.y };
    const ends = [a, b].map(x => distance(x.from, p) < distance(x.to, p) ? 'from' as const : 'to' as const);
    if (distance(a[ends[0]], p) < 2 * SIZE && distance(b[ends[1]], p) < 2 * SIZE) {
        a[ends[0]] = p;
        b[ends[1]] = p;
    }
};

/** The edges: Red's under the bottom row, and the diagram's other sides, Red's in red and Blue's in blue. */
const bands = computed(() => {
    const bottom = cells.value.filter(c => c.h.r === 1);
    const list = [
        ...props.edge && bottom.length ? [band(bottom, 90, '#d0312d')] : [],
        ...(props.sides ?? []).map(({ side, hexes }) => band(hexes.map(centre), ANGLES[side], side === 'top' ? '#d0312d' : '#2f6fd1')),
    ];
    list.forEach((a, k) => list.slice(k + 1).forEach(b => join(a, b)));
    return list;
});

const box = computed(() => {
    const pad = SIZE * 1.2, margin = 4;
    const points = [...cells.value.flatMap(c => [{ x: c.x - pad, y: c.y - pad }, { x: c.x + pad, y: c.y + pad }]), ...bands.value.flatMap(b => [b.from, b.to])];
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs) - margin, minY = Math.min(...ys) - margin;
    return { minX, minY, width: Math.max(...xs) + margin - minX, height: Math.max(...ys) + margin - minY };
});

const fills: Record<CellLook['fill'], string> = {
    carrier: 'var(--carrier)',
    off: 'var(--off)',
    gate: 'var(--gate)',
    red: 'var(--carrier)',
    blue: 'var(--carrier)',
    plain: 'var(--plain)',
};
</script>

<template>
    <svg class="hex-board" :class="{ paint }" @pointermove="drag" @pointerup="end" @pointercancel="end" @pointerleave="end" @contextmenu="hold && $event.preventDefault()"
        :viewBox="`${box.minX} ${box.minY} ${box.width} ${box.height}`"
        :style="{ maxWidth: `${box.width * (scale ?? 1.7)}px` }">
        <line v-for="(b, k) in bands" :key="k" :x1="b.from.x" :y1="b.from.y" :x2="b.to.x" :y2="b.to.y" :stroke="b.colour" class="edge" />
        <g v-for="cell in cells" :key="cell.key" class="cell" :data-cell="cell.key"
            @pointerdown="press(cell.h)" @click="paint || held || emit('tap', cell.h)">
            <polygon :points="corners(cell.x, cell.y)" :fill="fills[cell.look.fill]" class="hex" />
            <polygon v-if="cell.look.tint" :points="corners(cell.x, cell.y, SIZE * 0.92)" :fill="cell.look.tint" class="tint" />
            <circle v-if="cell.look.fill === 'red' || cell.look.fill === 'blue'" :cx="cell.x" :cy="cell.y" :r="SIZE * 0.72"
                :class="cell.look.fill" />
            <polygon v-if="cell.look.ring" :points="corners(cell.x, cell.y, SIZE * 0.82)" :stroke="cell.look.ring" class="ring" />
            <text v-if="cell.look.label" :x="cell.x" :y="cell.y" class="label"
                :class="{ onstone: cell.look.fill === 'red' || cell.look.fill === 'blue' }">{{ cell.look.label }}</text>
        </g>
    </svg>
</template>

<style scoped>
.hex-board {
    --carrier: #e2c48c;
    --off: #9a9a9a;
    --gate: #cfcfcf;
    --plain: #e6e6e6;
    display: block;
    width: 100%;
    margin: 0 auto;
    max-height: 55vh;
    touch-action: manipulation;
    user-select: none;
    -webkit-touch-callout: none;
}
.hex-board.paint { touch-action: none; }
.hex { stroke: #555; stroke-width: 1; }
.cell { cursor: pointer; }
.red { fill: #d0312d; stroke: #7a1512; stroke-width: 1.5; }
.blue { fill: #2f6fd1; stroke: #183b72; stroke-width: 1.5; }
.ring { fill: none; stroke-width: 3.5; }
.tint { pointer-events: none; opacity: 0.85; }
.edge { stroke-width: 7; stroke-linecap: round; }
.label { font: bold 15px system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; pointer-events: none; fill: #222; }
.label.onstone { fill: white; }
</style>
