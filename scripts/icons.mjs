#!/usr/bin/env node
/**
 * Regenerates the favicon, PWA icons and README logo from the geometry in
 * src/lib/brand/logo.ts. Requires Playwright (preinstalled in CI images or
 * via `npx playwright install chromium`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { logoSvg } from '../src/lib/brand/logo.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** @param {string} p */
const out = (p) => join(root, p);

mkdirSync(out('static/icons'), { recursive: true });
mkdirSync(out('docs/images'), { recursive: true });

writeFileSync(out('static/favicon.svg'), logoSvg({ size: 64 }));
writeFileSync(out('docs/images/logo.svg'), logoSvg({ size: 256 }));

const targets = [
	{ file: 'static/icons/icon-192.png', size: 192, svg: logoSvg({ size: 192 }) },
	{ file: 'static/icons/icon-512.png', size: 512, svg: logoSvg({ size: 512 }) },
	{ file: 'static/icons/maskable-512.png', size: 512, svg: logoSvg({ size: 512, padding: 0.1 }) },
	{
		file: 'static/icons/apple-touch-icon.png',
		size: 180,
		svg: logoSvg({ size: 180, padding: 0.04 })
	}
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
	await page.setViewportSize({ width: t.size, height: t.size });
	await page.setContent(
		`<html><body style="margin:0;background:transparent">${t.svg}</body></html>`
	);
	await page.locator('svg').screenshot({ path: out(t.file), omitBackground: true });
	console.log('wrote', t.file);
}
await browser.close();
