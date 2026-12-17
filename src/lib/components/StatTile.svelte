<script lang="ts">
	import Icon, { type IconName } from './Icon.svelte';

	let {
		label,
		value,
		detail = '',
		icon,
		tone = 'default'
	}: {
		label: string;
		value: string;
		detail?: string;
		icon?: IconName;
		tone?: 'default' | 'good' | 'critical' | 'warning';
	} = $props();
</script>

<div class="tile {tone}">
	<div class="top">
		<span class="label">{label}</span>
		{#if icon}<span class="icon"><Icon name={icon} size={16} /></span>{/if}
	</div>
	<div class="value">{value}</div>
	{#if detail}<div class="detail">{detail}</div>{/if}
</div>

<style>
	.tile {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 14px 16px;
		display: grid;
		gap: 4px;
		box-shadow: var(--shadow-sm);
		min-width: 0;
	}
	.top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
	}
	.label {
		font-size: 0.8rem;
		color: var(--muted);
		font-weight: 600;
	}
	.icon {
		color: var(--faint);
	}
	.value {
		font-size: 1.6rem;
		font-weight: 750;
		letter-spacing: -0.02em;
		line-height: 1.15;
	}
	.detail {
		font-size: 0.8rem;
		color: var(--muted);
	}
	.good .icon {
		color: var(--good);
	}
	.critical .icon {
		color: var(--critical);
	}
	.critical .value {
		color: #9b1c1d;
	}
	.warning .icon {
		color: #b07a00;
	}
</style>
