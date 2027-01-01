<script setup lang="ts">
/* Exports the player's progress to a file, and imports it in another browser. */
import { useFileDialog } from '@vueuse/core';
import { ref } from 'vue';
import { parseProgress } from './progress.js';

const props = defineProps<{ learned: number }>();
const error = ref('');

const save = () => {
    const keys = ['hex-templates-srs', 'hex-templates-fluency', 'hex-templates-introduced'];
    const progress = Object.fromEntries(keys.map(key => [key, JSON.parse(localStorage.getItem(key)!)]));
    const url = URL.createObjectURL(new Blob([JSON.stringify(progress)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `hex-templates-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const { open, onChange } = useFileDialog({ accept: '.json,application/json', multiple: false, reset: true });
onChange(async files => {
    const file = files?.[0];
    if (!file) return;
    const progress = parseProgress(await file.text());
    error.value = progress ? '' : `${file.name} is not an export of this page.`;
    if (!progress || !confirm(`Replace the progress in this browser (${props.learned} cards learned) with the file's (${progress['hex-templates-introduced'].length} learned)?`)) return;
    for (const [key, value] of Object.entries(progress)) localStorage.setItem(key, JSON.stringify(value));
    // The page brings an older version's items up to date when it loads.
    location.reload();
});
</script>

<template>
    <p class="small">Your progress is saved in this browser only. Export it to keep a copy or to move it to another browser.</p>
    <p>
        <button class="secondary" @click="save">Export</button>
        <button class="secondary" @click="open()">Import</button>
    </p>
    <p v-if="error">{{ error }}</p>
</template>
