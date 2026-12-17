import { describe, expect, it } from 'vitest';
import { rectangle } from '../domain/geometry.ts';
import { CERT, DEFAULT_RULES } from '../domain/rules.ts';
import { sampleData } from '../domain/sample.ts';
import { toMinutes } from '../domain/time.ts';
import type { DayPlan, Facility, Guard, Rules, Schedule, Stand } from '../domain/types.ts';
import {
	auditSchedule,
	closureAdvice,
	diffSchedules,
	gapsBySlot,
	guardsOnDuty,
	movesAt,
	positionAt,
	slotIndex,
	staffingNeed
} from './analysis.ts';
import { createRng } from './rng.ts';
import { replan, solve } from './solve.ts';

const DATE = '2026-07-04';

function stand(id: string, certs: string[] = [CERT.lifeguard], x = 0): Stand {
	return {
		id,
		name: id.toUpperCase(),
		code: id.slice(0, 1).toUpperCase(),
		pos: { x, y: 0 },
		zone: rectangle(x, 1, 5, 5),
		requiredCerts: certs,
		openFrom: null,
		openUntil: null,
		notes: ''
	};
}

function facility(stands: Stand[], closureOrder?: string[]): Facility {
	return {
		name: 'Test Pool',
		address: '',
		width: 50,
		height: 20,
		shapes: [],
		stands,
		wheelOrder: stands.map((s) => s.id),
		closureOrder: closureOrder ?? stands.map((s) => s.id),
		breakRoom: { x: 25, y: 15 }
	};
}

function guard(
	id: string,
	certs: string[] = [CERT.lifeguard],
	birthDate: string | null = null
): Guard {
	return {
		id,
		name: id,
		certs: certs.map((certId) => ({ certId, expires: null })),
		birthDate,
		notes: '',
		active: true
	};
}

function day(shifts: [string, string, string][], open = '10:00', close = '18:00'): DayPlan {
	return {
		date: DATE,
		open,
		close,
		schoolDay: false,
		shifts: shifts.map(([guardId, start, end]) => ({ id: `s-${guardId}`, guardId, start, end })),
		events: [],
		schedule: null
	};
}

const rules: Rules = structuredClone(DEFAULT_RULES);

function check(schedule: Schedule, f: Facility, guards: Guard[], d: DayPlan, r: Rules = rules) {
	const audit = auditSchedule(schedule, f, guards, r, d);
	expect(audit.violations).toEqual([]);
	expect(audit.ok).toBe(true);
}

describe('solve: sample facility', () => {
	const data = sampleData(DATE);
	const d = data.days[DATE];
	const input = {
		facility: data.facility,
		guards: data.guards,
		rules: data.rules,
		day: d,
		certTypes: data.certTypes
	};

	it('covers every open stand and passes the audit', () => {
		const s = solve(input);
		expect(s.metrics.uncoveredCells).toBe(0);
		expect(s.metrics.coveragePct).toBe(100);
		expect(s.metrics.maxContinuousMin).toBeLessThanOrEqual(60);
		check(s, data.facility, data.guards, d);
	});

	it('is deterministic for the same inputs and seed', () => {
		const a = solve(input);
		const b = solve(input);
		expect(b.grid).toEqual(a.grid);
		expect(b.status).toEqual(a.status);
	});

	it('keeps the slide closed outside its hours', () => {
		const s = solve(input);
		const slide = s.standIds.indexOf('stand-slide');
		expect(s.cells[slotIndex(s, toMinutes('10:30'))][slide]).toBe('closed');
		expect(s.cells[slotIndex(s, toMinutes('12:00'))][slide]).toBe('covered');
		expect(s.cells[slotIndex(s, toMinutes('17:15'))][slide]).toBe('closed');
	});

	it('gives the 15-year-old a meal break and keeps them inside FLSA hours', () => {
		const s = solve(input);
		const ellie = s.status['g-ellie'];
		const breakSlots = ellie.filter((x) => x === 'break').length;
		expect(breakSlots * s.intervalMin).toBeGreaterThanOrEqual(30);
		const firstBreak = ellie.indexOf('break');
		const firstWork = ellie.findIndex((x) => x !== 'off');
		expect((firstBreak - firstWork) * s.intervalMin).toBeLessThanOrEqual(5 * 60);
	});

	it('only puts certified guards on deep-water and slide stands', () => {
		const s = solve(input);
		const byId = new Map(data.guards.map((g) => [g.id, g]));
		for (let t = 0; t < s.slotCount; t++) {
			s.standIds.forEach((standId, i) => {
				const g = s.grid[t][i];
				if (!g) return;
				const st = data.facility.stands.find((x) => x.id === standId)!;
				const certs = byId.get(g)!.certs.map((c) => c.certId);
				for (const req of st.requiredCerts) expect(certs).toContain(req);
			});
		}
	});

	it('reports an expiring certification', () => {
		const s = solve(input);
		expect(s.issues.some((i) => i.code === 'cert-expiring' && i.guardId === 'g-noah')).toBe(true);
	});
});

describe('solve: wheel shape', () => {
	it('pushes guards one stand forward around the wheel when everyone is interchangeable', () => {
		const stands = ['a', 'b', 'c', 'd'].map((id, i) => stand(id, [CERT.lifeguard], i * 10));
		const f = facility(stands);
		const guards = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'].map((id) => guard(id));
		const d = day(
			guards.map((g) => [g.id, '10:00', '16:00']),
			'10:00',
			'16:00'
		);
		const s = solve({
			facility: f,
			guards,
			rules: { ...rules, adultBreak: { ...rules.adultBreak, enabled: false } },
			day: d
		});
		check(s, f, guards, d);
		let follow = 0;
		let standMoves = 0;
		for (const id of Object.keys(s.status)) {
			for (let t = 1; t < s.slotCount; t++) {
				const a = positionAt(s, id, t - 1);
				const b = positionAt(s, id, t);
				if (a.kind === 'stand' && b.kind === 'stand') {
					standMoves++;
					const ia = s.standIds.indexOf(a.standId);
					if (s.standIds.indexOf(b.standId) === (ia + 1) % 4) follow++;
				}
			}
		}
		expect(follow / standMoves).toBeGreaterThan(0.9);
		expect(s.metrics.uncoveredCells).toBe(0);
	});
});

describe('solve: understaffing and closures', () => {
	it('closes the stand that is first in the closure order when short-staffed', () => {
		const stands = [stand('a'), stand('b'), stand('c'), stand('d')];
		const f = facility(stands, ['c', 'a', 'b', 'd']);
		const guards = ['g1', 'g2', 'g3', 'g4'].map((id) => guard(id));
		const d = day(
			guards.map((g) => [g.id, '10:00', '14:00']),
			'10:00',
			'14:00'
		);
		const s = solve({ facility: f, guards, rules, day: d });
		check(s, f, guards, d);
		const gaps = gapsBySlot(s);
		expect(gaps.some((n) => n > 0)).toBe(true);
		// Four guards and four stands: someone must rest every hour, so stand "c" absorbs the gaps.
		const c = s.standIds.indexOf('c');
		const d0 = s.standIds.indexOf('d');
		const uncoveredC = s.cells.filter((row) => row[c] === 'uncovered').length;
		const uncoveredD = s.cells.filter((row) => row[d0] === 'uncovered').length;
		expect(uncoveredC).toBeGreaterThan(0);
		expect(uncoveredD).toBe(0);
		expect(s.closures.every((cl) => cl.reason === 'understaffed')).toBe(true);
		expect(s.issues.some((i) => i.code === 'zone-uncovered')).toBe(true);
		const advice = closureAdvice(s, 0, (id) => id);
		expect(advice[0].text).toMatch(/^Close c /);
	});

	it('flags a stand nobody is certified for', () => {
		const stands = [stand('a'), stand('slide', [CERT.lifeguard, CERT.slide])];
		const f = facility(stands);
		const guards = ['g1', 'g2', 'g3'].map((id) => guard(id));
		const d = day(
			guards.map((g) => [g.id, '10:00', '12:00']),
			'10:00',
			'12:00'
		);
		const s = solve({ facility: f, guards, rules, day: d });
		check(s, f, guards, d);
		expect(s.closures.find((c) => c.standId === 'slide')?.reason).toBe('no-qualified');
		expect(s.issues.some((i) => i.code === 'no-qualified-guard')).toBe(true);
	});

	it('rests specialists early so scarce stands stay covered (look-ahead repair)', () => {
		const stands = [
			stand('deep1', [CERT.lifeguard, CERT.deepWater], 0),
			stand('shallow1', [CERT.lifeguard], 10),
			stand('deep2', [CERT.lifeguard, CERT.deepWater], 20),
			stand('shallow2', [CERT.lifeguard], 30)
		];
		const f = facility(stands, ['shallow2', 'shallow1', 'deep2', 'deep1']);
		const dw = [CERT.lifeguard, CERT.deepWater];
		const guards = [guard('d1', dw), guard('d2', dw), guard('d3', dw), guard('s1'), guard('s2')];
		const d = day(
			guards.map((g) => [g.id, '10:00', '15:00']),
			'10:00',
			'15:00'
		);
		const s = solve({
			facility: f,
			guards,
			rules: { ...rules, adultBreak: { ...rules.adultBreak, enabled: false } },
			day: d
		});
		check(s, f, guards, d);
		const deepCols = [s.standIds.indexOf('deep1'), s.standIds.indexOf('deep2')];
		for (const row of s.cells) for (const c of deepCols) expect(row[c]).toBe('covered');
		expect(s.metrics.coveragePct).toBeGreaterThanOrEqual(95);
	});
});

describe('solve: minors and breaks', () => {
	const stands = [stand('a'), stand('b')];
	const f = facility(stands);

	it('caps an under-16 guard at 3 hours on a school day and stops them at 21:00', () => {
		const guards = [
			guard('kid', [CERT.lifeguard], '2011-01-01'),
			guard('g1'),
			guard('g2'),
			guard('g3')
		];
		const d = {
			...day(
				[
					['kid', '15:00', '22:00'],
					['g1', '15:00', '22:00'],
					['g2', '15:00', '22:00'],
					['g3', '15:00', '22:00']
				],
				'15:00',
				'22:00'
			),
			schoolDay: true
		};
		const s = solve({ facility: f, guards, rules, day: d });
		check(s, f, guards, d);
		const worked = s.status['kid'].filter((x) => x !== 'off').length * s.intervalMin;
		expect(worked).toBeLessThanOrEqual(180);
		expect(s.issues.some((i) => i.code === 'minor-cap' && i.guardId === 'kid')).toBe(true);
		const late = slotIndex(s, toMinutes('21:00'));
		expect(s.status['kid'].slice(late).every((x) => x === 'off')).toBe(true);
	});

	it('enforces the latest end time for under-16s on a non-school day', () => {
		const guards = [
			guard('kid', [CERT.lifeguard], '2011-01-01'),
			guard('g1'),
			guard('g2'),
			guard('g3')
		];
		const d = day(
			[
				['kid', '17:00', '22:00'],
				['g1', '17:00', '22:00'],
				['g2', '17:00', '22:00'],
				['g3', '17:00', '22:00']
			],
			'17:00',
			'22:00'
		);
		const s = solve({ facility: f, guards, rules, day: d });
		check(s, f, guards, d);
		expect(s.issues.some((i) => i.code === 'minor-hours')).toBe(true);
		const late = slotIndex(s, toMinutes('21:00'));
		expect(s.status['kid'][late]).toBe('off');
		expect(s.status['kid'][late - 1]).not.toBe('off');
	});

	it('schedules adult meal breaks inside the allowed window and never on a stand', () => {
		const guards = ['g1', 'g2', 'g3', 'g4'].map((id) => guard(id));
		const d = day(
			guards.map((g) => [g.id, '09:00', '17:00']),
			'09:00',
			'17:00'
		);
		const s = solve({ facility: f, guards, rules, day: d });
		check(s, f, guards, d);
		for (const g of guards) {
			const st = s.status[g.id];
			const first = st.indexOf('break');
			expect(first).toBeGreaterThan(0);
			expect(first * s.intervalMin).toBeLessThanOrEqual(rules.adultBreak.afterMin);
			expect(st.filter((x) => x === 'break').length * s.intervalMin).toBe(30);
		}
		// Breaks are staggered rather than stacked.
		const breaksPerSlot = s.status.g1.map(
			(_, t) => guards.filter((g) => s.status[g.id][t] === 'break').length
		);
		expect(Math.max(...breaksPerSlot)).toBeLessThanOrEqual(2);
	});
});

describe('replan', () => {
	const data = sampleData(DATE);
	const d = data.days[DATE];
	const base = solve({ facility: data.facility, guards: data.guards, rules: data.rules, day: d });

	it('freezes history, removes the guard who left and keeps most of the wheel', () => {
		const at = toMinutes('14:20');
		const changed: DayPlan = {
			...d,
			events: [
				{
					id: 'e1',
					kind: 'leave',
					at,
					guardId: 'g-jordan',
					note: 'Sick',
					loggedAt: new Date().toISOString()
				}
			]
		};
		const next = replan({
			facility: data.facility,
			guards: data.guards,
			rules: data.rules,
			day: changed,
			previous: base,
			fromMinute: at
		});
		const F = slotIndex(base, at);
		expect(next.frozenSlots).toBe(F);
		expect(next.revision).toBe(base.revision + 1);
		for (let t = 0; t < F; t++) expect(next.grid[t]).toEqual(base.grid[t]);
		expect(next.status['g-jordan'].slice(F).every((x) => x === 'off')).toBe(true);
		check(next, data.facility, data.guards, changed);

		const changes = diffSchedules(base, next, F);
		const fresh = solve({
			facility: data.facility,
			guards: data.guards,
			rules: data.rules,
			day: changed,
			seed: 99
		});
		const freshChanges = diffSchedules(base, fresh, F);
		expect(changes.length).toBeLessThan(freshChanges.length);
		// The guards already on the stand when the call came in mostly stay put this slot.
		const staying = base.grid[F].filter(
			(g, i) => g && g !== 'g-jordan' && next.grid[F][i] === g
		).length;
		expect(staying).toBeGreaterThanOrEqual(3);
	});

	it('uses a called-in guard to cover a gap', () => {
		const stands = [stand('a'), stand('b'), stand('c')];
		const f = facility(stands);
		const guards = ['g1', 'g2', 'g3', 'g4'].map((id) => guard(id));
		const d1 = day(
			[
				['g1', '10:00', '14:00'],
				['g2', '10:00', '14:00'],
				['g3', '10:00', '14:00']
			],
			'10:00',
			'14:00'
		);
		const before = solve({ facility: f, guards, rules, day: d1 });
		expect(before.metrics.uncoveredCells).toBeGreaterThan(0);
		const at = toMinutes('11:00');
		const d2: DayPlan = {
			...d1,
			events: [
				{
					id: 'e',
					kind: 'arrive',
					at,
					until: toMinutes('14:00'),
					guardId: 'g4',
					note: '',
					loggedAt: ''
				}
			]
		};
		const after = solve({ facility: f, guards, rules, day: d2, previous: before, fromMinute: at });
		check(after, f, guards, d2);
		const F = slotIndex(after, at);
		const gapsAfter = gapsBySlot(after)
			.slice(F)
			.reduce((a, b) => a + b, 0);
		const gapsBefore = gapsBySlot(before)
			.slice(F)
			.reduce((a, b) => a + b, 0);
		expect(gapsAfter).toBeLessThan(gapsBefore);
		expect(after.status.g4.slice(F).some((x) => x === 'stand')).toBe(true);
	});

	it('closes a stand on deck and reopens it later', () => {
		const at = toMinutes('12:00');
		const changed: DayPlan = {
			...d,
			events: [
				{ id: 'c', kind: 'close', at, standId: 'stand-dive', note: 'Thunder', loggedAt: '' },
				{
					id: 'r',
					kind: 'reopen',
					at: toMinutes('13:00'),
					standId: 'stand-dive',
					note: '',
					loggedAt: ''
				}
			]
		};
		const s = solve({
			facility: data.facility,
			guards: data.guards,
			rules: data.rules,
			day: changed,
			previous: base,
			fromMinute: at
		});
		const dive = s.standIds.indexOf('stand-dive');
		expect(s.cells[slotIndex(s, toMinutes('12:15'))][dive]).toBe('closed');
		expect(s.cells[slotIndex(s, toMinutes('13:00'))][dive]).toBe('covered');
		expect(s.closures.some((c) => c.reason === 'scheduled' && c.standId === 'stand-dive')).toBe(
			true
		);
	});

	it('rebuilds from scratch when the interval changes', () => {
		const changedRules = { ...data.rules, intervalMin: 20 };
		const s = solve({
			facility: data.facility,
			guards: data.guards,
			rules: changedRules,
			day: d,
			previous: base,
			fromMinute: toMinutes('13:00')
		});
		expect(s.frozenSlots).toBe(0);
		expect(s.issues.some((i) => i.code === 'replan-fresh')).toBe(true);
		check(s, data.facility, data.guards, d, changedRules);
	});
});

describe('analysis helpers', () => {
	const data = sampleData(DATE);
	const d = data.days[DATE];
	const s = solve({ facility: data.facility, guards: data.guards, rules: data.rules, day: d });

	it('lists the moves at each rotation', () => {
		const moves = movesAt(s, 1);
		expect(moves.length).toBeGreaterThan(0);
		for (const m of moves) expect(m.from).not.toEqual(m.to);
		expect(movesAt(s, 0).every((m) => m.from.kind === 'off')).toBe(true);
	});

	it('finds who is on duty', () => {
		expect(guardsOnDuty(s, 0)).toContain('g-maya');
		expect(guardsOnDuty(s, 0)).not.toContain('g-ava');
		expect(positionAt(s, 'g-ava', -1)).toEqual({ kind: 'off' });
	});

	it('computes the staffing needed under the 60-minute rule', () => {
		expect(staffingNeed(rules, 5)).toMatchObject({
			maxRunSlots: 4,
			reliefSlots: 1,
			guardsNeeded: 7
		});
		expect(staffingNeed({ ...rules, intervalMin: 20 }, 4).guardsNeeded).toBe(6);
		expect(staffingNeed(rules, 0).guardsNeeded).toBe(0);
	});
});

describe('solver properties', () => {
	it('never breaks a hard rule on random rosters', () => {
		const rng = createRng(7);
		const certPool = [CERT.lifeguard, CERT.deepWater, CERT.slide];
		for (let trial = 0; trial < 25; trial++) {
			const S = 2 + Math.floor(rng() * 5);
			const stands = Array.from({ length: S }, (_, i) =>
				stand(
					`s${i}`,
					rng() < 0.4 ? [CERT.lifeguard, certPool[1 + Math.floor(rng() * 2)]] : [CERT.lifeguard],
					i * 7
				)
			);
			const f = facility(stands);
			const G = 2 + Math.floor(rng() * 8);
			const guards = Array.from({ length: G }, (_, i) =>
				guard(
					`g${i}`,
					certPool.filter((c, k) => k === 0 || rng() < 0.5),
					rng() < 0.2 ? '2011-03-01' : null
				)
			);
			const shifts: [string, string, string][] = guards.map((g) => {
				const start = 9 + Math.floor(rng() * 4);
				const end = Math.min(20, start + 3 + Math.floor(rng() * 7));
				return [g.id, `${String(start).padStart(2, '0')}:00`, `${end}:00`];
			});
			const interval = [10, 15, 20, 30][Math.floor(rng() * 4)];
			const r: Rules = { ...rules, intervalMin: interval };
			const d = day(shifts, '09:00', '20:00');
			const s = solve({ facility: f, guards, rules: r, day: d, seed: trial });
			check(s, f, guards, d, r);
			expect(s.metrics.maxContinuousMin).toBeLessThanOrEqual(60);
		}
	}, 60_000);

	it('solves a large facility quickly', () => {
		const stands = Array.from({ length: 12 }, (_, i) =>
			stand(`s${i}`, i % 3 === 0 ? [CERT.lifeguard, CERT.deepWater] : [CERT.lifeguard], i * 4)
		);
		const f = facility(stands);
		const guards = Array.from({ length: 20 }, (_, i) =>
			guard(`g${i}`, i % 2 === 0 ? [CERT.lifeguard, CERT.deepWater] : [CERT.lifeguard])
		);
		const d = day(
			guards.map((g, i) => [g.id, i < 10 ? '08:00' : '12:00', i < 10 ? '16:00' : '20:00']),
			'08:00',
			'20:00'
		);
		const started = performance.now();
		const s = solve({ facility: f, guards, rules, day: d });
		expect(performance.now() - started).toBeLessThan(5000);
		check(s, f, guards, d);
	}, 30_000);
});
