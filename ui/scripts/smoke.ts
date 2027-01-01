/*
 * Opens the built template pages (`npm run build:web` first) and plays the bridge card: draws it,
 * then answers Blue's intrusion. Then leaves a wrong answer while the solver checks it, for
 * another card. Fails on any page or console error. Run from ui/:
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
        localStorage['hex-templates-introduced'] = JSON.stringify(['ziggurat', 'iv-2b', 'toms-move', 'edge-template-v2a']);
    });
    await page.goto(`${url}templates.html?order=taught`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
        // Holds the check of Red's move until the other card is open.
        const post = Worker.prototype.postMessage as (message: { method: string }) => void;
        Worker.prototype.postMessage = function (message: { method: string }) {
            if (message.method === 'redWins') Object.assign(window, { check: () => post.call(this, message) });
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
    if (grades !== '{}' || await page.getByRole('button', { name: 'Next' }).count()) throw new Error(`The answer left behind was graded: ${grades}`);
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('smoke test passed');
} finally {
    await browser.close();
    await server.close();
}
