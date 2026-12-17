import { describe, expect, it } from 'vitest';
import { sampleGuards, sampleTraining } from './sample.ts';
import { parseTopics, trainingByGuard, trainingTotals } from './training.ts';

describe('training log', () => {
	const today = '2026-07-04';
	const sessions = sampleTraining(today);
	const guards = sampleGuards(today);

	it('sums minutes per guard', () => {
		const rows = trainingByGuard(sessions, guards);
		expect(rows.find((r) => r.guardId === 'g-maya')).toMatchObject({ sessions: 3, minutes: 240 });
		expect(rows.find((r) => r.guardId === 'g-grace')).toMatchObject({ sessions: 2, minutes: 180 });
		expect(rows.find((r) => r.guardId === 'g-noah')?.lastDate).toBe(sessions[1].date);
	});

	it('totals the season', () => {
		const totals = trainingTotals(sessions);
		expect(totals.sessions).toBe(3);
		expect(totals.minutes).toBe(240);
		expect(totals.averageAttendance).toBeCloseTo(25 / 3);
		expect(trainingTotals([])).toEqual({
			sessions: 0,
			minutes: 0,
			personMinutes: 0,
			averageAttendance: 0
		});
	});

	it('parses topic lists', () => {
		expect(parseTopics('CPR, First aid;  Drill\n')).toEqual(['CPR', 'First aid', 'Drill']);
	});
});
