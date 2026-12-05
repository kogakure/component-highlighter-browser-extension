<!-- The popup: counts on the active tab, one tab per set, the set's mode, and the global toggles. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { browser, type Browser } from 'wxt/browser';
	import { HOSTS, originsFor, unreachable, type Unreachable } from '../../lib/access';
	import type { RefreshMessage } from '../../lib/messages';
	import type { Mode, Session, Set, Settings, TabStats } from '../../lib/settings';
	import { computeBadgeTotal } from '../../lib/stats';
	import { loadSettings, saveSynced } from '../../lib/storage';

	const storage = browser.storage.local;
	const session = browser.storage.session;
	const MODES: { value: Mode; label: string }[] = [
		{ value: 'all', label: 'All Components' },
		{ value: 'selected', label: 'Selected Component' },
		{ value: 'custom', label: 'Custom Component' }
	];

	let loaded = $state(false);
	let tab: Browser.tabs.Tab | undefined;
	let tabId: number | undefined;
	let blocked = $state<Unreachable>();
	let sets = $state<Set[]>([]);
	let tabStats = $state<TabStats>({});
	let activated = $state(false);
	let showInfo = $state(false);
	let activeSetId = $state<string>();
	// Falls back to the first set when the remembered one was deleted, here or in the options.
	const activeSet = $derived(sets.find((s) => s.id === activeSetId) ?? sets[0]);
	const total = $derived(computeBadgeTotal(sets, tabStats));

	// Sets this popup wrote. Their change events can arrive after the next keystroke and would
	// put the search field back to an older value, so they are skipped.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping only, nothing renders it
	const written = new globalThis.Set<string>();

	function updateSet(patch: Partial<Set>) {
		if (!activeSet) return;
		Object.assign(activeSet, patch);
		// Firefox can't clone Svelte's proxies into storage.
		const snapshot = $state.snapshot(sets);
		written.add(JSON.stringify(snapshot));
		// shortcut: one sync write per keystroke in the search field; Chrome allows 120 a minute, so
		// debounce here if users hit it.
		saveSynced({ sets: snapshot }).catch((error: unknown) => console.error(error));
	}

	function askForAccess() {
		// Straight from the click: the browser only asks during a user gesture. The background starts
		// the content script in the open tabs once allowed.
		void browser.permissions.request({ origins: originsFor(tab?.url) }).then((granted) => {
			if (granted) window.close();
		});
	}

	function toggle() {
		// The first Activate asks for every site (SI-614); with access already there, nothing shows.
		// Activated is written first: Firefox may close the popup for the prompt.
		if (!activated) {
			void browser.permissions.request({ origins: HOSTS }).then(async (granted) => {
				if (tabId == null) return;
				// Read the tab again: with access its URL shows. Once allowed, the background starts the
				// content script in this tab, so it needs no reload.
				const state = await unreachable(await browser.tabs.get(tabId));
				blocked = granted && state === 'reload' ? undefined : state;
			});
		}
		void storage.set({ activated: !activated });
	}

	function selectSet(id: string) {
		activeSetId = id;
		void storage.set({ lastActiveSetId: id });
	}

	onMount(() => {
		const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
			// A removal is sets moving between sync and local storage; the other area has the value.
			const next = changes.sets?.newValue as Set[] | undefined;
			if (next && !written.delete(JSON.stringify(next))) sets = next;
			if (changes.activated) activated = !!changes.activated.newValue;
			if (changes.showInfo) showInfo = !!changes.showInfo.newValue;
		};
		const onSessionChanged = (changes: Record<string, { newValue?: unknown }>) => {
			// Other tabs report all the time; only this tab's counts matter here.
			const slice =
				tabId == null
					? undefined
					: (changes.setStats?.newValue as Session['setStats'] | undefined)?.[tabId];
			if (slice) tabStats = slice;
		};

		(async () => {
			[tab] = await browser.tabs.query({ active: true, currentWindow: true });
			tabId = tab?.id;
			// Sets are in sync storage, the rest in local.
			browser.storage.onChanged.addListener(onChanged);
			session.onChanged.addListener(onSessionChanged);
			const [data, { setStats }] = (await Promise.all([
				loadSettings(['sets', 'activated', 'showInfo', 'lastActiveSetId']),
				session.get('setStats')
			])) as [Partial<Settings>, Partial<Session>];
			sets = data.sets ?? [];
			tabStats = (tabId != null && setStats?.[tabId]) || {};
			activated = data.activated ?? false;
			showInfo = data.showInfo ?? false;
			activeSetId = data.lastActiveSetId;
			loaded = true;
			if (tabId != null) {
				// Recount in case the page changed since it loaded. No content script on browser pages.
				browser.tabs
					.sendMessage(tabId, { type: 'CH_REFRESH' } satisfies RefreshMessage)
					.catch(async () => (blocked = await unreachable(tab!)));
			}
		})();

		return () => {
			browser.storage.onChanged.removeListener(onChanged);
			session.onChanged.removeListener(onSessionChanged);
		};
	});
</script>

<section>
	<header>
		<span class="app-title">Component Highlighter</span>
		{#if !blocked}
			<div class="counter-chip">
				<span class="counter-label">on page</span>
				<div class="component-counter-amount" aria-live="polite" aria-atomic="true">{total}</div>
			</div>
		{/if}
	</header>

	<nav class="set-tabs" aria-label="Configuration sets">
		{#each sets as set (set.id)}
			<button
				type="button"
				class="set-tab"
				class:active={set.id === activeSet?.id}
				aria-pressed={set.id === activeSet?.id}
				style:--tab-color={set.highlightColor}
				onclick={() => selectSet(set.id)}
			>
				<span>{set.name}</span>
				{#if !blocked}<span class="set-tab-count">{tabStats[set.id]?.count ?? 0}</span>{/if}
			</button>
		{/each}
	</nav>

	{#if blocked}
		<div class="notice" role="status">
			{#if blocked === 'restricted'}
				<p>Component Highlighter can't run on this page.</p>
			{:else if blocked === 'no-access'}
				<p>Component Highlighter has no access to this site.</p>
				<button type="button" class="button-primary" onclick={askForAccess}>Allow access</button>
			{:else}
				<p>
					Reload the page to count its components. Some pages, like extension stores, never allow
					extensions.
				</p>
			{/if}
		</div>
	{/if}

	<!-- No <form>: Enter in the search field would submit it and reload the popup. -->
	<div>
		{#if activeSet}
			<fieldset>
				<legend>Mode</legend>
				{#each MODES as mode (mode.value)}
					<label>
						<input
							type="radio"
							name="mode"
							value={mode.value}
							checked={activeSet.mode === mode.value}
							onchange={() => updateSet({ mode: mode.value })}
						/>
						{mode.label}
					</label>
					{#if mode.value === 'selected' && activeSet.mode === 'selected'}
						<select
							aria-label="Component"
							value={activeSet.selectedComponent}
							onchange={(e) => updateSet({ selectedComponent: e.currentTarget.value })}
						>
							<option value=""></option>
							{#each tabStats[activeSet.id]?.list ?? [] as value (value)}
								<option {value}>{value}</option>
							{/each}
						</select>
					{:else if mode.value === 'custom' && activeSet.mode === 'custom'}
						<input
							type="text"
							aria-label="Component search"
							placeholder="Search…"
							value={activeSet.customComponentSearch}
							oninput={(e) => updateSet({ customComponentSearch: e.currentTarget.value })}
						/>
					{/if}
				{/each}
			</fieldset>
		{/if}
		<fieldset>
			<legend>Options</legend>
			<label>
				<input
					type="checkbox"
					checked={showInfo}
					onchange={(e) => void storage.set({ showInfo: e.currentTarget.checked })}
				/>
				Show info labels
			</label>
		</fieldset>
		<div class="button-container">
			<button
				type="button"
				class="toggle {activated ? 'button-tertiary' : 'button-primary'}"
				disabled={!loaded}
				onclick={toggle}
			>
				{activated ? 'Deactivate' : 'Activate'}
			</button>
		</div>
	</div>
</section>

<style>
	:global(body) {
		background: var(--bg-popup);
		color: var(--color-text);
		font-family: var(--font-sans);
		font-size: 13px;
		line-height: 1.5;
		margin: 0;
	}

	section {
		width: 280px;
	}

	/* Header */

	header {
		align-items: center;
		border-bottom: 1px solid var(--color-fill);
		display: flex;
		justify-content: space-between;
		padding: 12px 14px 11px;
	}

	.app-title {
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.09em;
		opacity: 0.45;
		text-transform: uppercase;
	}

	.counter-chip {
		align-items: flex-end;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.counter-label {
		font-size: 9px;
		letter-spacing: 0.06em;
		opacity: 0.35;
		text-transform: uppercase;
	}

	.component-counter-amount {
		font-family: var(--font-mono);
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.03em;
		line-height: 1;
	}

	/* Unreachable page */

	.notice {
		border-bottom: 1px solid var(--color-fill);
		padding: 10px 14px;
	}

	.notice p {
		margin: 0;
	}

	.notice button {
		border-radius: 6px;
		font-weight: 600;
		height: 30px;
		margin-top: 8px;
		width: 100%;
	}

	/* Set tabs */

	.set-tabs {
		border-bottom: 1px solid var(--color-fill);
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.set-tabs::-webkit-scrollbar {
		display: none;
	}

	.set-tab {
		align-items: center;
		background: none;
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		color: var(--color-text);
		cursor: pointer;
		display: flex;
		flex-shrink: 0;
		font-family: var(--font-sans);
		font-size: 11px;
		font-weight: 500;
		gap: 5px;
		height: 32px;
		letter-spacing: 0.01em;
		min-width: 0;
		opacity: 0.45;
		padding: 0 10px;
		transition: opacity 0.15s;
		white-space: nowrap;
	}

	.set-tab:hover {
		opacity: 0.8;
	}

	.set-tab.active {
		border-bottom-color: var(--tab-color, var(--color-primary));
		font-weight: 600;
		opacity: 1;
	}

	.set-tab-count {
		background: var(--color-fill);
		border-radius: 10px;
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 600;
		min-width: 16px;
		padding: 1px 4px;
		text-align: center;
		transition:
			background 0.15s,
			color 0.15s;
	}

	.set-tab.active .set-tab-count {
		background: var(--tab-color, var(--color-primary));
		color: var(--color-on-accent);
	}

	/* Fieldsets */

	fieldset {
		border: none;
		border-bottom: 1px solid var(--color-fill);
		margin: 0;
		padding: 6px 0;
	}

	legend {
		color: var(--color-text);
		display: block;
		font-size: 9px;
		font-weight: 600;
		letter-spacing: 0.1em;
		opacity: 0.35;
		padding: 4px 14px 4px;
		text-transform: uppercase;
		width: 100%;
	}

	/* Radio and checkbox rows */

	label {
		align-items: center;
		cursor: pointer;
		display: flex;
		gap: 9px;
		height: auto;
		padding: 6px 14px;
		position: relative;
		transition: background 0.1s;
		user-select: none;
	}

	label:hover {
		background: var(--bg-hover);
	}

	label:has(input[type='radio']:checked) {
		font-weight: 500;
	}

	label:has(input[type='radio']:checked)::before {
		background: var(--color-primary);
		border-radius: 0 2px 2px 0;
		bottom: 4px;
		content: '';
		left: 0;
		position: absolute;
		top: 4px;
		width: 2px;
	}

	input[type='radio'],
	input[type='checkbox'] {
		accent-color: var(--color-primary);
		cursor: pointer;
		flex-shrink: 0;
		height: 14px;
		margin: 0;
		width: 14px;
	}

	/* Select and search field */

	select,
	input[type='text'] {
		border-radius: 5px;
		margin: 2px 14px 6px;
		width: calc(100% - 28px);
	}

	select {
		height: 26px;
	}

	input[type='text'] {
		box-sizing: border-box;
		font-size: 12px;
		height: 26px;
		padding: 0 8px;
	}

	/* Action bar */

	.button-container {
		display: flex;
		padding: 10px 14px;
	}

	.toggle {
		border-radius: 6px;
		flex: 1;
		font-size: 13px;
		font-weight: 600;
		height: 34px;
		letter-spacing: 0.01em;
		transition:
			background 0.15s,
			color 0.15s,
			opacity 0.15s;
	}

	.toggle:disabled {
		opacity: 0.35;
	}

	/* Activate: neutral dark or light, not blue */
	.toggle.button-primary {
		background: var(--bg-strong);
		color: var(--color-on-strong);
	}

	.toggle.button-primary:hover:not(:disabled) {
		background: var(--bg-strong-hover);
	}

	/* Deactivate: subtle surface */
	.toggle.button-tertiary {
		background: var(--bg-subtle);
		color: var(--color-text);
	}

	.toggle.button-tertiary:hover:not(:disabled) {
		background: var(--bg-subtle-hover);
	}
</style>
