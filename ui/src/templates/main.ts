import { createApp } from 'vue';
import './page.css';
import TrainerApp from './TrainerApp.vue';

// Proofs moved to the template list.
if (location.hash.startsWith('#proof/')) location.replace(`catalogue.html${location.hash}`);
else createApp(TrainerApp).mount('#app');
