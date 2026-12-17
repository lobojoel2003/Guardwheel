<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	interface Props {
		open: boolean;
		title: string;
		subtitle?: string;
		wide?: boolean;
		onclose: () => void;
		children: Snippet;
		actions?: Snippet;
	}

	let { open, title, subtitle = '', wide = false, onclose, children, actions }: Props = $props();
	let dialog = $state<HTMLDialogElement | null>(null);

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class:wide
	{onclose}
	onclick={(e) => {
		if (e.target === dialog) onclose();
	}}
	aria-labelledby="modal-title"
>
	{#if open}
		<div class="inner">
			<header>
				<div>
					<h2 id="modal-title">{title}</h2>
					{#if subtitle}<p>{subtitle}</p>{/if}
				</div>
				<button class="icon-btn" type="button" onclick={onclose} aria-label="Close">
					<Icon name="x" />
				</button>
			</header>
			<div class="body">{@render children()}</div>
			{#if actions}
				<footer>{@render actions()}</footer>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	dialog {
		border: none;
		padding: 0;
		border-radius: 18px;
		width: min(560px, calc(100vw - 24px));
		max-height: calc(100vh - 40px);
		box-shadow: var(--shadow-lg);
		color: var(--ink);
	}
	dialog.wide {
		width: min(820px, calc(100vw - 24px));
	}
	dialog::backdrop {
		background: rgb(11 42 60 / 0.45);
		backdrop-filter: blur(2px);
	}
	.inner {
		display: grid;
		grid-template-rows: auto 1fr auto;
		max-height: calc(100vh - 40px);
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
		padding: 18px 20px 10px;
	}
	header p {
		color: var(--muted);
		font-size: 0.88rem;
		margin-top: 4px;
	}
	.body {
		padding: 6px 20px 16px;
		overflow: auto;
	}
	footer {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
		padding: 14px 20px;
		border-top: 1px solid var(--line);
		background: var(--surface-2);
		flex-wrap: wrap;
	}
</style>
