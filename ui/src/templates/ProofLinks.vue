<script setup lang="ts">
/*
 * The links of a position's proof, as the proof pages show them: the chain's links, each with its
 * colour, or the threats, each on its own board with its cells shaded and + on its move.
 */
import HexBoard, { type CellLook } from './HexBoard.vue';
import { type Hex, type Side } from './geometry.js';
import PatternName from './PatternName.vue';
import { COLOURS } from './proofLegend.js';

defineProps<{
    player: string;
    /** `parts`: the templates an OR link's threats or a pivot's stone B join through. */
    chain?: { pattern: string; parts?: string[] }[];
    threats: { patterns: string[] }[];
    /** The board of the threat k. */
    board: { hexes: Hex[]; edge: boolean; sides?: { side: Side; hexes: Hex[] }[]; look: (k: number) => (h: Hex) => CellLook };
    /** Shown in bold. */
    strong?: (pattern: string) => boolean;
    /** The threats' heading, when it is not the default. */
    why?: string;
}>();
</script>

<template>
    <template v-if="chain">
        <p>{{ player }} is connected{{ chain.length ? ' by:' : '.' }}</p>
        <ul class="legend">
            <li v-for="(link, k) in chain" :key="k">
                <span class="swatch" :style="{ background: COLOURS[k % COLOURS.length] }" />
                <span><PatternName :pattern="link.pattern" :strong="strong?.(link.pattern)" /><template v-if="link.parts">, through
                    <template v-for="(part, j) in link.parts" :key="j">{{ j ? ', ' : '' }}<PatternName :pattern="part" :strong="strong?.(part)" /></template></template></span>
            </li>
        </ul>
    </template>
    <details v-else-if="threats.length" open>
        <summary>{{ why ?? `${player}'s threats` }}</summary>
        <p class="small">{{ player }} threatens to play + and connect by the shaded templates.
            <slot /></p>
        <ul class="threats">
            <li v-for="(threat, k) in threats" :key="k">
                <HexBoard :hexes="board.hexes" :look="board.look(k)" :edge="board.edge" :sides="board.sides" />
                <span>
                    <template v-for="(pattern, j) in threat.patterns" :key="j">{{ j ? ', ' : '' }}<PatternName :pattern="pattern" :strong="strong?.(pattern)" /></template>
                    <template v-if="!threat.patterns.length">connected at once</template>
                </span>
            </li>
        </ul>
    </details>
</template>

<style>
.proof .threats { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.proof .threats li { flex-direction: column; align-items: center; width: 15rem; border: none; font-size: 0.85rem; }
</style>
