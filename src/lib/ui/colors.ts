/**
 * Stand colours: a fixed categorical order validated for colour-vision
 * deficiency on adjacent pairs. Colour follows the stand (its position in the
 * facility list), never its rank, and every coloured mark also carries the
 * stand's letter so colour is never the only cue.
 */
export const STAND_COLORS = [
	'#257de0',
	'#f47230',
	'#00b894',
	'#f2a600',
	'#ee7fac',
	'#008a17',
	'#6a4ce2',
	'#ec4647'
] as const;

/** Stands beyond the eighth share a neutral fill and rely on their letter. */
export const STAND_OVERFLOW = '#8a9aa5';

export function standColor(index: number): string {
	return index >= 0 && index < STAND_COLORS.length ? STAND_COLORS[index] : STAND_OVERFLOW;
}

/** Ink for a label set inside a stand fill: near-black on yellow, white elsewhere. */
export function standInk(index: number): string {
	return STAND_COLORS[index] === '#f2a600' ? '#0b0b0b' : '#ffffff';
}

export const STATUS = {
	good: '#0aac23',
	warning: '#fbb315',
	serious: '#f18a59',
	critical: '#dc3c3d'
} as const;

export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return '?';
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function firstName(name: string): string {
	return name.trim().split(/\s+/)[0] ?? name;
}
