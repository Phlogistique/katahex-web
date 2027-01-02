/*
 * Opens the built template pages (`npm run build:web` first) and plays the bridge card: draws it,
 * then answers Blue's intrusion. Then leaves a wrong answer while the solver checks it, for
 * another card, tries to give up a drawing while the solver checks it, and holds a settled cell, which
 * says why Blue does not play there. Fails on any page or console error. Run from ui/:
 *   node scripts/smoke.ts
 */
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';

const server = await preview({ mode: 'web', preview: { port: 0 }, logLevel: 'warn' });
const url = server.resolvedUrls!.local[0];
const browser = await chromium.launch();
const errors: string[] = [];
const open = async (path: string): Promise<Page> => {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(`${path}: ${error.message}`));
    page.on('console', message => message.type() === 'error' && errors.push(`${path}: ${message.text()}`));
    await page.goto(url + path, { waitUntil: 'networkidle' });
    return page;
};

try {
    await open('catalogue.html');
    await open('catalogue.html#proof/bridge');
    const page = await open('templates.html');
    const cell = (key: string) => page.locator(`svg.hex-board g.cell[data-cell="${key}"]`);
    await page.getByRole('button', { name: 'Learn: Bridge' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    // Once for the carrier, twice for a stone.
    for (const key of ['2,2', '2,2', '3,3', '3,3', '3,2', '2,3']) await cell(key).click();
    await page.getByRole('button', { name: 'Check' }).click();
    await page.getByText('Correct.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Next' }).click();
    // Blue took one cell of the carrier; Red answers in the other, once the solver has the card.
    await page.locator('p.busy').waitFor({ state: 'detached' });
    await page.locator('svg.hex-board g.cell:not(:has(circle))').click();
    await page.getByText('Connected.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('2 of 2 exercises passed').waitFor();

    await page.evaluate(() => {
        localStorage.clear();
        localStorage['hex-templates-introduced'] = JSON.stringify(['bridge', 'ziggurat', 'iv-2b', 'toms-move', 'edge-template-v2a']);
    });
    await page.goto(`${url}templates.html?order=taught`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
        // Holds the solver's checks until `check` is called.
        const post = Worker.prototype.postMessage as (message: { method: string }) => void;
        Worker.prototype.postMessage = function (message: { method: string }) {
            if (['redWins', 'drawingWins'].includes(message.method)) Object.assign(window, { check: () => post.call(this, message) });
            else post.call(this, message);
        };
    });
    await page.getByRole('button', { name: "Tom's move", exact: true }).click();
    await page.locator('svg.hex-board').waitFor();
    await page.locator('p.busy').waitFor({ state: 'detached' });
    await cell('10,3').click();
    await page.getByText('Checking...').waitFor();
    await page.getByRole('button', { name: '← cards' }).click();
    await page.getByRole('button', { name: 'Edge template V2a', exact: true }).click();
    await page.getByRole('button', { name: 'Check' }).waitFor();
    await page.evaluate(() => (window as unknown as { check: () => void }).check());
    await page.waitForFunction(() => !document.querySelector('.solver-bar'));
    const grades = await page.evaluate(() => localStorage['hex-templates-srs']);
    if (!grades.includes('edge-template-v2a/defend/')) throw new Error(`The defences left undone were not scheduled: ${grades}`);
    if (grades.includes('lastGrade') || await page.getByRole('button', { name: 'Next' }).count()) throw new Error(`The answer left behind was graded: ${grades}`);

    await page.getByRole('button', { name: '← cards' }).click();
    await page.getByRole('button', { name: 'Bridge', exact: true }).click();
    for (const key of ['2,2', '2,2']) await cell(key).click();
    await page.getByRole('button', { name: 'Check' }).click();
    await page.locator('button:disabled', { hasText: 'Show me' }).waitFor();
    await page.evaluate(() => (window as unknown as { check: () => void }).check());
    await page.getByText('Valid, but this is not Bridge. Try again.').waitFor();

    // A defence with a settled part: holding a cell of it explains.
    const pivot = await open('templates.html');
    await pivot.evaluate(() => {
        localStorage['hex-templates-introduced'] = JSON.stringify(['bridge', 'ziggurat', 'pivoting-template-4th-row-a']);
        localStorage['hex-templates-srs'] = JSON.stringify({ 'pivoting-template-4th-row-a/defend/6,1': { easiness: 2.5, intervalDays: 1, due: 0 } });
    });
    await pivot.reload({ waitUntil: 'networkidle' });
    await pivot.getByRole('button', { name: 'Review (1 due)' }).click();
    const answer = async (key: string, expected: string) => {
        await pivot.getByText('Connect A').waitFor();
        await pivot.locator('p.busy').waitFor({ state: 'detached' });
        await pivot.locator(`svg.hex-board g.cell[data-cell="${key}"]`).click();
        await pivot.getByText(expected).waitFor();
    };
    await answer('6,2', 'Blue no longer plays in the coloured cells');
    await pivot.locator('p.busy').waitFor({ state: 'detached' });
    await pivot.locator('svg.hex-board g.cell:has(.tint)').first().click({ delay: 600 });
    await pivot.getByText('if Blue plays here').waitFor();
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('smoke test passed');
} finally {
    await browser.close();
    await server.close();
}
