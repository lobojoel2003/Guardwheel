<script lang="ts">
	import type { Issue, Severity } from '../domain/types.ts';
	import Icon, { type IconName } from './Icon.svelte';

	let {
		issues,
		empty = 'No issues — the plan meets every rule.',
		limit = 0
	}: { issues: Issue[]; empty?: string; limit?: number } = $props();

	const order: Record<Severity, number> = { critical: 0, serious: 1, warning: 2, info: 3 };
	const meta: Record<Severity, { icon: IconName; label: string }> = {
		critical: { icon: 'alert', label: 'Action needed' },
		serious: { icon: 'alert', label: 'Rule applied' },
		warning: { icon: 'info', label: 'Check' },
		info: { icon: 'info', label: 'Note' }
	};

	let expanded = $state(false);
	const sorted = $derived([...issues].sort((a, b) => order[a.severity] - order[b.severity]));
	const visible = $derived(limit > 0 && !expanded ? sorted.slice(0, limit) : sorted);
</script>

{#if sorted.length === 0}
	<div class="ok">
		<Icon name="checkCircle" size={18} />
		<span>{empty}</span>
	</div>
{:else}
	<ul class="issues">
		{#each visible as issue, i (i)}
			<li class={issue.severity}>
				<span class="icon"><Icon name={meta[issue.severity].icon} size={16} /></span>
				<span class="label">{meta[issue.severity].label}</span>
				<span class="msg">{issue.message}</span>
			</li>
		{/each}
	</ul>
	{#if limit > 0 && sorted.length > limit}
		<button class="btn ghost small more" type="button" onclick={() => (expanded = !expanded)}>
			{expanded ? 'Show fewer' : `Show all ${sorted.length}`}
		</button>
	{/if}
{/if}

<style>
	.ok {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--good-ink);
		font-weight: 600;
		font-size: 0.9rem;
		padding: 10px 12px;
		background: var(--good-50);
		border-radius: 10px;
	}
	.issues {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	li {
		display: grid;
		grid-template-columns: auto auto 1fr;
		align-items: start;
		gap: 8px;
		padding: 9px 12px;
		border-radius: 10px;
		font-size: 0.88rem;
		border: 1px solid var(--line);
		background: var(--surface-2);
	}
	.icon {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		color: #fff;
	}
	.label {
		font-size: 0.7rem;
		font-weight: 750;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		padding-top: 3px;
		white-space: nowrap;
	}
	.msg {
		padding-top: 1px;
	}
	.critical {
		background: var(--critical-50);
		border-color: #f2c2c2;
	}
	.critical .icon {
		background: var(--critical);
	}
	.critical .label {
		color: #9b1c1d;
	}
	.serious {
		background: var(--serious-50);
		border-color: #f5cdb8;
	}
	.serious .icon {
		background: var(--serious);
	}
	.serious .label {
		color: #8a3a12;
	}
	.warning {
		background: var(--warning-50);
		border-color: #f4dfa6;
	}
	.warning .icon {
		background: var(--warning);
		color: #0b0b0b;
	}
	.warning .label {
		color: #7a5200;
	}
	.info .icon {
		background: var(--water-700);
	}
	.info .label {
		color: var(--water-900);
	}
	.more {
		margin-top: 6px;
	}
</style>
