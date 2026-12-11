import { createApp, h, shallowRef } from 'vue';
import CatalogueApp from './CatalogueApp.vue';
import GameApp from './GameApp.vue';
import './page.css';
import ProofApp from './ProofApp.vue';

// catalogue.html#proof/<id> shows that template's validity proof, #game/<id>[/<game id>] a human
// game whose first static proof uses it, and no hash the list.
const route = () => {
    const [, page, id, game] = location.hash.match(/^#(proof|game)\/([^/]+)(?:\/([^/]+))?/) ?? [];
    return { page, id: id && decodeURIComponent(id), game };
};
const current = shallowRef(route());
addEventListener('hashchange', () => current.value = route());
createApp({
    render: () => {
        const { page, id, game } = current.value;
        return page === 'proof' ? h(ProofApp, { key: `proof/${id}`, id })
            : page === 'game' ? h(GameApp, { key: `game/${id}`, pattern: id, game })
            : h(CatalogueApp);
    },
}).mount('#app');
