import type { Point } from './types.ts';

export function distance(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Signed-area centroid of a polygon; falls back to the vertex mean. */
export function centroid(points: Point[]): Point {
	if (points.length === 0) return { x: 0, y: 0 };
	let area = 0;
	let cx = 0;
	let cy = 0;
	for (let i = 0; i < points.length; i++) {
		const p = points[i];
		const q = points[(i + 1) % points.length];
		const cross = p.x * q.y - q.x * p.y;
		area += cross;
		cx += (p.x + q.x) * cross;
		cy += (p.y + q.y) * cross;
	}
	if (Math.abs(area) < 1e-9) {
		return {
			x: points.reduce((s, p) => s + p.x, 0) / points.length,
			y: points.reduce((s, p) => s + p.y, 0) / points.length
		};
	}
	area /= 2;
	return { x: cx / (6 * area), y: cy / (6 * area) };
}

export function polygonArea(points: Point[]): number {
	let area = 0;
	for (let i = 0; i < points.length; i++) {
		const p = points[i];
		const q = points[(i + 1) % points.length];
		area += p.x * q.y - q.x * p.y;
	}
	return Math.abs(area) / 2;
}

export function rectangle(x: number, y: number, w: number, h: number): Point[] {
	return [
		{ x, y },
		{ x: x + w, y },
		{ x: x + w, y: y + h },
		{ x, y: y + h }
	];
}

export function pointsToPath(points: Point[], scale = 1): string {
	if (points.length === 0) return '';
	return (
		points
			.map(
				(p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * scale).toFixed(2)} ${(p.y * scale).toFixed(2)}`
			)
			.join(' ') + ' Z'
	);
}

export function snap(value: number, step = 0.5): number {
	return Math.round(value / step) * step;
}

export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/** Ray-casting point-in-polygon test. */
export function pointInPolygon(point: Point, polygon: Point[]): boolean {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const a = polygon[i];
		const b = polygon[j];
		if (
			a.y > point.y !== b.y > point.y &&
			point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
		) {
			inside = !inside;
		}
	}
	return inside;
}

/** Next unused stand letter: A, B, … Z, AA, AB … */
export function nextCode(used: string[]): string {
	const taken = new Set(used.map((c) => c.toUpperCase()));
	for (let n = 0; n < 702; n++) {
		const code =
			n < 26
				? String.fromCharCode(65 + n)
				: String.fromCharCode(64 + Math.floor(n / 26)) + String.fromCharCode(65 + (n % 26));
		if (!taken.has(code)) return code;
	}
	return String(used.length + 1);
}
