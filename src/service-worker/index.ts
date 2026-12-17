/// <reference lib="webworker" />
/**
 * Offline-first service worker. A deck tablet often loses Wi-Fi at the far end
 * of the pool, so every page, script and static asset is cached on install and
 * served from cache first. Navigations fall back to the cached pages.
 *
 * Precaching is per file: one missing file never blocks the install, and
 * pages are fetched as `deck` or `deck.html`, whichever the host serves.
 */
import { version } from '$app/environment';
import { assets, immutable, prerendered } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `guardwheel-${version}`;
const scope = self.registration.scope;
const toUrl = (path: string) => new URL(path, scope).href;

const FILES = [...immutable, ...assets].map((entry) => toUrl(entry.path));
const FILE_SET = new Set(FILES);
const PAGES = prerendered.map((entry) => entry.path as string);

async function precache(): Promise<void> {
	const cache = await caches.open(CACHE);
	await Promise.allSettled(FILES.map((url) => cache.add(url)));
	await Promise.allSettled(
		PAGES.map(async (path) => {
			const key = toUrl(path);
			const candidates = path === '' ? [key] : [key, toUrl(`${path}.html`)];
			for (const candidate of candidates) {
				const response = await fetch(candidate, { cache: 'reload' });
				if (response.ok) {
					await cache.put(key, response);
					return;
				}
			}
		})
	);
}

self.addEventListener('install', (event) => {
	event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys
						.filter((key) => key.startsWith('guardwheel-') && key !== CACHE)
						.map((key) => caches.delete(key))
				)
			)
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	const key = url.origin + url.pathname;

	// Build output and static files never change for a given version: cache first.
	if (FILE_SET.has(key) && request.mode !== 'navigate') {
		event.respondWith(caches.match(key).then((hit) => hit ?? fetch(request)));
		return;
	}

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			const cached = async () =>
				(await cache.match(key)) ??
				(await cache.match(request)) ??
				(request.mode === 'navigate' ? await cache.match(scope) : undefined);
			try {
				const response = await fetch(request);
				if (response.ok) {
					if (response.type === 'basic') void cache.put(request, response.clone());
					return response;
				}
				return (request.mode === 'navigate' ? await cached() : undefined) ?? response;
			} catch (error) {
				const hit = await cached();
				if (hit) return hit;
				throw error;
			}
		})()
	);
});
