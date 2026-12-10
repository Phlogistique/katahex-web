/*
 * Opens the built template pages (`npm run build:web` first) and plays the bridge card: draws it,
 * then answers Blue's intrusion. Fails on any page or console error. Run from ui/:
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
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('smoke test passed');
} finally {
    await browser.close();
    await server.close();
}
