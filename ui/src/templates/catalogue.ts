import { createApp } from 'vue';
import CatalogueApp from './CatalogueApp.vue';
import './page.css';
import ProofApp from './ProofApp.vue';

// catalogue.html#proof/<id> shows that template's validity proof.
const idOf = (hash: string) => hash.match(/^#proof\/([^/]+)/)?.[1];
const proof = idOf(location.hash);
addEventListener('hashchange', () => idOf(location.hash) !== proof && location.reload());
createApp(proof ? ProofApp : CatalogueApp, proof ? { id: decodeURIComponent(proof) } : {}).mount('#app');
