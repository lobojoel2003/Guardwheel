import { describe, expect, it } from 'vitest';
import { hungarian } from './hungarian.ts';
import { createRng } from './rng.ts';

function totalCost(cost: number[][], assignment: number[]): number {
	return assignment.reduce((sum, col, row) => sum + cost[row][col], 0);
}

function bruteForce(cost: number[][]): number {
	const n = cost.length;
	let best = Infinity;
	const used = new Array<boolean>(n).fill(false);
	const walk = (row: number, acc: number) => {
		if (row === n) {
			best = Math.min(best, acc);
			return;
		}
		for (let col = 0; col < n; col++) {
			if (used[col]) continue;
			used[col] = true;
			walk(row + 1, acc + cost[row][col]);
			used[col] = false;
		}
	};
	walk(0, 0);
	return best;
}

describe('hungarian', () => {
	it('solves a textbook matrix', () => {
		const cost = [
			[4, 1, 3],
			[2, 0, 5],
			[3, 2, 2]
		];
		const assignment = hungarian(cost);
		expect(totalCost(cost, assignment)).toBe(5);
		expect(new Set(assignment).size).toBe(3);
	});

	it('handles empty and single-cell matrices', () => {
		expect(hungarian([])).toEqual([]);
		expect(hungarian([[7]])).toEqual([0]);
	});

	it('rejects non-square input', () => {
		expect(() => hungarian([[1, 2]])).toThrow(/square/);
	});

	it('matches brute force on random matrices, including negative costs', () => {
		const rng = createRng(42);
		for (let trial = 0; trial < 60; trial++) {
			const n = 1 + Math.floor(rng() * 6);
			const cost = Array.from({ length: n }, () =>
				Array.from({ length: n }, () => Math.round((rng() - 0.3) * 1000) / 10)
			);
			const assignment = hungarian(cost);
			expect(new Set(assignment).size).toBe(n);
			expect(totalCost(cost, assignment)).toBeCloseTo(bruteForce(cost), 6);
		}
	});
});
