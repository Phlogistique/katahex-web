/*
 * Proves every template of the catalogue, and stores the proofs:
 *   - src/templates/data/proved.json: the catalogue's templates the solver proves within the
 *     trainer's budget, with Blue to move. Only those get a defence exercise. Also the ladder
 *     escapes proven in each of their positions (ladders.ts), with a larger budget: the solver
 *     uses those as links.
 *   - src/templates/data/proved-offline.json: the catalogue's templates and pivots the solver
 *     proves only with OFFLINE_BUDGET. The solver uses them, but the trainer gives no defence
 *     exercise for them. With --offline, every template that fails within the trainer's budget
 *     is tried again with OFFLINE_BUDGET; otherwise only those already in the file are.
 *     --add=id,id proves only those, with OFFLINE_BUDGET if needed, and adds them to the stored
 *     results, with every stored template smaller than each as its library. Templates tried with
 *     OFFLINE_BUDGET also get it for their minimality proofs.
 *     --after=id goes on with the templates after that one, keeping the stored results: the
 *     results are saved after each template, so a run that stops can resume.
 *     --shard=k/n proves again one template in n, each with the stored smaller templates as its
 *     library. If no shard changes the stored results, a full run would not either: each template
 *     had the library that the full run would give it.
 *   - src/templates/data/proofs/<id>.json: for each proven template, Red's moves that win (validity),
 *     and for each empty cell, Blue's moves that win once Blue owns it (minimality); a red stone
 *     that is not a terminal is removed instead. For a ladder creation template, also Red's moves
 *     that win with each of its ladders on each row, pass-robust (`robustSetupOf` in engine.ts).
 *     scripts/check-proofs.ts checks them.
 *   - src/templates/data/creations.json: those pass-robust ladders, which make the template a
 *     lemma.
 * Diagrams with more empty cells than MAX_EMPTY are skipped, unless in proved-offline.json: every
 * position there takes the solver too long. Run from ui/ (more than 6 hours):
 *   npm run script prove-catalogue
 *
 * Templates are proved from the smallest up, each with the proven templates of fewer cells: a
 * template that fits inside another is smaller, so no proof relies on itself.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { isMainThread, parentPort, Worker, workerData } from 'worker_threads';
import catalogue from '../src/templates/data/catalogue.json';
import { type Card, cardOf, CARDS, type Entry, PROVEN, PROVEN_OFFLINE, SILENT_ESCAPES } from '../src/templates/cards.js';
import { BUDGET, lemmaWith, proofSetupOf, robustSetupOf, type TemplateProofs, withoutCell } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, EMPTY, type Pattern, type Proof, RED, Solver } from '../src/templates/solver.js';
import { positionOf } from '../src/templates/template.js';
import { inShard, PROOFS, readProofs, shard } from './proofs.js';

const MAX_EMPTY = 40;
/** Offline, so a minimality proof may search longer than the trainer would. Ladder escapes use it for their validity too. */
const MINIMALITY_BUDGET = 10 * BUDGET;
const OFFLINE_BUDGET = 100 * BUDGET;
/** Each may take several GB on the largest templates. */
const WORKERS = 3;
const added = process.argv.find(arg => arg.startsWith('--add='))?.slice('--add='.length).split(',');
const after = process.argv.find(arg => arg.startsWith('--after='))?.slice('--after='.length);
const resumed = !!(added || after || shard);
const retried = (id: string) => process.argv.includes('--offline') || PROVEN_OFFLINE.has(id) || !!added?.includes(id);
const entries = catalogue as Entry[];
const isTemplate = (card: Card | null): card is Card => card?.kind === 'template' || card?.kind === 'pivot';

/** A template's minimality proofs, divided between WORKERS threads, each on some of its `cells`. */
interface Job { card: Card; patterns: Pattern[]; budget: number; cells: number[] }
/** A needed cell: Blue's moves that win without it, in the template's k-th position. */
type Check = { proof: Proof; k: number } | 'spare' | 'undecided';

const checkCell = ({ card, patterns, budget }: Job, i: number): Check => {
    const { region, arrivals, paths } = proofSetupOf(card);
    let undecided = false;
    for (const [k, { start, goal }] of arrivals.entries()) {
        const without = withoutCell(start, i, paths);
        // A solver per check: one solver's caches, never emptied, outgrow a Map over all the cells.
        const solver = new Solver(region, goal, patterns);
        const result = solver.tryRedWins(without, BLUE, budget);
        if (result === false) return { proof: solver.proofOf(without, BLUE), k };
        if (result === undefined) undecided = true;
    }
    return undecided ? 'undecided' : 'spare';
};

const minimality = async (job: Job) => new Map((await Promise.all(Array.from({ length: WORKERS }, (_, w) =>
    new Promise<[number, Check][]>((resolve, reject) => {
        const cells = job.cells.filter((_, n) => n % WORKERS === w);
        new Worker(__filename, { workerData: { ...job, cells } }).once('message', resolve).once('error', reject);
    })))).flat());

const main = async () => {
    // Not the entries too long to drill, nor those that show the same position as another template.
    const candidates = [
        ...entries.filter(entry => entry.exercise !== null && !(entry.drilledBy && PROVEN.has(entry.drilledBy))).map(entry => cardOf(entry, () => true)).filter(isTemplate),
        ...[...CARDS, ...SILENT_ESCAPES].filter(card => escapeOf(card)),
    ].map(card => ({ card, size: proofSetupOf(card).region.size })).sort((a, b) => a.size - b.size);

    const proved = new Set<string>(resumed ? [...PROVEN, ...PROVEN_OFFLINE] : []);
    const offline = new Set<string>(resumed ? PROVEN_OFFLINE : []);
    const proofs: Record<string, TemplateProofs> = resumed ? readProofs() : {};
    if (!resumed) rmSync(PROOFS, { recursive: true, force: true });
    mkdirSync(PROOFS, { recursive: true });
    const lemmas: { size: number; id: string; pattern: Pattern }[] = resumed
        ? candidates.filter(({ card }) => card.id in proofs).map(({ card, size }) => ({ size, id: card.id, pattern: lemmaWith(card, proofs[card.id].robust ?? [])! })).filter(l => l.pattern)
        : [];
    if (shard) {
        const others = new Set(candidates.filter((c, i) => !inShard(c, i)).map(({ card }) => card.id));
        for (const set of [proved, offline]) for (const id of set) if (!others.has(id)) set.delete(id);
        for (const id of readdirSync(PROOFS).map(file => file.replace(/\.json$/, ''))) if (!others.has(id)) {
            delete proofs[id];
            rmSync(`${PROOFS}/${id}.json`);
        }
    }
    const saveLists = () => {
        const list = (set: Set<string>) => `${JSON.stringify(entries.map(entry => entry.id).filter(id => set.has(id)), null, 1)}\n`;
        writeFileSync('src/templates/data/proved.json', list(new Set([...proved].filter(id => !offline.has(id)))));
        writeFileSync('src/templates/data/proved-offline.json', list(offline));
        const robust = entries.filter(entry => proofs[entry.id]?.robust?.length)
            .map(entry => [entry.id, proofs[entry.id].robust!.map(({ claim, ladder, row }) => ({ claim, ladder, row }))]);
        writeFileSync('src/templates/data/creations.json', `${JSON.stringify(Object.fromEntries(robust))}\n`);
    };
    // Saved after each proof, so that an interrupted run can go on with --after.
    const save = (id: string) => {
        writeFileSync(`${PROOFS}/${id}.json`, `${JSON.stringify(proofs[id])}\n`);
        saveLists();
    };
    const mine = candidates.filter(inShard);
    const start = after ? mine.findIndex(({ card }) => card.id === after) + 1 : 0;
    for (const { card, size } of mine.slice(start).filter(({ card }) => !added || added.includes(card.id))) {
        const { region, arrivals, cells } = proofSetupOf(card);
        const empty = arrivals[0].start.filter(colour => colour === EMPTY).length;
        if (empty > MAX_EMPTY && !PROVEN_OFFLINE.has(card.id) && !added?.includes(card.id)) continue;
        const library = lemmas.filter(l => l.size < size);
        const begin = performance.now();
        const prove = (budget: number) => {
            const valid = [];
            for (const { start, goal } of arrivals) {
                const solver = new Solver(region, goal, library.map(l => l.pattern));
                const result = solver.tryRedWins(start, BLUE, budget);
                valid.push(result ? solver.proofOf(start, BLUE) : null);
                if (!result) break;
            }
            return valid.length === arrivals.length && valid.every(Boolean) ? valid : null;
        };
        let valid = prove(escapeOf(card) ? MINIMALITY_BUDGET : BUDGET);
        if (!valid && !escapeOf(card) && retried(card.id)) {
            valid = prove(OFFLINE_BUDGET);
            if (valid) offline.add(card.id);
        }
        const holds = valid !== null;
        console.log(card.id, holds, empty, `${Math.round(performance.now() - begin)} ms`);
        if (!holds) continue;
        proved.add(card.id);
        const record: TemplateProofs = { library: library.map(l => l.id), valid: valid![0]!, minimal: {}, spare: [], undecided: [] };
        if (arrivals.length > 1) record.others = valid!.slice(1) as TemplateProofs['valid'][];
        const first = arrivals[0].start;
        const terminals = new Set(arrivals.flatMap(a => a.goal.flat()));
        const checked = cells.filter(i => !terminals.has(i) && (first[i] === EMPTY || first[i] === RED));
        const checks = await minimality({ card, patterns: library.map(l => l.pattern), budget: retried(card.id) ? OFFLINE_BUDGET : MINIMALITY_BUDGET, cells: checked });
        for (const i of checked) {
            const check = checks.get(i)!;
            if (typeof check === 'string') record[check].push(i);
            else {
                record.minimal[i] = check.proof;
                if (check.k) (record.minimalIn ??= {})[i] = check.k;
            }
        }
        if (record.spare.length || record.undecided.length) console.log('  spare', record.spare, 'undecided', record.undecided);
        // Each ladder of each claim, on each of its rows.
        const sides = card.claims.flatMap((_, claim) => positionOf(card, claim).ladders.flatMap(({ cells }, ladder) =>
            [...new Set(cells.map(h => h.r))].filter(row => row >= 2 && row <= 5).map(row => ({ claim, ladder, row }))));
        for (const side of sides) {
            const { region, start, goal } = robustSetupOf(card, side);
            const solver = new Solver(region, goal, library.map(l => l.pattern));
            if (goal.length > 1 && solver.tryRedWins(start, BLUE, MINIMALITY_BUDGET)) (record.robust ??= []).push({ ...side, proof: solver.proofOf(start, BLUE) });
        }
        if (sides.length) console.log('  pass-robust', record.robust?.map(({ claim, ladder, row }) => `${claim}.${ladder} row ${row}`));
        proofs[card.id] = record;
        save(card.id);
        const pattern = lemmaWith(card, record.robust ?? []);
        if (pattern && !shard) lemmas.push({ size, id: card.id, pattern });
    }
    saveLists();
};

if (isMainThread) void main();
else {
    const job = workerData as Job;
    parentPort!.postMessage(job.cells.map(i => [i, checkCell(job, i)]));
}
