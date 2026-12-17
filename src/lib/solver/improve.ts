import { REST, type Ctx } from './context.ts';
import { guardCost } from './cost.ts';
import { randomInt } from './rng.ts';

/**
 * Simulated-annealing repair on top of the greedy wheel. It targets open stands
 * nobody covers and tries swaps, block swaps and relief chains (rest a guard
 * earlier so they are fresh when a stand only they can work needs them).
 * Every accepted state satisfies the hard rules; only preferences and
 * coverage are traded.
 */
export function improve(
	ctx: Ctx,
	initial: Int16Array[],
	rng: () => number,
	effort = 1
): Int16Array[] {
	const { T, S, G, F } = ctx;
	if (G === 0 || T <= F) return initial;

	const rows = initial.map((r) => Int16Array.from(r));
	const grid = Array.from({ length: T }, () => new Int16Array(S).fill(-1));
	for (let g = 0; g < G; g++) {
		for (let t = 0; t < T; t++) if (rows[g][t] >= 0) grid[t][rows[g][t]] = g;
	}

	const freeAt: number[][] = [];
	for (let t = 0; t < T; t++) {
		const list: number[] = [];
		if (t >= F) for (let g = 0; g < G; g++) if (ctx.avail[g][t] && !ctx.onBreak[g][t]) list.push(g);
		freeAt.push(list);
	}
	const coverable = Array.from({ length: T }, (_, t) => {
		const row = new Uint8Array(S);
		for (let s = 0; s < S; s++) {
			row[s] = ctx.open[t][s] && freeAt[t].some((g) => ctx.qual[g][s]) ? 1 : 0;
		}
		return row;
	});

	const costs = new Float64Array(G);
	for (let g = 0; g < G; g++) costs[g] = guardCost(ctx, g, rows[g]);

	const targets: number[] = [];
	const inTargets = Array.from({ length: T }, () => new Uint8Array(S));
	const addTarget = (t: number, s: number) => {
		if (!inTargets[t][s] && coverable[t][s]) {
			inTargets[t][s] = 1;
			targets.push(t * S + s);
		}
	};
	for (let t = F; t < T; t++) {
		for (let s = 0; s < S; s++) if (ctx.open[t][s] && grid[t][s] < 0) addTarget(t, s);
	}

	const polish = targets.length === 0;
	const baseIterations = polish ? 6000 : Math.min(200_000, 30_000 + 120 * (T - F) * S);
	const iterations = Math.max(0, Math.round(baseIterations * effort));
	if (iterations === 0) return rows;

	// Undo log and coverage delta of the move in progress.
	const undo: number[] = [];
	let coverageDelta = 0;
	const setPos = (g: number, t: number, pos: number) => {
		const old = rows[g][t];
		if (old === pos) return;
		undo.push(g, t, old);
		if (old >= 0 && grid[t][old] === g) {
			grid[t][old] = -1;
			if (ctx.open[t][old]) {
				coverageDelta += ctx.weight[old];
				addTarget(t, old);
			}
		}
		rows[g][t] = pos;
		if (pos >= 0) {
			if (grid[t][pos] >= 0) throw new Error('improve: stand already taken');
			grid[t][pos] = g;
			if (ctx.open[t][pos]) coverageDelta -= ctx.weight[pos];
		}
	};
	const revert = () => {
		for (let i = undo.length - 3; i >= 0; i -= 3) {
			const g = undo[i];
			const t = undo[i + 1];
			const old = undo[i + 2];
			const cur = rows[g][t];
			if (cur >= 0 && grid[t][cur] === g) grid[t][cur] = -1;
			rows[g][t] = old;
		}
		for (let i = 0; i < undo.length; i += 3) {
			const g = undo[i];
			const t = undo[i + 1];
			const pos = rows[g][t];
			if (pos >= 0) grid[t][pos] = g;
		}
	};

	const swapAt = (g1: number, g2: number, t: number): boolean => {
		const p1 = rows[g1][t];
		const p2 = rows[g2][t];
		if (p1 === p2) return false;
		if (p2 >= 0 && !ctx.qual[g1][p2]) return false;
		if (p1 >= 0 && !ctx.qual[g2][p1]) return false;
		setPos(g1, t, REST);
		setPos(g2, t, p1 >= 0 ? p1 : REST);
		setPos(g1, t, p2 >= 0 ? p2 : REST);
		return true;
	};

	const touched = new Set<number>();
	const proposeSwap = (): boolean => {
		const t = F + randomInt(rng, T - F);
		const list = freeAt[t];
		if (list.length < 2) return false;
		const g1 = list[randomInt(rng, list.length)];
		const g2 = list[randomInt(rng, list.length)];
		if (g1 === g2 || !swapAt(g1, g2, t)) return false;
		touched.add(g1).add(g2);
		return true;
	};

	const isFree = (g: number, t: number) => ctx.avail[g][t] === 1 && ctx.onBreak[g][t] === 0;
	const proposeBlockSwap = (): boolean => {
		const g1 = randomInt(rng, G);
		const g2 = randomInt(rng, G);
		if (g1 === g2) return false;
		const t1 = F + randomInt(rng, T - F);
		const len = 1 + randomInt(rng, Math.max(1, ctx.maxRun + 2));
		let any = false;
		for (let t = t1; t < Math.min(T, t1 + len); t++) {
			if (!isFree(g1, t) || !isFree(g2, t)) break;
			const p1 = rows[g1][t];
			const p2 = rows[g2][t];
			if ((p2 >= 0 && !ctx.qual[g1][p2]) || (p1 >= 0 && !ctx.qual[g2][p1])) break;
			if (swapAt(g1, g2, t)) any = true;
		}
		if (any) touched.add(g1).add(g2);
		return any;
	};

	const proposeFill = (): boolean => {
		while (targets.length > 0) {
			const k = randomInt(rng, targets.length);
			const code = targets[k];
			const t = Math.floor(code / S);
			const s = code % S;
			if (grid[t][s] >= 0 || !ctx.open[t][s]) {
				targets[k] = targets[targets.length - 1];
				targets.pop();
				inTargets[t][s] = 0;
				continue;
			}
			const resting = freeAt[t].filter((g) => rows[g][t] === REST && ctx.qual[g][s]);
			if (resting.length > 0 && rng() < 0.75) {
				const g = resting[randomInt(rng, resting.length)];
				setPos(g, t, s);
				touched.add(g);
				// Relief chain: rest g earlier in its run so it is fresh enough for (t, s).
				if (guardCost(ctx, g, rows[g]) === Infinity) {
					const lo = Math.max(F, t - ctx.maxRun - ctx.reliefSlots);
					const candidates: number[] = [];
					for (let u = lo; u < t; u++) if (rows[g][u] >= 0) candidates.push(u);
					if (candidates.length > 0) {
						const u = candidates[randomInt(rng, candidates.length)];
						const s2 = rows[g][u];
						const helpers = freeAt[u].filter(
							(h) => h !== g && rows[h][u] === REST && ctx.qual[h][s2]
						);
						setPos(g, u, REST);
						if (helpers.length > 0) {
							const h = helpers[randomInt(rng, helpers.length)];
							setPos(h, u, s2);
							if (guardCost(ctx, h, rows[h]) === Infinity) setPos(h, u, REST);
							else touched.add(h);
						}
					}
				}
				return true;
			}
			// Pull a qualified guard off another stand, backfilling it if someone is resting.
			const working = freeAt[t].filter(
				(g) => rows[g][t] >= 0 && rows[g][t] !== s && ctx.qual[g][s]
			);
			if (working.length === 0) return false;
			const g = working[randomInt(rng, working.length)];
			const s2 = rows[g][t];
			setPos(g, t, REST);
			setPos(g, t, s);
			touched.add(g);
			const backfill = freeAt[t].filter((h) => rows[h][t] === REST && ctx.qual[h][s2]);
			if (backfill.length > 0 && rng() < 0.7) {
				const h = backfill[randomInt(rng, backfill.length)];
				setPos(h, t, s2);
				if (guardCost(ctx, h, rows[h]) === Infinity) setPos(h, t, REST);
				else touched.add(h);
			}
			return true;
		}
		return false;
	};

	let current = 0;
	for (let g = 0; g < G; g++) current += costs[g];
	let best = current;
	let bestRows = rows.map((r) => Int16Array.from(r));
	const startTemp = polish ? 6 : 25;
	const endTemp = 0.3;
	const oldCosts = new Map<number, number>();
	// Stop early once the search has stagnated; the best state is kept either way.
	const patience = Math.max(8000, Math.round(iterations * 0.3));
	let lastGain = 0;

	for (let iter = 0; iter < iterations; iter++) {
		if (iter - lastGain > patience) break;
		const temp = startTemp * Math.pow(endTemp / startTemp, iter / iterations);
		undo.length = 0;
		coverageDelta = 0;
		touched.clear();
		const roll = rng();
		let moved: boolean;
		if (targets.length > 0 && roll < 0.4) moved = proposeFill();
		else if (roll < 0.75) moved = proposeSwap();
		else moved = proposeBlockSwap();
		if (!moved || undo.length === 0) {
			revert();
			continue;
		}
		oldCosts.clear();
		let delta = coverageDelta;
		for (const g of touched) {
			oldCosts.set(g, costs[g]);
			const next = guardCost(ctx, g, rows[g]);
			delta += next - costs[g];
			costs[g] = next;
		}
		const accept = Number.isFinite(delta) && (delta <= 0 || rng() < Math.exp(-delta / temp));
		if (accept) {
			current += delta;
			if (current < best - 1e-6) {
				best = current;
				bestRows = rows.map((r) => Int16Array.from(r));
				lastGain = iter;
			}
		} else {
			revert();
			for (const [g, c] of oldCosts) costs[g] = c;
		}
	}
	return bestRows;
}
