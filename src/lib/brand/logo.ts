/**
 * The Guardwheel mark: a ring buoy whose white bands are swept like a
 * pinwheel, so the life ring reads as a wheel that keeps turning.
 * Pure geometry so the same mark renders in Svelte, in the icon script and in PDFs.
 */

export const BRAND = {
	navy: '#0b2a3c',
	navyLight: '#12415a',
	red: '#e5383b',
	white: '#ffffff',
	water: '#1fa6c9'
} as const;

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
	const rad = ((deg - 90) * Math.PI) / 180;
	return [round(cx + r * Math.cos(rad)), round(cy + r * Math.sin(rad))];
}

function round(n: number): number {
	return Math.round(n * 100) / 100;
}

export interface RingGeometry {
	/** Full annulus, draw with fill-rule evenodd. */
	ring: string;
	/** The four swept white bands. */
	bands: string[];
}

/** Ring buoy geometry centred on (cx, cy). */
export function ringGeometry(
	cx: number,
	cy: number,
	outer: number,
	inner: number,
	bandWidthDeg = 30,
	sweepDeg = 16
): RingGeometry {
	const ring = [
		`M ${cx} ${round(cy - outer)}`,
		`A ${outer} ${outer} 0 1 1 ${cx} ${round(cy + outer)}`,
		`A ${outer} ${outer} 0 1 1 ${cx} ${round(cy - outer)} Z`,
		`M ${cx} ${round(cy - inner)}`,
		`A ${inner} ${inner} 0 1 0 ${cx} ${round(cy + inner)}`,
		`A ${inner} ${inner} 0 1 0 ${cx} ${round(cy - inner)} Z`
	].join(' ');

	const bands: string[] = [];
	for (let k = 0; k < 4; k++) {
		const a1 = 45 + 90 * k - bandWidthDeg / 2;
		const a2 = a1 + bandWidthDeg;
		const [ox1, oy1] = polar(cx, cy, outer, a1);
		const [ox2, oy2] = polar(cx, cy, outer, a2);
		const [ix2, iy2] = polar(cx, cy, inner, a2 - sweepDeg);
		const [ix1, iy1] = polar(cx, cy, inner, a1 - sweepDeg);
		bands.push(
			`M ${ox1} ${oy1} A ${outer} ${outer} 0 0 1 ${ox2} ${oy2} L ${ix2} ${iy2} A ${inner} ${inner} 0 0 0 ${ix1} ${iy1} Z`
		);
	}
	return { ring, bands };
}

export interface LogoSvgOptions {
	size?: number;
	/** Draw the navy rounded-square tile behind the ring (app icons). */
	tile?: boolean;
	/** Extra safe-zone padding for maskable icons (0..0.3 of size). */
	padding?: number;
	/** Corner radius as a fraction of size. */
	radius?: number;
}

/** A standalone SVG document of the mark. */
export function logoSvg({
	size = 512,
	tile = true,
	padding = 0,
	radius = 0.22
}: LogoSvgOptions = {}): string {
	const c = size / 2;
	const usable = size * (1 - padding * 2);
	const outer = usable * (tile ? 0.36 : 0.48);
	const inner = outer * 0.56;
	const { ring, bands } = ringGeometry(c, c, outer, inner);
	const rx = tile && padding === 0 ? size * radius : 0;
	const bg = tile
		? `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BRAND.navyLight}"/><stop offset="1" stop-color="${BRAND.navy}"/></linearGradient></defs><rect width="${size}" height="${size}" rx="${round(rx)}" fill="url(#g)"/>`
		: '';
	const water = tile
		? `<circle cx="${c}" cy="${c}" r="${round(inner * 0.98)}" fill="${BRAND.water}" opacity="0.22"/>`
		: '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg}${water}<path d="${ring}" fill="${BRAND.red}" fill-rule="evenodd"/>${bands
		.map((d) => `<path d="${d}" fill="${BRAND.white}"/>`)
		.join('')}</svg>`;
}
