<script lang="ts">
	import { BRAND, ringGeometry } from '../brand/logo.ts';

	let {
		size = 32,
		wordmark = true,
		light = false
	}: { size?: number; wordmark?: boolean; light?: boolean } = $props();
	const ring = ringGeometry(50, 50, 46, 26);
</script>

<span class="logo" class:light>
	<svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
		<circle cx="50" cy="50" r="26" fill={BRAND.water} opacity="0.18" />
		<path d={ring.ring} fill={BRAND.red} fill-rule="evenodd" />
		{#each ring.bands as band, i (i)}
			<path d={band} fill="#fff" />
		{/each}
	</svg>
	{#if wordmark}<span class="word">Guardwheel</span>{/if}
</span>

<style>
	.logo {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		color: var(--ink);
	}
	.logo.light {
		color: #fff;
	}
	.word {
		font-weight: 800;
		font-size: 1.12rem;
		letter-spacing: -0.02em;
	}
	svg {
		filter: drop-shadow(0 1px 1px rgb(11 42 60 / 0.15));
	}
</style>
