/*
 * Pivoting in the strong sense of Demer and Selinger, "On 3-terminal positions in Hex"
 * (arXiv:2507.08247, section 6). The trainer proves a pivot (stone A, empty cell B) with a weak
 * goal: Blue moves first and Red connects A, or plays B and connects B. Their definitions ask more:
 *
 *   - Pivoting (Def. 6.1): Red keeps threatening to connect A until B is red and connected.
 *     With Blue to move in P: B is already red and connected (b ≤ P), or Red threatens A (with
 *     Red to move, A would connect: a ⊳ P) and every Blue move has a Red answer that is pivoting
 *     again.
 *   - Sente pivoting (Def. 6.4): the same, but B ends connected with Red to move. With Blue to
 *     move in P: Red threatens A, and after every Blue move, either B is red and connected even
 *     if Red passes (b ≤ the position after Blue's move), or Red has an answer that is sente
 *     pivoting again.
 *
 * "Connected" for A and B means: Red wins the goal with Blue to move (A to the edge, or B red and
 * to the edge). Two shortcuts, both from their order on games: if A is connected with Blue to
 * move (a ≤ P), P is pivoting and sente pivoting (Red answers every Blue move inside A's
 * connection, so the threat on A never stops). A position that is not even a win for the weak
 * goal is neither, so Red's answers are tried only among those that win the weak goal.
 *
 * The search is a depth-first AND/OR search over Blue's moves and Red's answers, with each
 * position settled once. Blue's moves are pruned like the solver's mustplay: if Red has a move t
 * after which A connects by templates (or, for pivoting, B played and connected by templates),
 * a Blue move outside t and those templates' cells lets Red play t and win at once. It is
 * exponential; `budget` caps the number of positions it settles.
 */
import { BLUE, EDGE, EMPTY, type Pattern, RED, type Region, Solver } from '../src/templates/solver.js';

export type Verdict = boolean | undefined;

class OutOfBudget extends Error {}

export class PivotChecker {
    private readonly onA: Solver;
    private readonly onB: Solver;
    private readonly either: Solver;
    private readonly memo = new Map<string, boolean>();
    private left = 0;
    /** Positions settled by the last call. */
    settled = 0;

    constructor(readonly region: Region, readonly a: number, readonly b: number, library: Pattern[], private readonly solveBudget = 200_000) {
        this.onA = new Solver(region, [[a, EDGE]], library);
        this.onB = new Solver(region, [[b, EDGE]], library);
        this.either = new Solver(region, [[a, EDGE], [b, EDGE]], library);
    }

    /** Whether `start` (Blue to move) is pivoting, or sente pivoting; undefined past the budget. */
    check(start: Uint8Array, sente: boolean, budget = 100_000): Verdict {
        this.memo.clear();
        this.left = budget;
        this.settled = 0;
        try {
            return sente ? this.sente(start) : this.pivoting(start);
        } catch (error) {
            if (error instanceof OutOfBudget) return undefined;
            throw error;
        } finally {
            this.settled = budget - this.left;
        }
    }

    private wins(solver: Solver, s: Uint8Array, toMove: typeof RED | typeof BLUE): boolean {
        const result = solver.tryRedWins(s, toMove, this.solveBudget);
        if (result === undefined) throw new OutOfBudget();
        return result;
    }

    /** a ≤ s: A connects even with Blue to move. */
    private holdsA(s: Uint8Array) {
        return this.wins(this.onA, s, BLUE);
    }

    /** b ≤ s: B is red and connects even with Blue to move. */
    private holdsB(s: Uint8Array) {
        return s[this.b] === RED && this.wins(this.onB, s, BLUE);
    }

    /** a ⊳ s: with Red to move, A connects. */
    private threatensA(s: Uint8Array) {
        return this.wins(this.onA, s, RED);
    }

    private settle(s: Uint8Array, kind: string, compute: () => boolean): boolean {
        const key = kind + s.join('');
        const known = this.memo.get(key);
        if (known !== undefined) return known;
        if (--this.left < 0) throw new OutOfBudget();
        const result = compute();
        this.memo.set(key, result);
        return result;
    }

    /** Whether one of Red's answers after Blue's move passes `test`: only those that still win the weak goal are tried. */
    private anyAnswer(s: Uint8Array, test: (t: Uint8Array) => boolean): boolean {
        for (let r = 0; r < s.length; r++) {
            if (s[r] !== EMPTY) continue;
            const t = s.slice();
            t[r] = RED;
            if (this.wins(this.either, t, BLUE) && test(t)) return true;
        }
        return false;
    }

    /**
     * Blue's moves that no static threat answers: those inside every area of a Red move that
     * connects A by templates, and for pivoting, of Red playing B and connecting it by templates.
     */
    private blueMoves(s: Uint8Array, withB: boolean): Uint8Array[] {
        const result: Uint8Array[] = [];
        let must = new Set([...s.keys()].filter(m => s[m] === EMPTY));
        const narrow = (solver: Solver, t: number) => {
            const u = s.slice();
            u[t] = RED;
            const area = solver.connected(u) ? [] : solver.chain(u)?.carrier;
            if (area) must = new Set([...must].filter(m => m === t || area.includes(m)));
        };
        for (const t of [...must]) narrow(this.onA, t);
        if (withB && s[this.b] === EMPTY) narrow(this.onB, this.b);
        for (const m of must) {
            const t = s.slice();
            t[m] = BLUE;
            result.push(t);
        }
        return result;
    }

    private pivoting(s: Uint8Array): boolean {
        return this.settle(s, 'p', () => {
            if (this.holdsB(s) || this.holdsA(s)) return true;
            if (!this.threatensA(s)) return false;
            return this.blueMoves(s, true).every(t => this.anyAnswer(t, u => this.pivoting(u)));
        });
    }

    private sente(s: Uint8Array): boolean {
        return this.settle(s, 's', () => {
            if (this.holdsA(s)) return true;
            if (!this.threatensA(s)) return false;
            return this.blueMoves(s, false).every(t => this.holdsB(t) || this.anyAnswer(t, u => this.sente(u)));
        });
    }
}
