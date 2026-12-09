import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import Icons from 'unplugin-icons/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const src = (path: string) => here(`./src/${path}`);

// Where the engine compiled to WebAssembly and the net that runs on WebGPU live.
const katahexWeb = here('..');

// The engine is built with pthreads, so the page must be cross-origin isolated
// for SharedArrayBuffer to exist.
const headers = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
};

/**
 * One ui, two shells. By default it builds the app's `index.html`: loaded from a
 * WebView, where module scripts and separate asset requests are blocked, so
 * everything is inlined into one file, and the engine is a native process.
 * `--mode web` builds `web.html` instead, which runs the engine itself.
 */
export default defineConfig(({ mode }) => {
    const page = mode === 'web';

    return {
        // Relative, so a build serves from a project page's subpath as
        // happily as from a root.
        base: page ? './' : undefined,
        plugins: [
            vue(),
            Icons({ compiler: 'vue3', scale: 1 }),
            ...(page ? [] : [viteSingleFile()]),
        ],
        // Only what the page is served: the rest of public/ is the net
        // benchmark's, a few hundred megabytes of nets it never asks for.
        publicDir: page ? here('../public-web') : false,
        resolve: {
            alias: {
                // PlayHex's workspace packages, vendored at their paths under src/packages.
                // Longest first: an alias matches as a prefix.
                '@playhex/pixi-board/conditional-moves': src('packages/pixi-board/conditional-moves.ts'),
                '@playhex/pixi-board/shading-patterns': src('packages/pixi-board/shading-patterns.ts'),
                '@playhex/pixi-board': src('packages/pixi-board/index.ts'),
                '@playhex/move-notation': src('packages/move-notation/index.ts'),
                '@playhex/conditional-moves': src('packages/conditional-moves/index.ts'),
                '@playhex/shading-patterns': src('packages/shading-patterns/index.ts'),
                'vue-router': src('stubs/vue-router.ts'),
                '@unhead/vue': src('stubs/unhead.ts'),
                '@engine': `${katahexWeb}/src`,
                // The CPU fallback's net (src/cpuModel.ts and the vendored graph, which
                // asks for the whole of TensorFlow.js) gets only its core and the wasm
                // backend, and from here: the engine's files sit outside this package,
                // where there is no node_modules to find them in. An alias matches its
                // name exactly or followed by a slash, so the first leaves the other two be.
                '@tensorflow/tfjs': here('./node_modules/@tensorflow/tfjs-core'),
                '@tensorflow/tfjs-core': here('./node_modules/@tensorflow/tfjs-core'),
                '@tensorflow/tfjs-backend-wasm': here('./node_modules/@tensorflow/tfjs-backend-wasm'),
            },
        },
        // Module workers, so that the engine's can load the CPU fallback on demand rather
        // than every page carrying it.
        worker: { format: 'es' as const },
        server: { headers, fs: { allow: ['.', katahexWeb] } },
        preview: { headers },
        build: {
            target: 'es2022',
            outDir: page ? 'dist-web' : 'dist',
            assetsInlineLimit: page ? 4096 : 100000000,
            // Split on the web, so that templates.html does not get the app's styles.
            cssCodeSplit: page,
            rollupOptions: page ? { input: [here('./web.html'), here('./templates.html'), here('./catalogue.html')] } : undefined,
        },
    };
});
