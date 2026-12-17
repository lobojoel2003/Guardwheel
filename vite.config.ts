import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
	version: string;
};

function gitSha(): string {
	if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
	try {
		return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return 'local';
	}
}

/** Build metadata baked into the bundle and shown in the app footer and PDFs. */
const build = {
	version: pkg.version,
	number: process.env.BUILD_NUMBER ?? process.env.GITHUB_RUN_NUMBER ?? 'dev',
	sha: gitSha(),
	date: process.env.BUILD_DATE ?? new Date().toISOString()
};

/** GitHub Pages serves the app from /<repo>; locally the base is empty. */
const base = (process.env.BASE_PATH ?? '') as '' | `/${string}`;

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({
				pages: 'build',
				assets: 'build',
				fallback: '404.html',
				precompress: false,
				strict: true
			}),
			paths: { base },
			version: { name: `${build.version}+${build.number}` }
		})
	],
	define: {
		__APP_VERSION__: JSON.stringify(build.version),
		__BUILD_NUMBER__: JSON.stringify(String(build.number)),
		__GIT_SHA__: JSON.stringify(build.sha),
		__BUILD_DATE__: JSON.stringify(build.date)
	},
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		coverage: {
			provider: 'v8',
			include: ['src/lib/**/*.ts'],
			exclude: ['src/lib/**/*.test.ts', 'src/lib/**/*.svelte.ts', 'src/lib/build-info.ts'],
			reporter: ['text', 'html', 'lcov', 'json-summary']
		}
	}
});
