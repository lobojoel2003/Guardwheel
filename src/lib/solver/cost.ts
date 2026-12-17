import { BREAK, OFF, REST, type Ctx } from './context.ts';

/** Preference weights. Coverage weights (>= 10 000) always dominate these. */
export const W = {
	stay: 30,
	move: 18,
	walk: 0.4,
	entry: 8,
	restEarly: 14,
	restIdle: 4,
	fromOff: 2,
	fatigue: 28,
	fairness: 4,
	stabilityNow: 90,
	stabilitySoon: 30,
	stabilityLater: 10
} as const;

/** Per-guard surveillance state carried from slot to slot. */
export interface GuardState {
	/** Minutes of surveillance since the last qualifying relief (gaps shorter than relief count). */
	cont: number;
	/** Consecutive slots off surveillance. */
	off: number;
	prev: number;
	surv: number;
}

export function initialState(ctx: Ctx): GuardState {
	return { cont: 0, off: ctx.reliefSlots, prev: OFF, surv: 0 };
}

/** Continuous minutes the guard would have after working slot t from this state. */
export function contIfWorking(ctx: Ctx, st: GuardState): number {
	let cont = st.cont;
	if (st.off >= ctx.reliefSlots) cont = 0;
	else if (st.off > 0 && cont > 0) cont += st.off * ctx.I;
	return cont + ctx.I;
}

/** Advances the state by one slot. */
export function step(ctx: Ctx, st: GuardState, pos: number): void {
	if (pos >= 0) {
		st.cont = contIfWorking(ctx, st);
		st.off = 0;
		st.surv++;
	} else {
		st.off++;
		if (st.off >= ctx.reliefSlots) st.cont = 0;
	}
	st.prev = pos;
}

function stability(ctx: Ctx, g: number, t: number, pos: number): number {
	const plan = ctx.prevPlan;
	if (!plan || t < ctx.F) return 0;
	if (plan[g][t] !== pos) return 0;
	const bonus = t === ctx.F ? W.stabilityNow : t < ctx.F + 4 ? W.stabilitySoon : W.stabilityLater;
	return pos >= 0 ? -bonus : -bonus / 2;
}

/** Preference cost of guard g taking `pos` at slot t, given its state before t. */
export function transitionCost(
	ctx: Ctx,
	g: number,
	t: number,
	st: GuardState,
	pos: number
): number {
	const prev = st.prev;
	if (pos >= 0) {
		let c = ctx.scarcity[g][pos] + stability(ctx, g, t, pos);
		if (prev >= 0) {
			if (pos === ctx.nextOpen[t][prev]) c += 0;
			else if (pos === prev) c += W.stay;
			else c += W.move + W.walk * ctx.dist[prev][pos];
		} else if (pos !== ctx.entry[t]) {
			c += W.entry + W.walk * 0.5 * ctx.entryDist[pos];
		}
		c += (W.fairness * (2 * st.surv + 1)) / Math.max(1, ctx.availSlots[g]);
		return c;
	}
	if (pos === REST) {
		let c = stability(ctx, g, t, pos);
		if (prev >= 0) {
			c += ctx.wraps[t][prev] || ctx.nextOpen[t][prev] < 0 ? 0 : W.restEarly;
			const ratio = st.cont / Math.max(1, ctx.maxContinuousMin);
			c -= W.fatigue * ratio * ratio;
		} else if (prev === REST) {
			c += st.off < ctx.reliefSlots ? 0 : W.restIdle;
		} else {
			c += W.fromOff;
		}
		return c;
	}
	return 0;
}

/**
 * Full preference cost of one guard's timeline, or Infinity when it breaks the
 * continuous-surveillance limit after the frozen history.
 */
export function guardCost(ctx: Ctx, g: number, row: Int16Array): number {
	const st = initialState(ctx);
	let total = 0;
	for (let t = 0; t < ctx.T; t++) {
		const pos = row[t];
		if (t >= ctx.F) {
			if (pos >= 0 && contIfWorking(ctx, st) > ctx.maxContinuousMin) return Infinity;
			total += transitionCost(ctx, g, t, st, pos);
		}
		step(ctx, st, pos);
	}
	return total;
}

/** Position a guard holds when not on a stand at slot t. */
export function idlePosition(ctx: Ctx, g: number, t: number): number {
	if (t < ctx.F) return ctx.frozen[g][t];
	if (!ctx.avail[g][t]) return OFF;
	if (ctx.onBreak[g][t]) return BREAK;
	return REST;
}
