import { distance } from '../domain/geometry.ts';
import { isQualified, minorTierFor, validateRules } from '../domain/rules.ts';
import { toClock, toMinutes, formatDuration } from '../domain/time.ts';
import type {
	CertType,
	DayPlan,
	Facility,
	Guard,
	ID,
	Issue,
	MinorTier,
	Rules,
	Schedule,
	Stand
} from '../domain/types.ts';

/** Position codes used inside the solver. Non-negative values are stand indexes. */
export const REST = -1;
export const BREAK = -2;
export const OFF = -3;
export const UNKNOWN = -9;

export interface SolveInput {
	facility: Facility;
	guards: Guard[];
	rules: Rules;
	day: DayPlan;
	/** The plan in force; kept stable where possible and used as history. */
	previous?: Schedule | null;
	/** Re-plan from this minute; earlier slots are copied from `previous`. */
	fromMinute?: number | null;
	seed?: number;
	/** Multiplier on local-search effort (default 1). */
	effort?: number;
	/** Certification names for messages (ids are shown otherwise). */
	certTypes?: CertType[];
}

interface Window {
	start: number;
	end: number;
}

export interface BreakNeed {
	g: number;
	slots: number;
	earliest: number;
	latest: number;
	/** Break slots already taken in the frozen history for this need. */
	taken: number;
	/** Slot index where an ongoing frozen break must continue, or -1. */
	continueAt: number;
	label: string;
}

export interface Ctx {
	date: string;
	start: number;
	close: number;
	I: number;
	T: number;
	S: number;
	G: number;
	stands: Stand[];
	guards: Guard[];
	/** open[t][s] */
	open: Uint8Array[];
	/** Why a stand is closed at a slot: 0 open, 1 outside stand hours, 2 closed on deck. */
	closedReason: Uint8Array[];
	/** Coverage weight: higher for stands that must stay open longest. */
	weight: Float64Array;
	/** qual[g][s] */
	qual: Uint8Array[];
	/** avail[g][t]: on shift and allowed to work. */
	avail: Uint8Array[];
	/** onBreak[g][t]: scheduled meal break. */
	onBreak: Uint8Array[];
	maxContinuousMin: number;
	maxRun: number;
	reliefSlots: number;
	/** dist[s][s2] in metres. */
	dist: Float64Array[];
	/** Metres from the break room to each stand. */
	entryDist: Float64Array;
	/** nextOpen[t][s]: stand a guard at s pushes to at slot t, or -1. */
	nextOpen: Int16Array[];
	/** wraps[t][s]: the push from s wraps past the end of the wheel. */
	wraps: Uint8Array[];
	/** entry[t]: first open stand of the wheel at t, or -1. */
	entry: Int16Array;
	scarcity: Float64Array[];
	availSlots: Int32Array;
	/** Slots before F are history and never change. */
	F: number;
	/** frozen[g][t] for t < F. */
	frozen: Int16Array[];
	/** Previous plan positions, for stability (UNKNOWN when none). */
	prevPlan: Int16Array[] | null;
	prevBreakStart: Int32Array;
	breakNeeds: BreakNeed[];
	issues: Issue[];
}

/** Coverage weights are lexicographic: one slot of a higher stand outweighs all lower ones. */
const BASE_WEIGHT = 10_000;

function guardWindows(
	guard: Guard,
	day: DayPlan,
	tier: MinorTier | null,
	issues: Issue[]
): Window[] {
	let windows: Window[] = [];
	for (const shift of day.shifts) {
		if (shift.guardId !== guard.id) continue;
		const start = toMinutes(shift.start);
		const end = toMinutes(shift.end);
		if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
			issues.push({
				severity: 'warning',
				code: 'shift-invalid',
				message: `${guard.name}'s shift ${shift.start}–${shift.end} is not a valid time range and was ignored.`,
				guardId: guard.id
			});
			continue;
		}
		windows.push({ start, end });
	}

	const events = day.events
		.filter((e) => e.guardId === guard.id && (e.kind === 'leave' || e.kind === 'arrive'))
		.sort((a, b) => a.at - b.at);
	for (const event of events) {
		if (event.kind === 'leave') {
			windows = windows
				.filter((w) => w.start < event.at)
				.map((w) => ({ start: w.start, end: Math.min(w.end, event.at) }))
				.filter((w) => w.end > w.start);
		} else {
			const until = event.until ?? toMinutes(day.close);
			if (until > event.at) windows.push({ start: event.at, end: until });
		}
	}

	windows.sort((a, b) => a.start - b.start);
	// Merge overlapping windows.
	const merged: Window[] = [];
	for (const w of windows) {
		const last = merged[merged.length - 1];
		if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
		else merged.push({ ...w });
	}
	windows = merged;

	if (tier) {
		const earliest = tier.earliestStart ? toMinutes(tier.earliestStart) : null;
		const latest = tier.latestEnd ? toMinutes(tier.latestEnd) : null;
		const before = windows.reduce((s, w) => s + (w.end - w.start), 0);
		if (earliest !== null || latest !== null) {
			windows = windows
				.map((w) => ({
					start: earliest !== null ? Math.max(w.start, earliest) : w.start,
					end: latest !== null ? Math.min(w.end, latest) : w.end
				}))
				.filter((w) => w.end > w.start);
			const after = windows.reduce((s, w) => s + (w.end - w.start), 0);
			if (after < before) {
				issues.push({
					severity: 'serious',
					code: 'minor-hours',
					message: `${guard.name} (${tier.label}) can only work ${tier.earliestStart ?? 'any time'}–${tier.latestEnd ?? 'close'}; the shift was shortened to fit.`,
					guardId: guard.id
				});
			}
		}
		const cap =
			day.schoolDay && tier.maxSchoolDayMin !== null ? tier.maxSchoolDayMin : tier.maxDailyMin;
		if (cap !== null) {
			let used = 0;
			const capped: Window[] = [];
			for (const w of windows) {
				const room = cap - used;
				if (room <= 0) break;
				const len = Math.min(room, w.end - w.start);
				capped.push({ start: w.start, end: w.start + len });
				used += len;
			}
			const total = windows.reduce((s, w) => s + (w.end - w.start), 0);
			if (total > cap) {
				issues.push({
					severity: 'serious',
					code: 'minor-cap',
					message: `${guard.name} (${tier.label}) is limited to ${formatDuration(cap)}${day.schoolDay ? ' on a school day' : ' per day'}; scheduled ${formatDuration(total)}, so the plan ends their shift at ${toClock(capped[capped.length - 1]?.end ?? 0)}.`,
					guardId: guard.id
				});
			}
			windows = capped;
		}
	}
	return windows;
}

function standClosures(day: DayPlan, standId: ID): Window[] {
	const events = day.events
		.filter((e) => e.standId === standId && (e.kind === 'close' || e.kind === 'reopen'))
		.sort((a, b) => a.at - b.at);
	const closed: Window[] = [];
	let openSince: number | null = null;
	for (const e of events) {
		if (e.kind === 'close' && openSince === null) openSince = e.at;
		else if (e.kind === 'reopen' && openSince !== null) {
			closed.push({ start: openSince, end: e.at });
			openSince = null;
		}
	}
	if (openSince !== null) closed.push({ start: openSince, end: 24 * 60 });
	return closed;
}

/** Orders stands by the wheel, appending any not listed. */
export function wheelStands(facility: Facility): Stand[] {
	const byId = new Map(facility.stands.map((s) => [s.id, s]));
	const ordered: Stand[] = [];
	for (const id of facility.wheelOrder) {
		const stand = byId.get(id);
		if (stand && !ordered.includes(stand)) ordered.push(stand);
	}
	for (const stand of facility.stands) if (!ordered.includes(stand)) ordered.push(stand);
	return ordered;
}

/** Closure rank per stand id: 0 closes first. Stands not listed close first, in wheel order. */
export function closureRanks(facility: Facility, stands: Stand[]): Map<ID, number> {
	const listed = facility.closureOrder.filter((id) => stands.some((s) => s.id === id));
	const unlisted = stands.filter((s) => !listed.includes(s.id)).map((s) => s.id);
	const order = [...unlisted, ...listed];
	return new Map(order.map((id, i) => [id, i]));
}

export function buildContext(input: SolveInput): Ctx {
	const { facility, rules, day } = input;
	const issues: Issue[] = [];
	for (const message of validateRules(rules)) {
		issues.push({ severity: 'critical', code: 'rules', message });
	}

	const I = Math.max(5, Math.round(rules.intervalMin));
	const start = toMinutes(day.open);
	const close = toMinutes(day.close);
	if (Number.isNaN(start) || Number.isNaN(close) || close <= start) {
		throw new Error(`Operating hours ${day.open}–${day.close} are not valid.`);
	}
	const T = Math.ceil((close - start) / I);
	const stands = wheelStands(facility);
	const S = stands.length;
	const guards = input.guards.filter((g) => g.active);
	const G = guards.length;

	const slotStart = (t: number) => start + t * I;
	const slotEnd = (t: number) => Math.min(start + (t + 1) * I, close);

	// Stand hours and closures.
	const open: Uint8Array[] = [];
	const closedReason: Uint8Array[] = [];
	const closures = stands.map((s) => standClosures(day, s.id));
	for (let t = 0; t < T; t++) {
		const row = new Uint8Array(S);
		const reason = new Uint8Array(S);
		for (let s = 0; s < S; s++) {
			const stand = stands[s];
			const from = stand.openFrom ? toMinutes(stand.openFrom) : null;
			const until = stand.openUntil ? toMinutes(stand.openUntil) : null;
			let ok = true;
			if (from !== null && !Number.isNaN(from) && slotStart(t) < from) ok = false;
			if (until !== null && !Number.isNaN(until) && slotEnd(t) > until) ok = false;
			if (!ok) reason[s] = 1;
			if (ok && closures[s].some((w) => slotStart(t) < w.end && slotEnd(t) > w.start)) {
				ok = false;
				reason[s] = 2;
			}
			row[s] = ok ? 1 : 0;
		}
		open.push(row);
		closedReason.push(reason);
	}

	const ranks = closureRanks(facility, stands);
	const weight = new Float64Array(S);
	for (let s = 0; s < S; s++) {
		const rank = ranks.get(stands[s].id) ?? 0;
		weight[s] = BASE_WEIGHT * 2 ** Math.min(rank, 24);
	}

	// Availability and qualification.
	const avail: Uint8Array[] = [];
	const qual: Uint8Array[] = [];
	const windowsByGuard: Window[][] = [];
	for (const guard of guards) {
		const tier = minorTierFor(guard, day.date, rules);
		const windows = guardWindows(guard, day, tier, issues);
		windowsByGuard.push(windows);
		const row = new Uint8Array(T);
		for (let t = 0; t < T; t++) {
			const a = slotStart(t);
			const b = slotEnd(t);
			row[t] = windows.some((w) => w.start <= a && b <= w.end) ? 1 : 0;
		}
		avail.push(row);
		const q = new Uint8Array(S);
		for (let s = 0; s < S; s++) q[s] = isQualified(guard, stands[s], day.date) ? 1 : 0;
		qual.push(q);
	}

	const availSlots = new Int32Array(G);
	for (let g = 0; g < G; g++) availSlots[g] = avail[g].reduce((n, v) => n + v, 0);

	// Distances.
	const dist: Float64Array[] = [];
	for (let s = 0; s < S; s++) {
		const row = new Float64Array(S);
		for (let s2 = 0; s2 < S; s2++) row[s2] = distance(stands[s].pos, stands[s2].pos);
		dist.push(row);
	}
	const entryDist = new Float64Array(S);
	for (let s = 0; s < S; s++) entryDist[s] = distance(facility.breakRoom, stands[s].pos);

	// Wheel successors among open stands.
	const nextOpen: Int16Array[] = [];
	const wraps: Uint8Array[] = [];
	const entry = new Int16Array(T).fill(-1);
	for (let t = 0; t < T; t++) {
		const nx = new Int16Array(S).fill(-1);
		const wr = new Uint8Array(S);
		for (let s = 0; s < S; s++) {
			for (let k = 1; k <= S; k++) {
				const cand = (s + k) % S;
				if (open[t][cand]) {
					nx[s] = cand;
					wr[s] = s + k >= S ? 1 : 0;
					break;
				}
			}
		}
		for (let s = 0; s < S; s++) {
			if (open[t][s]) {
				entry[t] = s;
				break;
			}
		}
		nextOpen.push(nx);
		wraps.push(wr);
	}

	// Scarcity: using a guard on an easy stand costs more when they hold a rare qualification.
	const qualCount = new Int32Array(S);
	for (let s = 0; s < S; s++) {
		for (let g = 0; g < G; g++) if (qual[g][s] && availSlots[g] > 0) qualCount[s]++;
	}
	const scarcity: Float64Array[] = [];
	for (let g = 0; g < G; g++) {
		const row = new Float64Array(S);
		for (let s = 0; s < S; s++) {
			let c = 0;
			for (let s2 = 0; s2 < S; s2++) {
				if (s2 !== s && qual[g][s2] && qualCount[s2] > 0 && qualCount[s2] < qualCount[s]) {
					c += 1 / qualCount[s2];
				}
			}
			row[s] = 15 * c;
		}
		scarcity.push(row);
	}

	for (let s = 0; s < S; s++) {
		if (qualCount[s] === 0) {
			issues.push({
				severity: 'critical',
				code: 'no-qualified-guard',
				message: `Nobody on today's roster holds every certification ${stands[s].name} requires.`,
				standId: stands[s].id
			});
		}
	}

	const maxRun = Math.floor(rules.maxContinuousMin / I);
	const reliefSlots = Math.max(1, Math.ceil(rules.minReliefMin / I));

	// History and stability from the previous plan.
	const previous = input.previous ?? null;
	const compatible =
		previous !== null &&
		previous.start === start &&
		previous.intervalMin === I &&
		previous.slotCount === T &&
		previous.date === day.date;
	if (previous && !compatible) {
		issues.push({
			severity: 'info',
			code: 'replan-fresh',
			message:
				'Operating hours or the rotation interval changed, so the wheel was rebuilt from the start of the day.'
		});
	}
	let F = 0;
	if (compatible && input.fromMinute !== null && input.fromMinute !== undefined) {
		F = Math.max(0, Math.min(T, Math.floor((input.fromMinute - start) / I)));
	}

	const prevPositions: Int16Array[] | null = compatible ? [] : null;
	if (compatible && previous && prevPositions) {
		const prevStandIdx = new Map(previous.standIds.map((id, i) => [id, i]));
		const map = stands.map((s) => prevStandIdx.get(s.id) ?? -1);
		for (let g = 0; g < G; g++) {
			const id = guards[g].id;
			const row = new Int16Array(T).fill(UNKNOWN);
			const status = previous.status[id];
			for (let t = 0; t < T; t++) {
				const st = status?.[t];
				if (!st) {
					row[t] = OFF;
					continue;
				}
				if (st === 'stand') {
					row[t] = UNKNOWN;
					const prow = previous.grid[t];
					for (let s = 0; s < S; s++) {
						if (map[s] >= 0 && prow[map[s]] === id) {
							row[t] = s;
							break;
						}
					}
					if (row[t] === UNKNOWN) row[t] = REST;
				} else row[t] = st === 'relief' ? REST : st === 'break' ? BREAK : OFF;
			}
			prevPositions.push(row);
		}
	}

	const frozen: Int16Array[] = [];
	for (let g = 0; g < G; g++) {
		const row = new Int16Array(T).fill(OFF);
		if (prevPositions) for (let t = 0; t < F; t++) row[t] = prevPositions[g][t];
		frozen.push(row);
	}

	const prevBreakStart = new Int32Array(G).fill(-1);
	if (prevPositions) {
		for (let g = 0; g < G; g++) {
			for (let t = 0; t < T; t++) {
				if (prevPositions[g][t] === BREAK) {
					prevBreakStart[g] = t;
					break;
				}
			}
		}
	}

	// Break requirements.
	const onBreak: Uint8Array[] = [];
	for (let g = 0; g < G; g++) {
		const row = new Uint8Array(T);
		for (let t = 0; t < F; t++) if (frozen[g][t] === BREAK) row[t] = 1;
		onBreak.push(row);
	}
	const breakNeeds: BreakNeed[] = [];
	for (let g = 0; g < G; g++) {
		const guard = guards[g];
		const tier = minorTierFor(guard, day.date, rules);
		let after: number | null = null;
		let duration = 0;
		let label = '';
		if (tier && tier.breakAfterMin !== null) {
			after = tier.breakAfterMin;
			duration = tier.breakDurationMin;
			label = `${tier.label} meal break`;
		} else if (rules.adultBreak.enabled) {
			after = rules.adultBreak.afterMin;
			duration = rules.adultBreak.durationMin;
			label = 'meal break';
		}
		if (after === null || duration <= 0) continue;
		// Contiguous availability runs.
		let t = 0;
		while (t < T) {
			if (!avail[g][t]) {
				t++;
				continue;
			}
			const a0 = t;
			while (t < T && avail[g][t]) t++;
			const a1 = t - 1;
			const runMin = (a1 - a0 + 1) * I;
			if (runMin <= after) continue;
			const slots = Math.ceil(duration / I);
			const latest = Math.min(a0 + Math.floor(after / I), a1 - slots);
			const earliest = Math.min(latest, a0 + Math.max(1, Math.floor(after / (2 * I))));
			let taken = 0;
			let continueAt = -1;
			for (let k = a0; k <= a1 && k < F; k++) if (frozen[g][k] === BREAK) taken++;
			if (taken > 0 && taken < slots && F > 0 && F <= a1 && frozen[g][F - 1] === BREAK) {
				continueAt = F;
			}
			if (latest < a0 + 1) {
				issues.push({
					severity: 'warning',
					code: 'break-unfit',
					message: `${guard.name}'s ${label} does not fit inside their shift.`,
					guardId: guard.id
				});
				continue;
			}
			breakNeeds.push({ g, slots, earliest, latest, taken, continueAt, label });
		}
	}

	return {
		date: day.date,
		start,
		close,
		I,
		T,
		S,
		G,
		stands,
		guards,
		open,
		closedReason,
		weight,
		qual,
		avail,
		onBreak,
		maxContinuousMin: rules.maxContinuousMin,
		maxRun,
		reliefSlots,
		dist,
		entryDist,
		nextOpen,
		wraps,
		entry,
		scarcity,
		availSlots,
		F,
		frozen,
		prevPlan: prevPositions,
		prevBreakStart,
		breakNeeds,
		issues
	};
}
