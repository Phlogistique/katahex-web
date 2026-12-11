/*
 * Reads HexWiki's <hexboard> diagrams (https://www.hexwiki.net/index.php/New_board_diagrams),
 * so the trainer's templates are copied from HexWiki as written there.
 *
 * Board coordinates: column x from 1 (letter a), row y from 1 (top). The board leans right as y
 * grows, so the neighbours of (x, y) are (x±1, y), (x, y±1), (x+1, y-1) and (x-1, y+1).
 */

export type Stone = 'R' | 'B';

export interface DiagramCell {
    x: number;
    y: number;
    stone?: Stone;
    label?: string;
    shade?: string;
}

export interface Diagram {
    rows: number;
    cols: number;
    edges: Set<'top' | 'bottom' | 'left' | 'right'>;
    /** The visible cells, keyed `x,y`, with what the diagram put on them. */
    cells: Map<string, DiagramCell>;
}

export const key = (x: number, y: number) => `${x},${y}`;

type CellSet = Set<string>;

/** Cell centres in a skewed integer frame, where polygon and segment tests are exact. */
const centre = (x: number, y: number): [number, number] => [2 * x + y, y];

export const parseCellName = (name: string): [number, number] => {
    const match = /^([a-z])(\d+)$/.exec(name);
    if (!match) throw new Error(`not a cell: ${name}`);
    return [match[1].charCodeAt(0) - 96, Number(match[2])];
};

const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

const onSegment = (p: [number, number], a: [number, number], b: [number, number]) =>
    cross(b[0] - a[0], b[1] - a[1], p[0] - a[0], p[1] - a[1]) === 0
    && Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0])
    && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

const inPolygon = (p: [number, number], polygon: [number, number][]) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j];
        if (onSegment(p, a, b)) return true;
        if ((a[1] > p[1]) !== (b[1] > p[1])) {
            const t = (p[1] - a[1]) / (b[1] - a[1]);
            if (p[0] < a[0] + t * (b[0] - a[0])) inside = !inside;
        }
    }
    return inside;
};

/**
 * A recursive descent parser for HexWiki's set expressions: juxtaposition (union) binds tighter
 * than binary + and -, and a leading - is the complement.
 */
class SetParser {
    private pos = 0;
    constructor(private text: string, private all: CellSet) {}

    private peek() {
        while (this.pos < this.text.length && /[\s,]/.test(this.text[this.pos])) this.pos++;
        return this.text[this.pos];
    }

    parse(): CellSet {
        const result = this.expression();
        if (this.peek() !== undefined) throw new Error(`trailing input in ${this.text}`);
        return result;
    }

    private expression(): CellSet {
        let result: CellSet;
        if (this.peek() === '-') {
            this.pos++;
            const removed = this.juxtaposition();
            result = new Set([...this.all].filter(cell => !removed.has(cell)));
        } else {
            result = this.juxtaposition();
        }
        for (;;) {
            const op = this.peek();
            if (op !== '+' && op !== '-') return result;
            this.pos++;
            const other = this.juxtaposition();
            result = op === '+'
                ? new Set([...result, ...other])
                : new Set([...result].filter(cell => !other.has(cell)));
        }
    }

    private juxtaposition(): CellSet {
        const result = new Set(this.atom());
        for (;;) {
            const next = this.peek();
            if (next === undefined || next === '+' || next === '-' || next === ')') return result;
            for (const cell of this.atom()) result.add(cell);
        }
    }

    private atom(): CellSet {
        if (this.peek() === '(') {
            this.pos++;
            const inner = this.expression();
            if (this.peek() !== ')') throw new Error(`unclosed ( in ${this.text}`);
            this.pos++;
            return inner;
        }
        const word = /^[a-z0-9]+/.exec(this.text.slice(this.pos))?.[0];
        if (!word) throw new Error(`unexpected ${this.text.slice(this.pos)}`);
        this.pos += word.length;
        if (word === 'all') return new Set(this.all);
        if (word === 'none') return new Set();
        if (word === 'area' || word === 'line') {
            const points = this.argumentCells();
            return word === 'area' ? this.area(points) : this.line(points);
        }
        const points = [parseCellName(word)];
        while (this.text.startsWith('--', this.pos)) {
            this.pos += 2;
            const next = /^[a-z][0-9]+/.exec(this.text.slice(this.pos))![0];
            this.pos += next.length;
            points.push(parseCellName(next));
        }
        return points.length === 1 ? new Set([key(...points[0])]) : this.line(points);
    }

    private argumentCells(): [number, number][] {
        if (this.peek() !== '(') throw new Error(`expected ( in ${this.text}`);
        this.pos++;
        const end = this.text.indexOf(')', this.pos);
        const names = this.text.slice(this.pos, end).split(/[\s,]+/).filter(Boolean);
        this.pos = end + 1;
        return names.map(parseCellName);
    }

    private area(points: [number, number][]): CellSet {
        const polygon = points.map(([x, y]) => centre(x, y));
        return new Set([...this.all].filter(cell => {
            const [x, y] = cell.split(',').map(Number);
            return inPolygon(centre(x, y), polygon);
        }));
    }

    private line(points: [number, number][]): CellSet {
        const result: CellSet = new Set();
        for (let i = 0; i + 1 < points.length; i++) {
            const a = centre(...points[i]), b = centre(...points[i + 1]);
            for (const cell of this.all) {
                const [x, y] = cell.split(',').map(Number);
                if (onSegment(centre(x, y), a, b)) result.add(cell);
            }
        }
        return result;
    }
}

/** HexWiki's clock arrows: arrow(12) points up. */
const CLOCK: Record<number, string> = { 12: '↑', 1: '↗', 2: '↗', 3: '→', 4: '↘', 5: '↘', 6: '↓', 7: '↙', 8: '↙', 9: '←', 10: '↖', 11: '↖' };

const attribute = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

/** Parses one `<hexboard .../>` tag, or just its attributes. */
export const parseHexboard = (tag: string): Diagram => {
    const [rows, cols] = attribute(tag, 'size')!.split('x').map(Number);
    const all: CellSet = new Set();
    for (let y = 1; y <= rows; y++) for (let x = 1; x <= cols; x++) all.add(key(x, y));

    const visible = new SetParser(attribute(tag, 'visible') ?? 'all', all).parse();
    const edgeWords = (attribute(tag, 'edges') ?? 'all').split(/\s+/);
    const edges = new Set<'top' | 'bottom' | 'left' | 'right'>();
    for (const word of edgeWords) {
        if (word === 'all' || word === 'show') ['top', 'bottom', 'left', 'right'].forEach(e => edges.add(e as never));
        else if (word === 'top' || word === 'bottom' || word === 'left' || word === 'right') edges.add(word);
    }

    const cells = new Map<string, DiagramCell>();
    for (const cell of visible) {
        const [x, y] = cell.split(',').map(Number);
        cells.set(cell, { x, y });
    }

    // contents: a mode letter (R, B, E, S), then targets, each optionally prefixed by `label:`.
    const contents = attribute(tag, 'contents') ?? '';
    const tokens: string[] = [];
    let depth = 0, current = '';
    for (const char of contents + ' ') {
        if (/\s/.test(char) && depth === 0) {
            if (current) tokens.push(current);
            current = '';
            continue;
        }
        if (char === '(') depth++;
        if (char === ')') depth--;
        current += char;
    }
    let mode = 'R';
    let shade = 'gray';
    for (const token of tokens) {
        if (/^[RBES]$/.test(token)) {
            mode = token;
            continue;
        }
        let label: string | undefined;
        let target = token;
        const colon = /^(arrow\((\d+)\)|[^:()]+):(.+)$/.exec(token);
        if (colon) {
            label = colon[2] ? CLOCK[Number(colon[2])] : colon[1];
            target = colon[3];
        }
        if (mode === 'S' && label && /^(gray|grey|red|blue|none)$/.test(label)) {
            shade = label === 'grey' ? 'gray' : label;
            label = undefined;
        }
        const set = new SetParser(target, all).parse();
        for (const cell of set) {
            const entry = cells.get(cell);
            if (!entry) continue;
            if (mode === 'R' || mode === 'B') {
                entry.stone = mode;
                entry.label = label;
            } else if (mode === 'E') {
                entry.stone = undefined;
                entry.label = label;
            } else {
                entry.shade = shade === 'none' ? undefined : shade;
                if (label !== undefined) entry.label = label;
            }
        }
        if (mode === 'S') shade = 'gray';
    }

    return { rows, cols, edges, cells };
};
