import { createApp } from 'vue';
import ProofApp from './ProofApp.vue';
import TrainerApp from './TrainerApp.vue';

// templates.html#proof/<id> shows that template's validity proof.
const proof = location.hash.match(/^#proof\/(.+)$/);
createApp(proof ? ProofApp : TrainerApp, proof ? { id: decodeURIComponent(proof[1]) } : {}).mount('#app');
