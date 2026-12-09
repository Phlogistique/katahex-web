import { createApp } from 'vue';
import CatalogueApp from './CatalogueApp.vue';
import './page.css';
import ProofApp from './ProofApp.vue';

// catalogue.html#proof/<id> shows that template's validity proof.
const proof = location.hash.match(/^#proof\/(.+)$/);
createApp(proof ? ProofApp : CatalogueApp, proof ? { id: decodeURIComponent(proof[1]) } : {}).mount('#app');
