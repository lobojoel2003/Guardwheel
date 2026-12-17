/**
 * Minimum-cost assignment for a square cost matrix (Kuhn–Munkres with
 * potentials, O(n^3)). Returns `assignment[row] = column`.
 */
export function hungarian(cost: number[][]): number[] {
	const n = cost.length;
	if (n === 0) return [];
	for (const row of cost) {
		if (row.length !== n) throw new Error('hungarian: cost matrix must be square');
	}

	const u = new Float64Array(n + 1);
	const v = new Float64Array(n + 1);
	const p = new Int32Array(n + 1); // p[col] = row matched to col (1-based)
	const way = new Int32Array(n + 1);

	for (let i = 1; i <= n; i++) {
		p[0] = i;
		let j0 = 0;
		const minv = new Float64Array(n + 1).fill(Infinity);
		const used = new Uint8Array(n + 1);
		do {
			used[j0] = 1;
			const i0 = p[j0];
			let delta = Infinity;
			let j1 = 0;
			const row = cost[i0 - 1];
			for (let j = 1; j <= n; j++) {
				if (used[j]) continue;
				const cur = row[j - 1] - u[i0] - v[j];
				if (cur < minv[j]) {
					minv[j] = cur;
					way[j] = j0;
				}
				if (minv[j] < delta) {
					delta = minv[j];
					j1 = j;
				}
			}
			for (let j = 0; j <= n; j++) {
				if (used[j]) {
					u[p[j]] += delta;
					v[j] -= delta;
				} else {
					minv[j] -= delta;
				}
			}
			j0 = j1;
		} while (p[j0] !== 0);
		do {
			const j1 = way[j0];
			p[j0] = p[j1];
			j0 = j1;
		} while (j0 !== 0);
	}

	const assignment = new Array<number>(n).fill(-1);
	for (let j = 1; j <= n; j++) {
		if (p[j] > 0) assignment[p[j] - 1] = j - 1;
	}
	return assignment;
}
