#!/usr/bin/env node
/**
 * Writes the written staffing & rotation plan for the bundled sample facility.
 * Used by the release workflow; runs on Node 22.18+ (built-in TypeScript stripping).
 *
 *   node scripts/sample-pdf.mjs out.pdf
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
let sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);
if (!sha) {
	try {
		sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		sha = 'local';
	}
}
// Same build metadata Vite injects into the app (see vite.config.ts).
Object.assign(globalThis, {
	__APP_VERSION__: pkg.version,
	__BUILD_NUMBER__: process.env.BUILD_NUMBER ?? 'dev',
	__GIT_SHA__: sha,
	__BUILD_DATE__: new Date().toISOString()
});

const { sampleData } = await import('../src/lib/domain/sample.ts');
const { isoDate } = await import('../src/lib/domain/time.ts');
const { buildWrittenPlan } = await import('../src/lib/pdf/documents.ts');
const { solve } = await import('../src/lib/solver/solve.ts');

const out = process.argv[2] ?? 'sample-written-plan.pdf';
const today = isoDate(new Date());
const data = sampleData(today);
const day = data.days[today];
day.schedule = solve({
	facility: data.facility,
	guards: data.guards,
	rules: data.rules,
	day,
	certTypes: data.certTypes
});
writeFileSync(out, await buildWrittenPlan(data, { today, sampleDate: today }));
console.log('wrote', out);
