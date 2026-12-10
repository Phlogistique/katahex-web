/// <reference types="vite/client" />
/** The proofs the proof page shows (ProofApp.vue), written by scripts/explain-proofs.ts. */

export interface ExplainedNode {
    must: number[];
    threats: { move: number; area: number[]; patterns: string[] }[];
    groups: { blue: number[]; line: number[]; next: string }[];
    chain?: { pattern: string; cells: number[] }[];
    /** The position whose answers Red uses here: it shows the same fight. */
    as?: string;
    /** The goal this position proves, an index in `goals`; absent for the template's own goal. */
    part?: number;
    /** Cells given to Blue because they belong to the other link of a split above. */
    off?: number[];
    /** Red's connection cut at a red group: one link wins in `area`, the other in the other cells. */
    split?: { area: number[]; parts: string[] };
}

export interface Explained {
    root: string;
    /** Each goal's alternatives, each a list of cells (-1: the edge) to join. */
    goals?: number[][][];
    nodes: Record<string, ExplainedNode>;
}

const files = import.meta.glob<Explained>('./data/explained/*.json', { import: 'default' });

/** By template id: loads its proof. */
export const EXPLAINED: Record<string, () => Promise<Explained>> = Object.fromEntries(
    Object.entries(files).map(([path, load]) => [path.replace(/^.*\/(.+)\.json$/, '$1'), load]));
