<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { buildInfo } from '#lib/build-info.ts';
	import { newId } from '#lib/domain/ids.ts';
	import {
		DEFAULT_MINOR_TIERS,
		INTERVAL_CHOICES,
		describeTier,
		validateRules
	} from '#lib/domain/rules.ts';
	import type { MinorTier } from '#lib/domain/types.ts';
	import { staffingNeed } from '#lib/solver/analysis.ts';
	import { store } from '#lib/state/store.svelte.ts';

	const rules = $derived(store.data.rules);
	const problems = $derived(validateRules(rules));
	const need = $derived(staffingNeed(rules, store.facility.stands.length));

	function hours(value: number | null): string {
		return value === null ? '' : String(Math.round((value / 60) * 100) / 100);
	}

	function setHours(
		tier: MinorTier,
		key: 'maxDailyMin' | 'maxSchoolDayMin' | 'breakAfterMin',
		text: string
	) {
		const n = Number(text);
		tier[key] = text.trim() === '' || !Number.isFinite(n) ? null : Math.round(n * 60);
	}

	function setTime(tier: MinorTier, key: 'earliestStart' | 'latestEnd', text: string) {
		tier[key] = text ? text : null;
	}

	function addCert() {
		store.data.certTypes.push({
			id: newId('cert'),
			name: 'New certification',
			short: 'NEW',
			description: ''
		});
	}

	function removeCert(id: string) {
		const usedBy = store.facility.stands.filter((s) => s.requiredCerts.includes(id)).length;
		const heldBy = store.guards.filter((g) => g.certs.some((c) => c.certId === id)).length;
		if (
			!confirm(
				`Delete this certification? ${usedBy} stand(s) require it and ${heldBy} guard(s) hold it.`
			)
		)
			return;
		store.data.certTypes = store.data.certTypes.filter((c) => c.id !== id);
		for (const s of store.facility.stands)
			s.requiredCerts = s.requiredCerts.filter((c) => c !== id);
		for (const g of store.guards) g.certs = g.certs.filter((c) => c.certId !== id);
	}
</script>

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">Rules &amp; settings</div>
			<h1>Rotation rules</h1>
			<p>
				Defaults follow the CDC Model Aquatic Health Code and Utah R392-302-29: no more than 60
				continuous minutes of surveillance, and at least 10 minutes off surveillance counts as
				relief. Match these to your health department and state labor rules.
			</p>
		</div>
	</header>

	{#if problems.length}
		<div class="card problems" role="alert">
			<Icon name="alert" />
			<ul>
				{#each problems as p (p)}<li>{p}</li>{/each}
			</ul>
		</div>
	{/if}

	<section class="grid-2">
		<div class="card">
			<div class="card-head">
				<div>
					<h2>Rotation</h2>
					<p>
						With these rules each guard can work {need.maxRunSlots} stands in a row before {need.reliefSlots}
						rotation off, so {store.facility.stands.length} stands need about {need.guardsNeeded ===
						Infinity
							? '—'
							: need.guardsNeeded} guards.
					</p>
				</div>
			</div>
			<div class="form-grid">
				<label class="field">
					<span>Rotation interval</span>
					<select class="select" bind:value={rules.intervalMin}>
						{#each INTERVAL_CHOICES as m (m)}<option value={m}>Every {m} minutes</option>{/each}
						{#if !(INTERVAL_CHOICES as readonly number[]).includes(rules.intervalMin)}<option
								value={rules.intervalMin}
							>
								Every {rules.intervalMin} minutes
							</option>{/if}
					</select>
				</label>
				<label class="field">
					<span>Max continuous surveillance (min)</span>
					<input
						class="input"
						type="number"
						min="10"
						max="240"
						step="5"
						bind:value={rules.maxContinuousMin}
					/>
				</label>
				<label class="field">
					<span>Minimum relief (min)</span>
					<input
						class="input"
						type="number"
						min="0"
						max="60"
						step="5"
						bind:value={rules.minReliefMin}
					/>
				</label>
			</div>
		</div>

		<div class="card">
			<div class="card-head">
				<div>
					<h2>Adult meal breaks</h2>
					<p>
						Placed automatically where the deck can best spare a guard, staggered so breaks don't
						stack.
					</p>
				</div>
			</div>
			<div class="form-grid">
				<label class="check span">
					<input type="checkbox" bind:checked={rules.adultBreak.enabled} /> Give adults a meal break on
					long shifts
				</label>
				<label class="field">
					<span>When a shift is longer than (h)</span>
					<input
						class="input"
						type="number"
						min="1"
						max="12"
						step="0.5"
						disabled={!rules.adultBreak.enabled}
						value={rules.adultBreak.afterMin / 60}
						onchange={(e) =>
							(rules.adultBreak.afterMin = Math.round(Number(e.currentTarget.value) * 60))}
					/>
				</label>
				<label class="field">
					<span>Break length (min)</span>
					<input
						class="input"
						type="number"
						min="5"
						max="90"
						step="5"
						disabled={!rules.adultBreak.enabled}
						bind:value={rules.adultBreak.durationMin}
					/>
				</label>
			</div>
		</div>
	</section>

	<section class="card">
		<div class="card-head">
			<div>
				<h2>Work-hour rules for minors</h2>
				<p>
					The defaults reflect federal FLSA child-labor limits for 14–15-year-olds (summer hours to
					9 pm) and a common state meal-break rule. Leave a field blank for no limit.
				</p>
			</div>
			<div class="row">
				<button
					class="btn small"
					type="button"
					onclick={() => (rules.minorTiers = structuredClone(DEFAULT_MINOR_TIERS))}
				>
					Reset
				</button>
				<button
					class="btn small"
					type="button"
					onclick={() =>
						rules.minorTiers.push({
							id: newId('tier'),
							label: 'New tier',
							underAge: 18,
							maxDailyMin: null,
							maxSchoolDayMin: null,
							earliestStart: null,
							latestEnd: null,
							breakAfterMin: 300,
							breakDurationMin: 30
						})}
				>
					<Icon name="plus" size={15} /> Add tier
				</button>
			</div>
		</div>
		<div class="table-wrap">
			<table class="table tiers">
				<thead>
					<tr>
						<th>Tier</th><th>Under age</th><th>Max h/day</th><th>Max h school day</th><th>
							Not before
						</th><th>Not after</th><th>Break after (h)</th><th>Break (min)</th><th>
							<span class="sr-only">Remove</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{#each rules.minorTiers as tier, i (tier.id)}
						<tr>
							<td><input class="input" aria-label="Tier name" bind:value={tier.label} /></td>
							<td>
								<input
									class="input n"
									type="number"
									min="10"
									max="21"
									aria-label="Under age"
									bind:value={tier.underAge}
								/>
							</td>
							<td>
								<input
									class="input n"
									type="number"
									min="0"
									step="0.5"
									aria-label="Max hours per day"
									value={hours(tier.maxDailyMin)}
									onchange={(e) => setHours(tier, 'maxDailyMin', e.currentTarget.value)}
								/>
							</td>
							<td>
								<input
									class="input n"
									type="number"
									min="0"
									step="0.5"
									aria-label="Max hours on a school day"
									value={hours(tier.maxSchoolDayMin)}
									onchange={(e) => setHours(tier, 'maxSchoolDayMin', e.currentTarget.value)}
								/>
							</td>
							<td>
								<input
									class="input t"
									type="time"
									aria-label="Earliest start"
									value={tier.earliestStart ?? ''}
									onchange={(e) => setTime(tier, 'earliestStart', e.currentTarget.value)}
								/>
							</td>
							<td>
								<input
									class="input t"
									type="time"
									aria-label="Latest end"
									value={tier.latestEnd ?? ''}
									onchange={(e) => setTime(tier, 'latestEnd', e.currentTarget.value)}
								/>
							</td>
							<td>
								<input
									class="input n"
									type="number"
									min="0"
									step="0.5"
									aria-label="Break after hours"
									value={hours(tier.breakAfterMin)}
									onchange={(e) => setHours(tier, 'breakAfterMin', e.currentTarget.value)}
								/>
							</td>
							<td>
								<input
									class="input n"
									type="number"
									min="5"
									step="5"
									aria-label="Break minutes"
									bind:value={tier.breakDurationMin}
								/>
							</td>
							<td>
								<button
									class="icon-btn"
									type="button"
									aria-label="Remove tier"
									onclick={() => rules.minorTiers.splice(i, 1)}
								>
									<Icon name="trash" size={16} />
								</button>
							</td>
						</tr>
						<tr class="desc"><td colspan="9" class="muted small">{describeTier(tier)}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<section class="grid-2">
		<div class="card">
			<div class="card-head">
				<div>
					<h2>Certifications</h2>
					<p>Stands require these; guards hold them with expiry dates.</p>
				</div>
				<button class="btn small" type="button" onclick={addCert}>
					<Icon name="plus" size={15} /> Add
				</button>
			</div>
			<div class="certs">
				{#each store.data.certTypes as cert (cert.id)}
					<div class="cert">
						<input class="input short" aria-label="Badge" maxlength="4" bind:value={cert.short} />
						<input class="input" aria-label="Name" bind:value={cert.name} />
						<button
							class="icon-btn"
							type="button"
							aria-label="Delete {cert.name}"
							onclick={() => removeCert(cert.id)}
						>
							<Icon name="trash" size={16} />
						</button>
						<input
							class="input desc-in"
							aria-label="Description"
							bind:value={cert.description}
							placeholder="What this certification covers"
						/>
					</div>
				{/each}
			</div>
		</div>

		<div class="stack">
			<div class="card">
				<div class="card-head"><h2>Written plan</h2></div>
				<div class="fields">
					<label class="field">
						<span>Code or rule the plan follows</span><input
							class="input"
							bind:value={rules.jurisdiction}
						/>
					</label>
					<div class="form-grid">
						<label class="field">
							<span>Season</span><input class="input" bind:value={store.data.settings.season} />
						</label>
						<label class="field">
							<span>Prepared by</span><input
								class="input"
								bind:value={store.data.settings.preparedBy}
							/>
						</label>
					</div>
				</div>
			</div>
			<div class="card">
				<div class="card-head"><h2>Deck</h2></div>
				<label class="check">
					<input type="checkbox" bind:checked={store.data.settings.sound} /> Chime and vibrate one minute
					before and at each rotation
				</label>
			</div>
			<div class="card about">
				<div class="card-head"><h2>About Guardwheel</h2></div>
				<dl>
					<dt>Version</dt>
					<dd class="tabular">v{buildInfo.version}</dd>
					<dt>Build</dt>
					<dd class="tabular">{buildInfo.buildNumber} · {buildInfo.sha}</dd>
					<dt>Built</dt>
					<dd class="tabular">{new Date(buildInfo.date).toLocaleString()}</dd>
					<dt>License</dt>
					<dd>GNU AGPL-3.0</dd>
				</dl>
				<p class="muted small">
					Your data stays on this device. Use Written plan → Backup to move it to a deck tablet.
				</p>
			</div>
		</div>
	</section>
</div>

<style>
	.problems {
		display: flex;
		gap: 12px;
		background: var(--critical-50);
		border-color: #f2c2c2;
		color: #9b1c1d;
	}
	.problems ul {
		margin: 0;
		padding-left: 18px;
	}
	.span {
		grid-column: 1 / -1;
	}
	.tiers .input {
		min-width: 0;
	}
	.tiers .n {
		width: 70px;
	}
	.tiers .t {
		width: 118px;
	}
	.tiers td:first-child .input {
		min-width: 150px;
	}
	.tiers td,
	.tiers th {
		padding-left: 6px;
		padding-right: 6px;
	}
	.tiers tr:not(.desc) td {
		border-bottom: none;
		padding-bottom: 2px;
	}
	.tiers tr.desc td {
		padding-top: 0;
	}
	.certs {
		display: grid;
		gap: 12px;
	}
	.cert {
		display: grid;
		grid-template-columns: 76px 1fr auto;
		gap: 8px;
		align-items: center;
	}
	.cert .desc-in {
		grid-column: 1 / -1;
		font-size: 0.86rem;
	}
	.short {
		text-transform: uppercase;
		font-weight: 700;
	}
	.stack {
		display: grid;
		gap: 18px;
	}
	.fields {
		display: grid;
		gap: 12px;
	}
	.about dl {
		display: grid;
		grid-template-columns: 90px 1fr;
		gap: 4px 12px;
		margin: 0 0 10px;
		font-size: 0.9rem;
	}
	.about dt {
		color: var(--muted);
	}
	.about dd {
		margin: 0;
		font-weight: 600;
	}
</style>
