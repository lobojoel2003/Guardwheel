// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	/** Semantic version from package.json, e.g. "1.0.0". */
	const __APP_VERSION__: string;
	/** CI build number (GitHub Actions run number) or "dev" for local builds. */
	const __BUILD_NUMBER__: string;
	/** Short git commit SHA of the build. */
	const __GIT_SHA__: string;
	/** ISO timestamp of the build. */
	const __BUILD_DATE__: string;

	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
