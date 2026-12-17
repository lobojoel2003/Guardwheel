#!/usr/bin/env node
/**
 * Captures the README screenshots from a running preview build:
 *
 *   npm run build && npx vite preview --port 4173 &
 *   npm run screenshots
 *
 * If poppler's `pdftoppm` is installed, the written plan PDF is rendered too.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs/images');
const base = process.env.BASE_URL ?? 'http://localhost:4173';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();

/** @param {{ width: number, height: number }} viewport */
async function session(viewport) {
	const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
	const page = await context.newPage();
	page.on('pageerror', (e) => console.error('page error:', e.message));
	await page.goto(`${base}/`);
	await page.evaluate(() => localStorage.clear());
	await page.goto(`${base}/plan`);
	await page.getByTestId('build').click();
	await page.getByText('All open stands covered').waitFor();
	// Hide the sample-data banner for clean shots.
	await page.evaluate(() => {
		const data = JSON.parse(localStorage.getItem('guardwheel:data') ?? '{}');
		data.settings.demo = false;
		localStorage.setItem('guardwheel:data', JSON.stringify(data));
	});
	return { context, page };
}

/** @param {import('@playwright/test').Page} page @param {string} name */
async function shot(page, name, options = {}) {
	await page.waitForTimeout(400);
	await page.screenshot({ path: join(out, name), animations: 'disabled', ...options });
	console.log('wrote', name);
}

{
	const { context, page } = await session({ width: 1280, height: 800 });
	await page.goto(`${base}/deck?at=14:13`);
	await page.getByTestId('countdown').waitFor();
	await shot(page, 'deck.png');

	await page.getByRole('tab', { name: 'Pool map' }).click();
	await shot(page, 'deck-map.png');
	await page.getByRole('tab', { name: 'Wheel' }).click();

	await page.getByTestId('leave').click();
	await page.getByRole('dialog').getByLabel('Guard').selectOption({ label: 'Jordan Reyes' });
	await page.getByRole('dialog').getByLabel(/Note/).fill('Sent home sick');
	await page.getByTestId('propose').click();
	await page.getByRole('heading', { name: 'New wheel ready' }).waitFor();
	await shot(page, 'rebuild.png');
	await context.close();
}

{
	const { context, page } = await session({ width: 1440, height: 900 });
	await page.goto(`${base}/`);
	await shot(page, 'today.png');

	await page.goto(`${base}/plan`);
	await page.getByRole('heading', { name: /Wheel at/ }).scrollIntoViewIfNeeded();
	await page.evaluate(() => {
		const top = document.querySelector('.viz')?.getBoundingClientRect().top ?? 0;
		window.scrollTo(0, top + window.scrollY - 24);
	});
	await shot(page, 'plan.png', { fullPage: false });

	await page.evaluate(() => window.scrollTo(0, 0));
	await page.goto(`${base}/facility`);
	await page.getByRole('button', { name: 'Diving Well', exact: true }).click();
	await shot(page, 'facility.png');

	await page.goto(`${base}/guards`);
	await shot(page, 'guards.png');

	// Written plan PDF, rendered page by page when poppler is available.
	await page.goto(`${base}/reports`);
	await page.getByLabel('Include the rotation for').selectOption({ index: 1 });
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByTestId('download-plan').click()
	]);
	const dir = mkdtempSync(join(tmpdir(), 'guardwheel-'));
	const pdf = join(dir, 'plan.pdf');
	await download.saveAs(pdf);
	try {
		execFileSync('pdftoppm', ['-r', '110', '-png', '-f', '1', '-l', '2', pdf, join(dir, 'page')]);
		execFileSync('convert', [
			join(dir, 'page-1.png'),
			join(dir, 'page-2.png'),
			'-bordercolor',
			'#dbe5ea',
			'-border',
			'2',
			'+append',
			'-strip',
			join(out, 'written-plan.png')
		]);
		console.log('wrote written-plan.png');
	} catch {
		console.warn('pdftoppm/convert not available: skipped written-plan.png');
	}
	await context.close();
}

await browser.close();
