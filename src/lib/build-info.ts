/** Build metadata injected by Vite at build time (see vite.config.ts). */
export interface BuildInfo {
	version: string;
	buildNumber: string;
	sha: string;
	date: string;
	/** Human label such as "v1.0.0 (build 42 · 1a2b3c4)". */
	label: string;
}

const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
const buildNumber = typeof __BUILD_NUMBER__ === 'string' ? __BUILD_NUMBER__ : 'dev';
const sha = typeof __GIT_SHA__ === 'string' ? __GIT_SHA__ : 'local';
const date = typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : new Date(0).toISOString();

export const buildInfo: BuildInfo = {
	version,
	buildNumber,
	sha,
	date,
	label: `v${version} (build ${buildNumber} · ${sha})`
};
