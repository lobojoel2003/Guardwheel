<script lang="ts">
	import CertBadge from '#lib/components/CertBadge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { newId } from '#lib/domain/ids.ts';
	import { CERT, certStatus, isMinor, minorTierFor } from '#lib/domain/rules.ts';
	import { ageOn, isoDate } from '#lib/domain/time.ts';
	import type { Guard } from '#lib/domain/types.ts';
	import { store } from '#lib/state/store.svelte.ts';
	import { initials } from '#lib/ui/colors.ts';

	const today = isoDate(new Date());
	let editing = $state<Guard | null>(null);
	let isNew = $state(false);
	let query = $state('');
	let showInactive = $state(true);

	const list = $derived(
		store.guards
			.filter((g) => showInactive || g.active)
			.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase()))
			.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
	);
	const counts = $derived({
		active: store.guards.filter((g) => g.active).length,
		minors: store.guards.filter((g) => g.active && isMinor(g, today)).length,
		attention: store.guards.filter(
			(g) =>
				g.active &&
				g.certs.some((c) => ['expired', 'expiring'].includes(certStatus(g, c.certId, today)))
		).length
	});

	function startNew() {
		editing = {
			id: newId('g'),
			name: '',
			certs: [{ certId: CERT.lifeguard, expires: null }],
			birthDate: null,
			notes: '',
			active: true
		};
		isNew = true;
	}

	function startEdit(guard: Guard) {
		editing = structuredClone($state.snapshot(guard));
		isNew = false;
	}

	function save() {
		if (!editing || !editing.name.trim()) return;
		editing.name = editing.name.trim();
		const index = store.guards.findIndex((g) => g.id === editing!.id);
		if (index >= 0) store.data.guards[index] = editing;
		else store.data.guards.push(editing);
		editing = null;
	}

	function remove() {
		if (!editing) return;
		const id = editing.id;
		if (
			!confirm(
				`Delete ${editing.name}? Their shifts are removed too. Consider marking them inactive instead to keep training records.`
			)
		)
			return;
		store.data.guards = store.guards.filter((g) => g.id !== id);
		for (const day of Object.values(store.data.days))
			day.shifts = day.shifts.filter((s) => s.guardId !== id);
		editing = null;
	}

	function holds(certId: string) {
		return editing?.certs.some((c) => c.certId === certId) ?? false;
	}

	function toggle(certId: string, on: boolean) {
		if (!editing) return;
		editing.certs = on
			? [...editing.certs, { certId, expires: null }]
			: editing.certs.filter((c) => c.certId !== certId);
	}
</script>

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">Guards</div>
			<h1>Roster and certifications</h1>
			<p>
				Certifications decide which stands a guard can take; expiry dates are checked on every plan.
				Birth dates are used only to apply minor work-hour rules.
			</p>
		</div>
		<button class="btn primary" type="button" onclick={startNew} data-testid="add-guard">
			<Icon name="plus" size={18} /> Add guard
		</button>
	</header>

	<section class="grid-3 stats">
		<div class="card stat">
			<span class="v">{counts.active}</span><span class="muted">active guards</span>
		</div>
		<div class="card stat">
			<span class="v">{counts.minors}</span><span class="muted">under 18 (minor rules apply)</span>
		</div>
		<div class="card stat" class:warn={counts.attention > 0}>
			<span class="v">{counts.attention}</span><span class="muted">
				with a certification expired or expiring in 30 days
			</span>
		</div>
	</section>

	<section class="card flush">
		<div class="filters">
			<input
				class="input search"
				type="search"
				placeholder="Search guards"
				aria-label="Search guards"
				bind:value={query}
			/>
			<label class="check">
				<input type="checkbox" bind:checked={showInactive} /> Show inactive
			</label>
		</div>
		{#if list.length === 0}
			<div class="empty">
				<h3>No guards{query ? ' match' : ' yet'}</h3>
				{#if !query}<button class="btn" type="button" onclick={startNew}>
						Add your first guard
					</button>{/if}
			</div>
		{:else}
			<div class="table-wrap">
				<table class="table">
					<thead>
						<tr>
							<th>Guard</th><th>Age</th><th>Certifications</th><th>Status</th><th>
								<span class="sr-only">Edit</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{#each list as guard (guard.id)}
							{@const tier = minorTierFor(guard, today, store.data.rules)}
							<tr class:inactive={!guard.active}>
								<td>
									<div class="who">
										<span class="avatar">{initials(guard.name)}</span>
										<div>
											<div class="name">{guard.name}</div>
											{#if guard.notes}<div class="muted small">{guard.notes}</div>{/if}
										</div>
									</div>
								</td>
								<td>
									{#if guard.birthDate}
										<span class="tabular">{ageOn(guard.birthDate, today)}</span>
										{#if tier}<span class="badge serious" title={tier.label}>minor</span>{/if}
									{:else}
										<span class="muted">—</span>
									{/if}
								</td>
								<td>
									<div class="row">
										{#each guard.certs as c (c.certId)}
											{@const type = store.data.certTypes.find((t) => t.id === c.certId)}
											<CertBadge
												short={type?.short ?? c.certId}
												name={type?.name ?? c.certId}
												status={certStatus(guard, c.certId, today)}
												expires={c.expires}
											/>
										{/each}
									</div>
								</td>
								<td>
									<label class="check">
										<input type="checkbox" bind:checked={guard.active} />
										{guard.active ? 'Active' : 'Inactive'}
									</label>
								</td>
								<td>
									<button class="btn small" type="button" onclick={() => startEdit(guard)}>
										Edit
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>

<Modal
	open={editing !== null}
	title={isNew ? 'Add guard' : 'Edit guard'}
	onclose={() => (editing = null)}
>
	{#if editing}
		<form
			class="form"
			id="guard-form"
			onsubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<label class="field">
				<span>Full name</span><input
					class="input"
					required
					bind:value={editing.name}
					placeholder="e.g. Jamie Rivera"
				/>
			</label>
			<div class="form-grid">
				<label class="field">
					<span>Birth date <span class="hint">(optional, for minor rules)</span></span>
					<input
						class="input"
						type="date"
						value={editing.birthDate ?? ''}
						onchange={(e) => editing && (editing.birthDate = e.currentTarget.value || null)}
					/>
				</label>
				<label class="check active">
					<input type="checkbox" bind:checked={editing.active} /> Active this season
				</label>
			</div>
			<fieldset>
				<legend class="label">Certifications</legend>
				<div class="cert-rows">
					{#each store.data.certTypes as type (type.id)}
						{@const held = editing.certs.find((c) => c.certId === type.id)}
						<div class="cert-row">
							<label class="check">
								<input
									type="checkbox"
									checked={holds(type.id)}
									onchange={(e) => toggle(type.id, e.currentTarget.checked)}
								/>
								{type.name}
							</label>
							{#if held}
								<input
									class="input date"
									type="date"
									aria-label="{type.name} expiry date"
									value={held.expires ?? ''}
									onchange={(e) => (held.expires = e.currentTarget.value || null)}
								/>
							{:else}
								<span class="muted small">{type.description}</span>
							{/if}
						</div>
					{/each}
				</div>
			</fieldset>
			<label class="field">
				<span>Notes</span><input
					class="input"
					bind:value={editing.notes}
					placeholder="e.g. Head guard, WSI, prefers mornings"
				/>
			</label>
		</form>
	{/if}
	{#snippet actions()}
		{#if !isNew}<button class="btn danger" type="button" onclick={remove}>
				<Icon name="trash" size={16} /> Delete
			</button>{/if}
		<span class="spacer"></span>
		<button class="btn" type="button" onclick={() => (editing = null)}>Cancel</button>
		<button class="btn primary" type="submit" form="guard-form" data-testid="save-guard">
			Save guard
		</button>
	{/snippet}
</Modal>

<style>
	.stat {
		display: flex;
		align-items: baseline;
		gap: 10px;
	}
	.stat .v {
		font-size: 1.8rem;
		font-weight: 800;
	}
	.stat.warn .v {
		color: #b07a00;
	}
	.filters {
		display: flex;
		gap: 14px;
		align-items: center;
		padding: 14px 16px;
		border-bottom: 1px solid var(--line);
		flex-wrap: wrap;
	}
	.search {
		max-width: 320px;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.avatar {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: var(--water-50);
		color: var(--water-900);
		font-weight: 800;
		font-size: 0.8rem;
		flex: none;
	}
	.name {
		font-weight: 650;
	}
	tr.inactive td {
		opacity: 0.55;
	}
	.form {
		display: grid;
		gap: 14px;
	}
	.active {
		align-self: end;
		padding-bottom: 9px;
	}
	fieldset {
		border: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 8px;
	}
	.cert-rows {
		display: grid;
		gap: 8px;
	}
	.cert-row {
		display: grid;
		grid-template-columns: 200px 1fr;
		align-items: center;
		gap: 10px;
		min-height: 38px;
	}
	.cert-row .date {
		max-width: 180px;
	}
</style>
