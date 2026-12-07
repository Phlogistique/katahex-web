<script setup lang="ts">
/*
 * An SVG board of the trainer's cells, Red's edge at the bottom. The parent says how each cell
 * looks; the board reports taps, and with `paint`, the cells a drag passes over.
 */
import { computed } from 'vue';
import { type Hex, hexKey } from './geometry.js';

export interface CellLook {
    /** Fill: in the template (carrier), outside it (off), or a stone. */
    fill: 'carrier' | 'off' | 'red' | 'blue' | 'plain';
    label?: string;
    /** A ring around the cell, for answers and highlights. */
    ring?: string;
    /** A tint over the cell, for showing which template a cell belongs to. */
    tint?: string;
    dim?: boolean;
}

const props = defineProps<{
    hexes: Hex[];
    look: (h: Hex) => CellLook;
    edge: boolean;
    paint?: boolean;
}>();

const emit = defineEmits<{ tap: [h: Hex]; paint: [h: Hex, from: Hex] }>();

const SIZE = 20;
const W = Math.sqrt(3) * SIZE;
const centre = (h: Hex) => ({ x: (h.c + h.r / 2) * W, y: -h.r * 1.5 * SIZE });

const corners = (x: number, y: number, size = SIZE) => Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 180 * (60 * i - 30);
    return `${(x + size * Math.cos(angle)).toFixed(2)},${(y + size * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

const cells = computed(() => props.hexes.map(h => ({ h, key: hexKey(h), ...centre(h), look: props.look(h) })));

/** The drag in progress: the cell it started on, and those it has passed over. */
let stroke: { from: Hex; seen: Set<string> } | null = null;

const press = (h: Hex) => {
    if (!props.paint) return;
    stroke = { from: h, seen: new Set([hexKey(h)]) };
    emit('tap', h);
};

const drag = (event: PointerEvent) => {
    if (!stroke) return;
    // A touch keeps sending its events to the cell it started on: ask what is under it.
    const key = (document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-cell]') as SVGElement | null)?.dataset.cell;
    const cell = cells.value.find(c => c.key === key);
    if (!cell || stroke.seen.has(cell.key)) return;
    stroke.seen.add(cell.key);
    emit('paint', cell.h, stroke.from);
};

const end = () => {
    stroke = null;
};

const box = computed(() => {
    const xs = cells.value.map(c => c.x), ys = cells.value.map(c => c.y);
    const pad = SIZE * 1.2;
    const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad + (props.edge ? SIZE * 0.6 : 0);
    return { minX, minY, width: maxX - minX, height: maxY - minY };
});

/** The edge: a red band under the bottom row. */
const edgeLine = computed(() => {
    const bottom = cells.value.filter(c => c.h.r === 1);
    if (!props.edge || bottom.length === 0) return null;
    const xs = bottom.map(c => c.x);
    const y = bottom[0].y + SIZE * 1.15;
    return { x1: Math.min(...xs) - W / 2, x2: Math.max(...xs) + W / 2, y };
});

const fills: Record<CellLook['fill'], string> = {
    carrier: 'var(--carrier)',
    off: 'var(--off)',
    red: 'var(--carrier)',
    blue: 'var(--carrier)',
    plain: 'var(--plain)',
};
</script>

<template>
    <svg class="hex-board" :class="{ paint }" @pointermove="drag" @pointerup="end" @pointercancel="end"
        :viewBox="`${box.minX} ${box.minY} ${box.width} ${box.height}`"
        :style="{ maxWidth: `${box.width * 1.7}px` }">
        <line v-if="edgeLine" :x1="edgeLine.x1" :x2="edgeLine.x2" :y1="edgeLine.y" :y2="edgeLine.y" class="edge" />
        <g v-for="cell in cells" :key="cell.key" class="cell" :class="{ dim: cell.look.dim }" :data-cell="cell.key"
            @pointerdown="press(cell.h)" @click="paint || emit('tap', cell.h)">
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
    --carrier: #f1e6c8;
    --off: #9a9a9a;
    --plain: #e6e6e6;
    display: block;
    width: 100%;
    margin: 0 auto;
    max-height: 55vh;
    touch-action: manipulation;
    user-select: none;
}
.hex-board.paint { touch-action: none; }
.hex { stroke: #555; stroke-width: 1; }
.cell { cursor: pointer; }
.cell.dim { opacity: 0.35; }
.red { fill: #d0312d; stroke: #7a1512; stroke-width: 1.5; }
.blue { fill: #2f6fd1; stroke: #183b72; stroke-width: 1.5; }
.ring { fill: none; stroke-width: 3.5; }
.tint { pointer-events: none; opacity: 0.55; }
.edge { stroke: #d0312d; stroke-width: 7; stroke-linecap: round; }
.label { font: bold 15px system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; pointer-events: none; fill: #222; }
.label.onstone { fill: white; }
</style>
