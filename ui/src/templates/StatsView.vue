<script setup lang="ts">
/*
 * Per pattern: how well the player knows it (its own exercises' spaced repetition) and how well
 * the player uses it inside other templates (see fluency.ts).
 */
import { computed } from 'vue';
import { CARDS } from './cards.js';
import { type Fluency, FLUENT_AFTER } from './fluency.js';
import type { ItemState } from './srs.js';

const props = defineProps<{ items: Record<string, ItemState>; fluency: Record<string, Fluency>; now: number }>();

const DAY = 24 * 3600 * 1000;
const rows = computed(() => [{ id: 'direct', name: 'Direct connection' }, ...CARDS].flatMap(({ id, name }) => {
    const items = Object.entries(props.items).filter(([item]) => item.startsWith(`${id}/`)).map(([, s]) => s);
    const fluency = props.fluency[id];
    if (!items.length && !fluency) return [];
    const due = items.filter(s => s.due <= props.now).length;
    const days = items.length ? Math.round(items.reduce((sum, s) => sum + s.intervalDays, 0) / items.length) : 0;
    const known = items.length ? `${items.length} exercises, ${due} due, every ${days} days on average` : '';
    const used = !fluency ? '' : !fluency.item ? `${fluency.count} of ${FLUENT_AFTER}`
        : fluency.item.due <= props.now ? 'fluent, check due' : `fluent, check in ${Math.ceil((fluency.item.due - props.now) / DAY)} days`;
    return [{ id, name, known, used }];
}));
</script>

<template>
    <p class="small">Answers that connect at once with a pattern count towards using it: after {{ FLUENT_AFTER }}, Blue
        stops playing where your answer only adds patterns you use fluently, but checks them from time to time.</p>
    <table class="small">
        <tr><th>Pattern</th><th>Its own exercises</th><th>Used inside other templates</th></tr>
        <tr v-for="row in rows" :key="row.id"><td>{{ row.name }}</td><td>{{ row.known }}</td><td>{{ row.used }}</td></tr>
    </table>
</template>
