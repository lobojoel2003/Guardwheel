<script lang="ts">
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import { buildInfo } from '#lib/build-info.ts';
	import { store } from '#lib/state/store.svelte.ts';

	let { children } = $props();

	const nav: { href: string; label: string; icon: IconName; id: string }[] = [
		{ href: resolve('/'), label: 'Today', icon: 'today', id: '/' },
		{ href: resolve('/deck'), label: 'Deck mode', icon: 'deck', id: '/deck' },
		{ href: resolve('/plan'), label: 'Rotation plan', icon: 'plan', id: '/plan' },
		{ href: resolve('/facility'), label: 'Pool & stands', icon: 'map', id: '/facility' },
		{ href: resolve('/guards'), label: 'Guards', icon: 'users', id: '/guards' },
		{ href: resolve('/training'), label: 'In-service log', icon: 'training', id: '/training' },
		{ href: resolve('/reports'), label: 'Written plan', icon: 'reports', id: '/reports' },
		{ href: resolve('/settings'), label: 'Rules & settings', icon: 'settings', id: '/settings' }
	];

	const isDeck = $derived(page.route.id === '/deck');
</script>

<svelte:head>
	<title>Guardwheel — {store.facility.name}</title>
</svelte:head>

{#if isDeck}
	{@render children()}
{:else}
	<div class="shell">
		<aside class="sidebar">
			<a class="brand" href={resolve('/')} aria-label="Guardwheel home">
				<Logo size={34} light />
			</a>
			<div class="facility">
				<span class="eyebrow">Facility</span>
				<span class="fname">{store.facility.name}</span>
			</div>
			<nav aria-label="Main">
				{#each nav as item (item.id)}
					<a
						href={item.href}
						class:active={page.route.id === item.id}
						aria-current={page.route.id === item.id ? 'page' : undefined}
					>
						<Icon name={item.icon} size={19} />
						<span>{item.label}</span>
					</a>
				{/each}
			</nav>
			<div class="foot">
				<span title="Built {buildInfo.date}">{buildInfo.label}</span>
				<a href="https://github.com/lobojoel2003/Guardwheel" target="_blank" rel="noreferrer">
					Source (AGPL-3.0)
				</a>
			</div>
		</aside>
		<main>
			{#if store.data.settings.demo}
				<div class="demo">
					<Icon name="info" size={18} />
					<span>
						You are exploring <strong>{store.facility.name}</strong>, a fictional sample pool. Edit
						it, or start with a blank facility.
					</span>
					<button
						class="btn small"
						type="button"
						onclick={() => {
							if (
								confirm(
									'Replace the sample with a blank facility? This deletes the sample data on this device.'
								)
							) {
								store.startFresh();
							}
						}}
					>
						Start blank
					</button>
					<button
						class="btn small ghost"
						type="button"
						onclick={() => (store.data.settings.demo = false)}
					>
						Keep sample
					</button>
				</div>
			{/if}
			{#if store.saveError}
				<div class="demo error" role="alert">
					<Icon name="alert" size={18} />
					<span>
						Changes could not be saved on this device: {store.saveError}. Export a backup from
						Written plan.
					</span>
				</div>
			{/if}
			{@render children()}
		</main>
	</div>
{/if}

<style>
	.shell {
		display: grid;
		grid-template-columns: var(--sidebar) 1fr;
		min-height: 100vh;
		background: linear-gradient(90deg, #0b2a3c var(--sidebar), var(--bg) var(--sidebar));
	}
	.sidebar {
		position: sticky;
		top: 0;
		height: 100vh;
		background: linear-gradient(180deg, #0f3a51 0%, #0b2a3c 60%);
		color: #d9e7ee;
		display: flex;
		flex-direction: column;
		padding: 20px 14px;
		gap: 18px;
		overflow-y: auto;
	}
	.brand {
		text-decoration: none;
		padding: 2px 8px;
	}
	.facility {
		display: grid;
		gap: 2px;
		padding: 10px 12px;
		border-radius: 12px;
		background: rgb(255 255 255 / 0.06);
		border: 1px solid rgb(255 255 255 / 0.08);
	}
	.facility .eyebrow {
		font-size: 0.68rem;
		text-transform: uppercase;
		letter-spacing: 0.1em;
		color: #8fb3c4;
		font-weight: 700;
	}
	.fname {
		font-weight: 650;
		color: #fff;
		font-size: 0.92rem;
		line-height: 1.3;
	}
	nav {
		display: grid;
		gap: 2px;
	}
	nav a {
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 9px 12px;
		border-radius: 10px;
		color: #c2d6df;
		text-decoration: none;
		font-weight: 600;
		font-size: 0.92rem;
		transition: background 0.15s;
	}
	nav a:hover {
		background: rgb(255 255 255 / 0.07);
		color: #fff;
	}
	nav a.active {
		background: #fff;
		color: var(--ink);
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.18);
	}
	nav a.active :global(.icon) {
		color: var(--red);
	}
	.foot {
		margin-top: auto;
		display: grid;
		gap: 4px;
		font-size: 0.72rem;
		color: #7f9fae;
		padding: 0 8px;
	}
	.foot a {
		color: #9fc0cf;
	}
	main {
		min-width: 0;
	}
	.demo {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		margin: 16px 32px 0;
		padding: 10px 14px;
		border-radius: 12px;
		background: var(--water-50);
		border: 1px solid var(--water-100);
		color: var(--water-900);
		font-size: 0.9rem;
	}
	.demo span {
		flex: 1;
		min-width: 240px;
	}
	.demo.error {
		background: var(--critical-50);
		border-color: #f2c2c2;
		color: #9b1c1d;
	}
	@media (max-width: 900px) {
		.shell {
			grid-template-columns: 1fr;
		}
		.shell {
			background: var(--bg);
		}
		.sidebar {
			position: sticky;
			height: auto;
			z-index: 10;
			flex-direction: row;
			align-items: center;
			padding: 10px 12px;
			gap: 10px;
			overflow-x: auto;
		}
		.facility,
		.foot,
		nav a span {
			display: none;
		}
		nav {
			display: flex;
			gap: 4px;
		}
		nav a {
			padding: 9px;
		}
		.demo {
			margin: 12px 16px 0;
		}
	}
	@media print {
		.sidebar,
		.demo {
			display: none;
		}
		.shell {
			display: block;
		}
	}
</style>
