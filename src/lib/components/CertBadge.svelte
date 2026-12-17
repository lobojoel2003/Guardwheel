<script lang="ts">
	import type { CertStatus } from '../domain/rules.ts';

	let {
		short,
		name,
		status,
		expires = null
	}: { short: string; name: string; status: CertStatus; expires?: string | null } = $props();
	const tone = $derived(
		status === 'expired' ? 'critical' : status === 'expiring' ? 'warning' : 'water'
	);
	const title = $derived(
		status === 'expired'
			? `${name} expired ${expires}`
			: status === 'expiring'
				? `${name} expires ${expires}`
				: expires
					? `${name}, valid until ${expires}`
					: name
	);
</script>

<span class="badge {tone}" {title}>
	{short}{#if status === 'expired'}&nbsp;· expired{:else if status === 'expiring'}&nbsp;· expiring{/if}
</span>
