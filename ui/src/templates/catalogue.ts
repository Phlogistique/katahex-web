import { createApp } from 'vue';
import CatalogueApp from './CatalogueApp.vue';
import GameApp from './GameApp.vue';
import './page.css';
import ProofApp from './ProofApp.vue';

// catalogue.html#proof/<id> shows that template's validity proof, #game/<id>[/<game id>] a human
// game whose first static proof uses it.
const [, page, id, game] = location.hash.match(/^#(proof|game)\/([^/]+)(?:\/([^/]+))?/) ?? [];
const keyOf = (hash: string) => hash.match(/^#(proof|game)\/[^/]+/)?.[0];
const key = keyOf(location.hash);
addEventListener('hashchange', () => keyOf(location.hash) !== key && location.reload());
createApp(page === 'proof' ? ProofApp : page === 'game' ? GameApp : CatalogueApp,
    page === 'proof' ? { id: decodeURIComponent(id) } : page === 'game' ? { pattern: decodeURIComponent(id), game } : {}).mount('#app');
