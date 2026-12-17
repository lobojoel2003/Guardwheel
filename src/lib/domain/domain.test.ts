import { describe, expect, it } from 'vitest';
import { centroid, distance, polygonArea, rectangle, snap } from './geometry.ts';
import { hashString, newId } from './ids.ts';
import {
	CERT,
	DEFAULT_RULES,
	certStatus,
	describeTier,
	isQualified,
	minorTierFor,
	validateRules
} from './rules.ts';
import { sampleData, sampleFacility, sampleGuards } from './sample.ts';
import {
	addDays,
	ageOn,
	daysBetween,
	formatCountdown,
	formatDuration,
	isValidClock,
	isValidDate,
	longDate,
	shortDate,
	toClock,
	toClock12,
	toMinutes
} from './time.ts';
import type { Guard } from './types.ts';

describe('time', () => {
	it('converts clock times both ways', () => {
		expect(toMinutes('00:00')).toBe(0);
		expect(toMinutes('13:45')).toBe(825);
		expect(toMinutes('9:05')).toBe(545);
		expect(toMinutes('24:00')).toBe(1440);
		expect(toMinutes('25:00')).toBeNaN();
		expect(toMinutes('noon')).toBeNaN();
		expect(toClock(825)).toBe('13:45');
		expect(toClock(-5)).toBe('00:00');
		expect(toClock12(0)).toBe('12:00 AM');
		expect(toClock12(825)).toBe('1:45 PM');
		expect(toClock12(720)).toBe('12:00 PM');
		expect(isValidClock('7:30')).toBe(true);
	});

	it('formats durations and countdowns', () => {
		expect(formatDuration(45)).toBe('45 min');
		expect(formatDuration(60)).toBe('1 h');
		expect(formatDuration(95)).toBe('1 h 35 min');
		expect(formatCountdown(299.7)).toBe('04:59');
		expect(formatCountdown(-3)).toBe('00:00');
	});

	it('does calendar arithmetic', () => {
		expect(isValidDate('2026-02-29')).toBe(false);
		expect(isValidDate('2028-02-29')).toBe(true);
		expect(isValidDate('2026-7-4')).toBe(false);
		expect(daysBetween('2026-07-01', '2026-07-31')).toBe(30);
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(ageOn('2010-07-05', '2026-07-04')).toBe(15);
		expect(ageOn('2010-07-04', '2026-07-04')).toBe(16);
		expect(longDate('2026-07-04')).toBe('Saturday, July 4, 2026');
		expect(shortDate('2026-07-04')).toBe('Jul 4, 2026');
	});
});

describe('geometry', () => {
	it('measures polygons', () => {
		const r = rectangle(0, 0, 4, 2);
		expect(polygonArea(r)).toBe(8);
		expect(centroid(r)).toEqual({ x: 2, y: 1 });
		expect(centroid([])).toEqual({ x: 0, y: 0 });
		expect(
			centroid([
				{ x: 1, y: 1 },
				{ x: 3, y: 3 }
			])
		).toEqual({ x: 2, y: 2 });
		expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
		expect(snap(1.26)).toBe(1.5);
	});
});

describe('ids', () => {
	it('creates unique ids and stable hashes', () => {
		const ids = new Set(Array.from({ length: 200 }, () => newId('g')));
		expect(ids.size).toBe(200);
		expect([...ids][0]).toMatch(/^g_[a-z0-9]+$/);
		expect(hashString('pool')).toBe(hashString('pool'));
		expect(hashString('pool')).not.toBe(hashString('pools'));
	});
});

describe('rules', () => {
	const today = '2026-07-04';
	const guard = (patch: Partial<Guard>): Guard => ({
		id: 'x',
		name: 'X',
		certs: [{ certId: CERT.lifeguard, expires: '2026-07-20' }],
		birthDate: null,
		notes: '',
		active: true,
		...patch
	});

	it('validates the default rules', () => {
		expect(validateRules(DEFAULT_RULES)).toEqual([]);
		expect(validateRules({ ...DEFAULT_RULES, intervalMin: 90 }).length).toBeGreaterThan(0);
		expect(
			validateRules({ ...DEFAULT_RULES, intervalMin: 30, maxContinuousMin: 20 }).join(' ')
		).toMatch(/longer than/);
	});

	it('picks the minor tier by age on the day', () => {
		expect(minorTierFor(guard({ birthDate: '2011-01-01' }), today, DEFAULT_RULES)?.id).toBe(
			'under-16'
		);
		expect(minorTierFor(guard({ birthDate: '2009-01-01' }), today, DEFAULT_RULES)?.id).toBe(
			'under-18'
		);
		expect(minorTierFor(guard({ birthDate: '2000-01-01' }), today, DEFAULT_RULES)).toBeNull();
		expect(minorTierFor(guard({ birthDate: null }), today, DEFAULT_RULES)).toBeNull();
	});

	it('tracks certification status', () => {
		const g = guard({});
		expect(certStatus(g, CERT.lifeguard, today)).toBe('expiring');
		expect(certStatus(g, CERT.lifeguard, '2026-06-01')).toBe('valid');
		expect(certStatus(g, CERT.lifeguard, '2026-07-21')).toBe('expired');
		expect(certStatus(g, CERT.deepWater, today)).toBe('missing');
	});

	it('requires every certification for a stand, and an active guard', () => {
		const stand = sampleFacility().stands.find((s) => s.id === 'stand-deep')!;
		expect(isQualified(guard({}), stand, today)).toBe(false);
		const dw = guard({
			certs: [
				{ certId: CERT.lifeguard, expires: null },
				{ certId: CERT.deepWater, expires: null }
			]
		});
		expect(isQualified(dw, stand, today)).toBe(true);
		expect(isQualified({ ...dw, active: false }, stand, today)).toBe(false);
	});

	it('describes minor tiers in plain words', () => {
		expect(describeTier(DEFAULT_RULES.minorTiers[0])).toContain('max 8 h per day');
	});
});

describe('sample data', () => {
	it('is internally consistent', () => {
		const data = sampleData('2026-07-04');
		const ids = new Set(data.facility.stands.map((s) => s.id));
		expect(data.facility.wheelOrder.every((id) => ids.has(id))).toBe(true);
		expect(data.facility.closureOrder.every((id) => ids.has(id))).toBe(true);
		const guards = new Set(data.guards.map((g) => g.id));
		expect(data.days['2026-07-04'].shifts.every((s) => guards.has(s.guardId))).toBe(true);
		expect(
			sampleGuards('2026-07-04').filter((g) => g.birthDate && ageOn(g.birthDate, '2026-07-04') < 18)
		).toHaveLength(2);
	});
});

describe('editor geometry', async () => {
	const { pointInPolygon, nextCode } = await import('./geometry.ts');
	it('tests points against polygons', () => {
		const square = rectangle(0, 0, 10, 10);
		expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
		expect(pointInPolygon({ x: 15, y: 5 }, square)).toBe(false);
	});
	it('hands out stand letters in order', () => {
		expect(nextCode([])).toBe('A');
		expect(nextCode(['A', 'b'])).toBe('C');
		expect(nextCode(Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)))).toBe('AA');
	});
});
