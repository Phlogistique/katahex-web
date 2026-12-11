<script setup lang="ts">
/** A link's pattern, linked to its proof if it has one, in bold if `strong`. */
import { EXPLAINED } from './explained.js';
import { nameOf } from './proofLegend.js';

defineProps<{ pattern: string; strong?: boolean }>();
</script>

<template>
    <component :is="strong ? 'strong' : 'span'"><a v-if="EXPLAINED[pattern]" :href="`#proof/${pattern}`">{{ nameOf(pattern) }}</a><template v-else>{{ nameOf(pattern) }}</template></component>
</template>
