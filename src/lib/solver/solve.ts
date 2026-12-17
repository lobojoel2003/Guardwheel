import { hashString } from '../domain/ids.ts';
import { certStatus } from '../domain/rules.ts';
import { toClock } from '../domain/time.ts';
import type { CellState, Closure, ID, Issue, Schedule, SlotState } from '../domain/types.ts';
import { placeBreaks } from './breaks.ts';
import { BREAK, OFF, REST, buildContext, type Ctx, type SolveInput } from './context.ts';
import { contIfWorking, initialState, step } from './cost.ts';
import { greedy } from './greedy.ts';
import { improve } from './improve.ts';
import { createRng } from './rng.ts';

export type { SolveInput } from './context.ts';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Builds (or rebuilds) the rotation for one day.
 *
 * 1. Availability: shifts, early departures, call-ins and minor work-hour rules.
 * 2. Meal breaks placed where the deck can best spare a guard.
 * 3. A slot-by-slot optimal assignment that pushes guards around the wheel.
 * 4. Local search that closes coverage gaps without breaking the 60-minute rule.
 */
export function solve(input: SolveInput): Schedule {
	const started = now();
	const ctx = buildContext(input);
	placeBreaks(ctx);
	const seed = input.seed ?? hashString(`${input.day.date}|${input.facility.name}`);
	const rng = createRng(seed);
	let rows = greedy(ctx);
	rows = improve(ctx, rows, rng, input.effort ?? 1);
	rows = legalize(ctx, rows);
	return toSchedule(ctx, rows, input, seed, now() - started);
}

/** Safety net: drops any assignment that would break the continuous limit. */
function legalize(ctx: Ctx, rows: Int16Array[]): Int16Array[] {
	for (let g = 0; g < ctx.G; g++) {
		const st = initialState(ctx);
		for (let t = 0; t < ctx.T; t++) {
			let pos = rows[g][t];
			if (t >= ctx.F && pos >= 0) {
				if (contIfWorking(ctx, st) > ctx.maxContinuousMin || !ctx.qual[g][pos]) {
					pos = REST;
					rows[g][t] = REST;
				}
			}
			step(ctx, st, pos);
		}
	}
	return rows;
}

function toSchedule(
	ctx: Ctx,
	rows: Int16Array[],
	input: SolveInput,
	seed: number,
	solveMs: number
): Schedule {
	const { T, S, G, stands, guards } = ctx;
	const standIds = stands.map((s) => s.id);
	const grid: (ID | null)[][] = [];
	const cells: CellState[][] = [];
	for (let t = 0; t < T; t++) {
		grid.push(new Array<ID | null>(S).fill(null));
		cells.push(new Array<CellState>(S).fill('closed'));
	}
	const status: Record<ID, SlotState[]> = {};
	const surveillanceMin: Record<ID, number> = {};
	const longestRunMin: Record<ID, number> = {};
	let rotations = 0;
	let maxContinuous = 0;

	for (let g = 0; g < G; g++) {
		const id = guards[g].id;
		const states: SlotState[] = [];
		const st = initialState(ctx);
		let longest = 0;
		for (let t = 0; t < T; t++) {
			const pos = rows[g][t];
			if (pos >= 0) {
				grid[t][pos] = id;
				states.push('stand');
			} else if (pos === REST) states.push('relief');
			else if (pos === BREAK) states.push('break');
			else states.push('off');
			if (t > 0 && pos >= 0 && rows[g][t - 1] !== pos) rotations++;
			step(ctx, st, pos);
			if (pos >= 0) longest = Math.max(longest, st.cont);
		}
		status[id] = states;
		surveillanceMin[id] = st.surv * ctx.I;
		longestRunMin[id] = longest;
		maxContinuous = Math.max(maxContinuous, longest);
	}

	let covered = 0;
	let uncovered = 0;
	let closed = 0;
	for (let t = 0; t < T; t++) {
		for (let s = 0; s < S; s++) {
			if (!ctx.open[t][s]) {
				cells[t][s] = 'closed';
				closed++;
			} else if (grid[t][s]) {
				cells[t][s] = 'covered';
				covered++;
			} else {
				cells[t][s] = 'uncovered';
				uncovered++;
			}
		}
	}

	const closures = findClosures(ctx, cells);
	const issues: Issue[] = [
		...ctx.issues,
		...rosterIssues(ctx, input),
		...closureIssues(ctx, closures)
	];

	return {
		date: ctx.date,
		start: ctx.start,
		intervalMin: ctx.I,
		slotCount: T,
		standIds,
		grid,
		cells,
		status,
		frozenSlots: ctx.F,
		generatedAt: new Date().toISOString(),
		seed,
		revision: (input.previous?.revision ?? 0) + 1,
		closures,
		issues,
		metrics: {
			coveragePct: covered + uncovered === 0 ? 100 : (covered / (covered + uncovered)) * 100,
			coveredCells: covered,
			uncoveredCells: uncovered,
			closedCells: closed,
			maxContinuousMin: maxContinuous,
			surveillanceMin,
			longestRunMin,
			rotations,
			solveMs: Math.round(solveMs)
		}
	};
}

function findClosures(ctx: Ctx, cells: CellState[][]): Closure[] {
	const closures: Closure[] = [];
	for (let s = 0; s < ctx.S; s++) {
		let t = 0;
		while (t < ctx.T) {
			const reason = closureReason(ctx, cells, t, s);
			if (!reason) {
				t++;
				continue;
			}
			const from = t;
			while (t < ctx.T && closureReason(ctx, cells, t, s) === reason) t++;
			closures.push({ standId: ctx.stands[s].id, fromSlot: from, toSlot: t, reason });
		}
	}
	return closures.sort((a, b) => a.fromSlot - b.fromSlot);
}

function closureReason(
	ctx: Ctx,
	cells: CellState[][],
	t: number,
	s: number
): Closure['reason'] | null {
	if (cells[t][s] === 'closed') return ctx.closedReason[t][s] === 2 ? 'scheduled' : null;
	if (cells[t][s] !== 'uncovered') return null;
	for (let g = 0; g < ctx.G; g++) {
		if (ctx.avail[g][t] && !ctx.onBreak[g][t] && ctx.qual[g][s]) return 'understaffed';
	}
	return 'no-qualified';
}

function closureIssues(ctx: Ctx, closures: Closure[]): Issue[] {
	const issues: Issue[] = [];
	for (const c of closures) {
		if (c.reason === 'scheduled' || c.toSlot <= ctx.F) continue;
		const stand = ctx.stands.find((s) => s.id === c.standId);
		const from = toClock(ctx.start + c.fromSlot * ctx.I);
		const to = toClock(Math.min(ctx.close, ctx.start + c.toSlot * ctx.I));
		issues.push({
			severity: 'critical',
			code: c.reason === 'no-qualified' ? 'zone-no-qualified' : 'zone-uncovered',
			message:
				c.reason === 'no-qualified'
					? `Close ${stand?.name ?? c.standId} ${from}–${to}: no guard on duty holds its required certifications.`
					: `Close ${stand?.name ?? c.standId} ${from}–${to}: not enough rested guards to keep it open.`,
			standId: c.standId,
			slot: c.fromSlot
		});
	}
	return issues;
}

function rosterIssues(ctx: Ctx, input: SolveInput): Issue[] {
	const issues: Issue[] = [];
	const rosterIds = new Set(input.day.shifts.map((s) => s.guardId));
	const certName = (id: string) =>
		input.certTypes?.find((c) => c.id === id)?.name ?? id.replace(/[-_]/g, ' ');
	for (let g = 0; g < ctx.G; g++) {
		const guard = ctx.guards[g];
		if (!rosterIds.has(guard.id)) continue;
		for (const cert of guard.certs) {
			const status = certStatus(guard, cert.certId, ctx.date);
			if (status === 'expired') {
				issues.push({
					severity: 'serious',
					code: 'cert-expired',
					message: `${guard.name}'s ${certName(cert.certId)} certification expired on ${cert.expires}.`,
					guardId: guard.id
				});
			} else if (status === 'expiring') {
				issues.push({
					severity: 'info',
					code: 'cert-expiring',
					message: `${guard.name}'s ${certName(cert.certId)} certification expires on ${cert.expires}.`,
					guardId: guard.id
				});
			}
		}
		if (ctx.availSlots[g] > 0 && !ctx.qual[g].some((q) => q === 1)) {
			issues.push({
				severity: 'warning',
				code: 'guard-unqualified',
				message: `${guard.name} is on the roster but is not qualified for any stand.`,
				guardId: guard.id
			});
		}
	}
	return issues;
}

/** Re-plans after a staffing change, freezing every slot that has already started. */
export function replan(input: SolveInput & { fromMinute: number }): Schedule {
	return solve(input);
}

export { REST, BREAK, OFF };
