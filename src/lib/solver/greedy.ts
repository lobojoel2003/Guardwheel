import { REST, type Ctx } from './context.ts';
import { contIfWorking, idlePosition, initialState, step, transitionCost } from './cost.ts';
import { hungarian } from './hungarian.ts';

/** Larger than any coverage weight: marks an assignment that is not allowed. */
const FORBIDDEN = 1e14;

/**
 * How many slots in a row a guard can still work from slot t before the
 * continuous-surveillance limit forces relief, and whether that matters
 * (it does not if the shift or a meal break ends the run first).
 */
function runway(
	ctx: Ctx,
	g: number,
	t: number,
	contBefore: number
): { canWork: number; bound: boolean } {
	const canWork = Math.max(0, Math.floor((ctx.maxContinuousMin - contBefore) / ctx.I));
	let free = 0;
	for (let u = t; u < ctx.T && ctx.avail[g][u] && !ctx.onBreak[g][u]; u++) free++;
	return { canWork, bound: free > canWork };
}

/**
 * Builds the wheel slot by slot. Each slot is an optimal assignment problem:
 * cover the most important open stands first, then prefer pushing every guard
 * one stand forward around the wheel, resting tired guards and keeping
 * specialists free for the stands only they can work.
 *
 * Relief is staggered by deadline: if more guards will hit the 60-minute wall
 * in the next few slots than can be relieved one or two at a time, some of
 * them are rested now, so gaps never stack up on the same rotation.
 */
export function greedy(ctx: Ctx): Int16Array[] {
	const { T, S, G, F } = ctx;
	const rows = Array.from({ length: G }, () => new Int16Array(T));
	const states = Array.from({ length: G }, () => initialState(ctx));

	for (let t = 0; t < F; t++) {
		for (let g = 0; g < G; g++) {
			rows[g][t] = ctx.frozen[g][t];
			step(ctx, states[g], rows[g][t]);
		}
	}

	for (let t = F; t < T; t++) {
		const free: number[] = [];
		for (let g = 0; g < G; g++) {
			if (ctx.avail[g][t] && !ctx.onBreak[g][t]) free.push(g);
			else rows[g][t] = idlePosition(ctx, g, t);
		}
		const openStands: number[] = [];
		for (let s = 0; s < S; s++) if (ctx.open[t][s]) openStands.push(s);

		const R = free.length;
		const O = openStands.length;
		if (R > 0) {
			if (O === 0) {
				for (const g of free) rows[g][t] = REST;
			} else {
				// Deadline pressure: guards already into a run that the limit will cut short.
				const tired = new Uint8Array(R);
				const horizonCount = new Int32Array(ctx.maxRun + 2);
				for (let i = 0; i < R; i++) {
					const g = free[i];
					const before = contIfWorking(ctx, states[g]) - ctx.I;
					const { canWork, bound } = runway(ctx, g, t, before);
					if (bound && canWork < ctx.maxRun) {
						tired[i] = 1;
						horizonCount[Math.min(ctx.maxRun + 1, canWork + 1)]++;
					}
				}
				let mustRest = 0;
				let cumulative = 0;
				let eligible = 0;
				for (let h = 1; h <= ctx.maxRun + 1; h++) {
					cumulative += horizonCount[h];
					mustRest = Math.max(mustRest, Math.ceil((cumulative * ctx.reliefSlots) / h));
				}
				for (let i = 0; i < R; i++) eligible += tired[i];
				mustRest = Math.min(mustRest, eligible);

				const n = R + O;
				const cost: number[][] = [];
				for (let i = 0; i < n; i++) {
					const row = new Array<number>(n).fill(0);
					if (i < R) {
						const g = free[i];
						const st = states[g];
						const canWork = contIfWorking(ctx, st) <= ctx.maxContinuousMin;
						for (let j = 0; j < O; j++) {
							const s = openStands[j];
							row[j] =
								canWork && ctx.qual[g][s]
									? -ctx.weight[s] + transitionCost(ctx, g, t, st, s)
									: FORBIDDEN;
						}
						const rest = transitionCost(ctx, g, t, st, REST);
						for (let j = O; j < n; j++) {
							row[j] = j < O + mustRest && !tired[i] ? FORBIDDEN : rest;
						}
					} else {
						for (let j = O; j < O + mustRest; j++) row[j] = FORBIDDEN;
					}
					cost.push(row);
				}
				const assignment = hungarian(cost);
				for (let i = 0; i < R; i++) {
					const g = free[i];
					const j = assignment[i];
					rows[g][t] = j >= 0 && j < O && cost[i][j] < FORBIDDEN / 2 ? openStands[j] : REST;
				}
			}
		}
		for (let g = 0; g < G; g++) step(ctx, states[g], rows[g][t]);
	}
	return rows;
}
