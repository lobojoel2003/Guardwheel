import { isQualified, minorTierFor } from '../domain/rules.ts';
import { toClock, toMinutes } from '../domain/time.ts';
import type { DayPlan, Facility, Guard, ID, Rules, Schedule, SlotState } from '../domain/types.ts';

export type Position =
	{ kind: 'stand'; standId: ID } | { kind: 'relief' } | { kind: 'break' } | { kind: 'off' };

export interface Move {
	guardId: ID;
	from: Position;
	to: Position;
}

/** Slot containing a minute of the day (may be < 0 before opening or >= slotCount after close). */
export function slotIndex(schedule: Schedule, minute: number): number {
	return Math.floor((minute - schedule.start) / schedule.intervalMin);
}

export function slotStartMinute(schedule: Schedule, slot: number): number {
	return schedule.start + slot * schedule.intervalMin;
}

export function slotLabel(schedule: Schedule, slot: number): string {
	return toClock(slotStartMinute(schedule, slot));
}

export function positionAt(schedule: Schedule, guardId: ID, slot: number): Position {
	if (slot < 0 || slot >= schedule.slotCount) return { kind: 'off' };
	const state: SlotState | undefined = schedule.status[guardId]?.[slot];
	if (state === 'stand') {
		const idx = schedule.grid[slot].indexOf(guardId);
		if (idx >= 0) return { kind: 'stand', standId: schedule.standIds[idx] };
		return { kind: 'relief' };
	}
	if (state === 'relief') return { kind: 'relief' };
	if (state === 'break') return { kind: 'break' };
	return { kind: 'off' };
}

export function samePosition(a: Position, b: Position): boolean {
	if (a.kind !== b.kind) return false;
	return a.kind !== 'stand' || a.standId === (b as { standId: ID }).standId;
}

/** Guards whose position changes when slot `slot` begins. */
export function movesAt(schedule: Schedule, slot: number): Move[] {
	const moves: Move[] = [];
	for (const guardId of Object.keys(schedule.status)) {
		const from = positionAt(schedule, guardId, slot - 1);
		const to = positionAt(schedule, guardId, slot);
		if (!samePosition(from, to)) moves.push({ guardId, from, to });
	}
	const order = (p: Position) =>
		p.kind === 'stand' ? 0 : p.kind === 'relief' ? 1 : p.kind === 'break' ? 2 : 3;
	return moves.sort((a, b) => order(a.to) - order(b.to) || order(a.from) - order(b.from));
}

export interface PlanChange {
	guardId: ID;
	slot: number;
	before: Position;
	after: Position;
}

/** Differences between two plans from `fromSlot` on, one entry per guard per changed slot. */
export function diffSchedules(before: Schedule, after: Schedule, fromSlot: number): PlanChange[] {
	const changes: PlanChange[] = [];
	const ids = new Set([...Object.keys(before.status), ...Object.keys(after.status)]);
	const end = Math.min(before.slotCount, after.slotCount);
	for (const guardId of ids) {
		for (let t = Math.max(0, fromSlot); t < end; t++) {
			const a = positionAt(before, guardId, t);
			const b = positionAt(after, guardId, t);
			if (!samePosition(a, b)) changes.push({ guardId, slot: t, before: a, after: b });
		}
	}
	return changes.sort((x, y) => x.slot - y.slot);
}

export interface StaffingNeed {
	maxRunSlots: number;
	reliefSlots: number;
	/** Share of a guard's time that can be spent on a stand. */
	utilisation: number;
	/** Guards needed to keep `stands` open all day under the continuous limit. */
	guardsNeeded: number;
}

export function staffingNeed(rules: Rules, stands: number): StaffingNeed {
	const I = Math.max(5, rules.intervalMin);
	const maxRunSlots = Math.max(0, Math.floor(rules.maxContinuousMin / I));
	const reliefSlots = Math.max(1, Math.ceil(rules.minReliefMin / I));
	const utilisation = maxRunSlots === 0 ? 0 : maxRunSlots / (maxRunSlots + reliefSlots);
	const guardsNeeded =
		stands === 0 ? 0 : utilisation === 0 ? Infinity : Math.ceil(stands / utilisation - 1e-9);
	return { maxRunSlots, reliefSlots, utilisation, guardsNeeded };
}

/** Number of open-but-uncovered stands per slot. */
export function gapsBySlot(schedule: Schedule): number[] {
	return schedule.cells.map((row) => row.filter((c) => c === 'uncovered').length);
}

export function guardsOnDuty(schedule: Schedule, slot: number): ID[] {
	return Object.entries(schedule.status)
		.filter(([, states]) => states[slot] && states[slot] !== 'off')
		.map(([id]) => id);
}

export interface AuditResult {
	ok: boolean;
	violations: string[];
}

/**
 * Independent check of a finished schedule against the hard rules. It does not
 * reuse solver internals, so it catches solver bugs as well as stale plans.
 */
export function auditSchedule(
	schedule: Schedule,
	facility: Facility,
	guards: Guard[],
	rules: Rules,
	day: DayPlan
): AuditResult {
	const violations: string[] = [];
	const I = schedule.intervalMin;
	const close = toMinutes(day.close);
	const standById = new Map(facility.stands.map((s) => [s.id, s]));
	const guardById = new Map(guards.map((g) => [g.id, g]));

	for (let t = 0; t < schedule.slotCount; t++) {
		const seen = new Set<ID>();
		for (let s = 0; s < schedule.standIds.length; s++) {
			const guardId = schedule.grid[t][s];
			if (!guardId) continue;
			const label = `${slotLabel(schedule, t)} ${standById.get(schedule.standIds[s])?.name ?? schedule.standIds[s]}`;
			if (seen.has(guardId)) violations.push(`${label}: guard is on two stands at once.`);
			seen.add(guardId);
			if (schedule.cells[t][s] === 'closed')
				violations.push(`${label}: a guard is on a closed stand.`);
			const guard = guardById.get(guardId);
			const stand = standById.get(schedule.standIds[s]);
			if (!guard || !stand) continue;
			if (t >= schedule.frozenSlots && !isQualified(guard, stand, schedule.date)) {
				violations.push(`${label}: ${guard.name} is not qualified.`);
			}
			if (schedule.status[guardId]?.[t] !== 'stand') {
				violations.push(`${label}: ${guard.name}'s status does not say they are on a stand.`);
			}
		}
	}

	for (const [guardId, states] of Object.entries(schedule.status)) {
		const guard = guardById.get(guardId);
		const name = guard?.name ?? guardId;
		let run = 0;
		let gap = 0;
		for (let t = 0; t < states.length; t++) {
			if (states[t] === 'stand') {
				if (gap > 0) run = gap * I >= rules.minReliefMin ? 0 : run + gap * I;
				gap = 0;
				run += I;
				if (run > rules.maxContinuousMin && t >= schedule.frozenSlots) {
					violations.push(
						`${name} has ${run} continuous minutes of surveillance at ${slotLabel(schedule, t)}.`
					);
				}
			} else gap++;
		}

		if (!guard) continue;
		const windows = workWindows(guard, day);
		const tier = minorTierFor(guard, schedule.date, rules);
		let worked = 0;
		for (let t = 0; t < states.length; t++) {
			if (states[t] === 'off') continue;
			const a = slotStartMinute(schedule, t);
			const b = Math.min(a + I, close);
			if (!windows.some((w) => w.start <= a && b <= w.end)) {
				violations.push(`${name} is scheduled at ${toClock(a)} outside their shift.`);
			}
			worked += b - a;
			if (tier) {
				const earliest = tier.earliestStart ? toMinutes(tier.earliestStart) : null;
				const latest = tier.latestEnd ? toMinutes(tier.latestEnd) : null;
				if ((earliest !== null && a < earliest) || (latest !== null && b > latest)) {
					violations.push(
						`${name} (${tier.label}) is scheduled at ${toClock(a)}, outside allowed hours.`
					);
				}
				const cap =
					day.schoolDay && tier.maxSchoolDayMin !== null ? tier.maxSchoolDayMin : tier.maxDailyMin;
				if (cap !== null && worked > cap) {
					violations.push(`${name} (${tier.label}) is scheduled beyond the daily limit.`);
				}
			}
		}
	}
	return { ok: violations.length === 0, violations: [...new Set(violations)] };
}

function workWindows(guard: Guard, day: DayPlan): { start: number; end: number }[] {
	let windows = day.shifts
		.filter((s) => s.guardId === guard.id)
		.map((s) => ({ start: toMinutes(s.start), end: toMinutes(s.end) }))
		.filter((w) => w.end > w.start);
	const events = day.events
		.filter((e) => e.guardId === guard.id && (e.kind === 'leave' || e.kind === 'arrive'))
		.sort((a, b) => a.at - b.at);
	for (const e of events) {
		if (e.kind === 'leave') {
			windows = windows
				.filter((w) => w.start < e.at)
				.map((w) => ({ start: w.start, end: Math.min(w.end, e.at) }));
		} else windows.push({ start: e.at, end: e.until ?? toMinutes(day.close) });
	}
	return windows;
}

/** One-line description of a position for the deck. */
export function describePosition(position: Position, standName: (id: ID) => string): string {
	switch (position.kind) {
		case 'stand':
			return standName(position.standId);
		case 'relief':
			return 'Relief';
		case 'break':
			return 'Break';
		default:
			return 'Off duty';
	}
}

export interface ClosureAdvice {
	standId: ID;
	from: number;
	to: number;
	reason: 'understaffed' | 'no-qualified' | 'scheduled';
	text: string;
}

/** Closure windows from `fromSlot` onwards, as minutes, for the deck banner. */
export function closureAdvice(
	schedule: Schedule,
	fromSlot: number,
	standName: (id: ID) => string
): ClosureAdvice[] {
	return schedule.closures
		.filter((c) => c.toSlot > fromSlot && c.reason !== 'scheduled')
		.map((c) => {
			const from = slotStartMinute(schedule, Math.max(c.fromSlot, fromSlot));
			const to = slotStartMinute(schedule, c.toSlot);
			const why =
				c.reason === 'no-qualified' ? 'no certified guard on duty' : 'not enough rested guards';
			return {
				standId: c.standId,
				from,
				to,
				reason: c.reason,
				text: `Close ${standName(c.standId)} ${toClock(from)}–${toClock(to)} (${why})`
			};
		});
}
