/** Short random ids; collision-safe enough for a single facility's data. */
export function newId(prefix = ''): string {
	const bytes = new Uint8Array(6);
	globalThis.crypto.getRandomValues(bytes);
	const body = Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
		.join('')
		.slice(0, 10);
	return prefix ? `${prefix}_${body}` : body;
}

/** Deterministic 32-bit hash of a string (FNV-1a). */
export function hashString(value: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < value.length; i++) {
		hash ^= value.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}
