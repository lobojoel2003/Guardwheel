import type { Ctx } from './context.ts';

/**
 * Places meal breaks before rotations are built. Each break goes where the
 * deck can best spare a guard: the slot window with the most spare guards
 * relative to open stands, staggered so breaks do not stack up.
 */
export function placeBreaks(ctx: Ctx): void {
	const { T, S, G, F, avail, onBreak, open, breakNeeds, issues, guards } = ctx;
	const utilisation = ctx.maxRun > 0 ? ctx.maxRun / (ctx.maxRun + ctx.reliefSlots) : 1;

	const supply = new Float64Array(T);
	const demand = new Float64Array(T);
	const concurrent = new Int32Array(T);
	for (let t = 0; t < T; t++) {
		let d = 0;
		for (let s = 0; s < S; s++) d += open[t][s];
		demand[t] = d / utilisation;
		let n = 0;
		for (let g = 0; g < G; g++) if (avail[g][t] && !onBreak[g][t]) n++;
		supply[t] = n;
	}

	const needs = [...breakNeeds].sort(
		(a, b) => a.latest - b.latest || a.latest - a.earliest - (b.latest - b.earliest)
	);

	for (const need of needs) {
		const { g, slots } = need;
		if (need.taken >= slots) continue;

		if (need.continueAt >= 0) {
			// A break already under way when the plan was rebuilt keeps going.
			const remaining = slots - need.taken;
			for (let k = 0; k < remaining && need.continueAt + k < T; k++) {
				const t = need.continueAt + k;
				if (!avail[g][t]) break;
				onBreak[g][t] = 1;
				supply[t]--;
				concurrent[t]++;
			}
			continue;
		}
		if (need.taken > 0) continue; // A partial break in history counts as taken.

		const earliest = Math.max(need.earliest, F);
		const latest = need.latest;
		const mid = (need.earliest + need.latest) / 2;
		let best = -1;
		let bestScore = Infinity;
		for (let b = earliest; b <= latest; b++) {
			let ok = true;
			let score = 0;
			for (let k = 0; k < slots; k++) {
				const t = b + k;
				if (t >= T || !avail[g][t] || onBreak[g][t]) {
					ok = false;
					break;
				}
				score += Math.max(0, demand[t] - (supply[t] - 1)) * 100;
				score += concurrent[t] * 12;
			}
			if (!ok) continue;
			score += Math.abs(b - mid);
			if (ctx.prevBreakStart[g] === b) score -= 40;
			if (score < bestScore) {
				bestScore = score;
				best = b;
			}
		}
		if (best < 0) {
			if (latest >= F) {
				issues.push({
					severity: 'warning',
					code: 'break-unplaced',
					message: `Could not fit ${guards[g].name}'s ${need.label}; check their shift.`,
					guardId: guards[g].id
				});
			}
			continue;
		}
		for (let k = 0; k < slots; k++) {
			const t = best + k;
			onBreak[g][t] = 1;
			supply[t]--;
			concurrent[t]++;
		}
	}
}
