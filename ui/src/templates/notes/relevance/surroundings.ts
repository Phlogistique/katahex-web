import type { Card } from '../../cards.js';
import { type Hex, hexKey, neighbours } from '../../geometry.js';
import { positionOf } from '../../template.js';

/** How many cells around a template the solver sees as they are in the game. */
const MARGIN = Number(process.env.MARGIN ?? 1);

/** The cells of a template's diagram, then those around it, in the diagram's coordinates. */
export const surroundings = (card: Card): Hex[] => {
    const { region, edge } = positionOf(card);
    const cells = new Map(region.map(h => [hexKey(h), h]));
    for (let k = 0; k < MARGIN; k++) for (const h of [...cells.values()].flatMap(neighbours)) if (!edge || h.r >= 1) cells.set(hexKey(h), h);
    return [...cells.values()];
};
