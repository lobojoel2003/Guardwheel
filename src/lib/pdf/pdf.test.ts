import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { sampleData } from '../domain/sample.ts';
import { solve } from '../solver/solve.ts';
import { buildRotationSheet, buildTrainingLog, buildWrittenPlan } from './documents.ts';
import { clean } from './writer.ts';

const today = '2026-07-04';

function withPlan() {
	const data = sampleData(today);
	const day = data.days[today];
	day.schedule = solve({ facility: data.facility, guards: data.guards, rules: data.rules, day });
	day.events.push({
		id: 'e1',
		kind: 'leave',
		at: 860,
		guardId: 'g-jordan',
		note: 'Sent home sick → covered',
		loggedAt: ''
	});
	return data;
}

async function open(bytes: Uint8Array) {
	expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
	return PDFDocument.load(bytes);
}

describe('pdf export', () => {
	it('sanitises text for the standard fonts', () => {
		expect(clean('A → B ≥ 10 — ok · “quoted” 🏊')).toBe('A -> B >= 10 — ok · “quoted” ');
	});

	it('writes the written staffing and rotation plan', async () => {
		const doc = await open(await buildWrittenPlan(withPlan(), { today, sampleDate: today }));
		expect(doc.getPageCount()).toBeGreaterThanOrEqual(4);
		expect(doc.getTitle()).toContain('Lifeguard Staffing & Rotation Plan');
	});

	it('writes a plan for a blank facility without a sample day', async () => {
		const data = sampleData(today);
		data.facility.stands = [];
		data.guards = [];
		data.days = {};
		const doc = await open(await buildWrittenPlan(data, { today, sampleDate: null }));
		expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
	});

	it('writes the in-service training log', async () => {
		const doc = await open(await buildTrainingLog(withPlan(), today));
		expect(doc.getTitle()).toContain('In-Service Training Log');
	});

	it('writes a landscape rotation sheet, or a notice when no plan exists', async () => {
		const doc = await open(await buildRotationSheet(withPlan(), today));
		const [w, h] = [doc.getPage(0).getWidth(), doc.getPage(0).getHeight()];
		expect(w).toBeGreaterThan(h);
		const empty = await open(await buildRotationSheet(sampleData(today), '2026-07-05'));
		expect(empty.getPageCount()).toBe(1);
	});
});
