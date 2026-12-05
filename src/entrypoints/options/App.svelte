<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from 'wxt/browser';
	import { nextSet, normalizeSets, PRESET_COLORS } from '../../lib/options.ts';
	import { buildSelector } from '../../lib/selector.ts';
	import {
		isValidHex,
		makeSet,
		parseImport,
		SET_DEFAULTS,
		type OutlineStyle,
		type Set as HighlightSet
	} from '../../lib/settings.ts';
	import { fitsSync, loadSettings, saveSynced } from '../../lib/storage.ts';

	const COLOR_NAMES = ['Blue', 'Green', 'Amber', 'Red', 'Purple'];
	const CSS_PLACEHOLDER = '.highlighted-component { outline-color: hotpink; }';

	let sets = $state<HighlightSet[]>([makeSet()]);
	let customCSS = $state('');
	let activeId = $state('');
	let status = $state<'' | 'saving' | 'saved'>('');
	let customColorOpen = $state(false);
	let previewLabel = $state(false);
	let importError = $state('');
	let saveError = $state('');
	let fileInput: HTMLInputElement;

	const active = $derived(sets.find((s) => s.id === activeId) ?? sets[0]!);
	const isPreset = $derived(PRESET_COLORS.includes(active.highlightColor.toLowerCase()));
	const showCustomColor = $derived(customColorOpen || !isPreset);
	const attr = $derived(active.dataAttribute.trim() || SET_DEFAULTS.dataAttribute);
	const syncNotice = $derived(
		!fitsSync('customCSS', customCSS)
			? 'The custom CSS is over 8 KB, too big to sync. It is saved in this browser only.'
			: !fitsSync('sets', sets)
				? 'The sets are over 8 KB, too big to sync. They are saved in this browser only.'
				: ''
	);

	// Values this page wrote, so their storage echo doesn't overwrite what is being typed.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping only, nothing renders it
	const written = new Set<string>();
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let statusTimer: ReturnType<typeof setTimeout> | undefined;
	// What storage holds, so a save writes only what changed. Writing an unchanged custom CSS from
	// a browser that never got it (too big to sync elsewhere) would overwrite it with an empty one.
	let storedSets: string | undefined;
	let storedCSS = '';

	function save(delay = 0) {
		status = 'saving';
		clearTimeout(statusTimer);
		clearTimeout(saveTimer);
		saveTimer = setTimeout(async () => {
			const stored = normalizeSets($state.snapshot(sets));
			const json = JSON.stringify(stored);
			const css = customCSS;
			const patch: { sets?: HighlightSet[]; customCSS?: string } = {};
			if (json !== storedSets) {
				patch.sets = stored;
				written.add('sets' + json);
			}
			if (css !== storedCSS) {
				patch.customCSS = css;
				written.add('css' + css);
			}
			try {
				await saveSynced(patch);
			} catch (error) {
				status = '';
				saveError = `Couldn't save: ${error instanceof Error ? error.message : String(error)}`;
				return;
			}
			storedSets = json;
			storedCSS = css;
			saveError = '';
			status = 'saved';
			statusTimer = setTimeout(() => (status = ''), 2000);
		}, delay);
	}

	function applySets(value: unknown) {
		sets = Array.isArray(value) && value.length ? value : [makeSet()];
	}

	onMount(() => {
		loadSettings(['sets', 'customCSS']).then((data) => {
			applySets(data.sets);
			customCSS = typeof data.customCSS === 'string' ? data.customCSS : '';
			storedSets = JSON.stringify(data.sets);
			storedCSS = customCSS;
		});
		// Changes from the popup or another options tab.
		// A removal is a value moving between sync and local storage; the other area has it.
		const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
			const next = changes.sets?.newValue;
			if (next != null) {
				storedSets = JSON.stringify(next);
				if (!written.delete('sets' + storedSets)) applySets(next);
			}
			const css = changes.customCSS?.newValue;
			if (typeof css === 'string') {
				storedCSS = css;
				if (!written.delete('css' + css)) customCSS = css;
			}
		};
		browser.storage.onChanged.addListener(onChanged);
		return () => browser.storage.onChanged.removeListener(onChanged);
	});

	function selectSet(id: string) {
		activeId = id;
		customColorOpen = false;
	}

	function addSet() {
		const set = nextSet(sets.length);
		sets.push(set);
		selectSet(set.id);
		save();
	}

	function deleteSet() {
		if (sets.length <= 1) return;
		sets = sets.filter((s) => s.id !== active.id);
		selectSet(sets[0]!.id);
		save();
	}

	function setColor(hex: string) {
		active.highlightColor = hex;
		save();
	}

	function resetAppearance() {
		active.highlightColor = SET_DEFAULTS.highlightColor;
		active.outlineStyle = SET_DEFAULTS.outlineStyle;
		active.outlineWidth = SET_DEFAULTS.outlineWidth;
		customColorOpen = false;
		save();
	}

	function exportSettings() {
		const data = { sets: normalizeSets($state.snapshot(sets)), customCSS };
		const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'component-highlighter-settings.json';
		a.click();
		// Firefox cancels the download when the URL is revoked right away.
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function importSettings() {
		const file = fileInput.files?.[0];
		fileInput.value = '';
		if (!file) return;
		let result: ReturnType<typeof parseImport> = null;
		try {
			result = parseImport(JSON.parse(await file.text()));
		} catch {
			// Not JSON; reported below like any other invalid file.
		}
		importError = result ? '' : `${file.name} isn't a valid settings file. Nothing was changed.`;
		if (!result) return;
		sets = result.sets;
		customCSS = result.customCSS;
		selectSet(sets[0]!.id);
		save();
	}

	function resetAll() {
		sets = [makeSet()];
		customCSS = '';
		selectSet(sets[0]!.id);
		save();
	}
</script>

<div class="page-shell">
	<header class="page-header">
		<span class="app-title">Component Highlighter</span>
		<div class="header-right">
			<span class="save-status {status}" aria-live="polite">
				{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : ''}
			</span>
			<span class="header-label">Options</span>
		</div>
	</header>

	<main>
		<section class="settings-section">
			<div class="section-header">
				<h2 class="section-title">Configuration Sets</h2>
				<button type="button" class="button-sm button-primary" onclick={addSet}>+ Add Set</button>
			</div>

			<div class="set-pills" role="tablist" aria-label="Configuration sets">
				{#each sets as set (set.id)}
					<button
						type="button"
						role="tab"
						aria-selected={set.id === active.id}
						class={['set-pill', set.id === active.id && 'active']}
						style:--pill-color={set.highlightColor}
						onclick={() => selectSet(set.id)}
					>
						{set.name.trim() || SET_DEFAULTS.name}
					</button>
				{/each}
			</div>

			{#key active.id}
				<div class="setting-row">
					<label class="setting-label" for="set-name">Set name</label>
					<div class="name-delete-row">
						<input
							type="text"
							id="set-name"
							class="mono-input name-input"
							placeholder="Default"
							spellcheck="false"
							value={active.name}
							oninput={(e) => {
								active.name = e.currentTarget.value;
								save(300);
							}}
						/>
						<button
							type="button"
							class="reset-link delete-set-btn"
							disabled={sets.length <= 1}
							onclick={deleteSet}
						>
							Delete set
						</button>
					</div>
				</div>
				<div class="setting-row">
					<label class="toggle-row">
						<input
							type="checkbox"
							checked={active.enabled}
							onchange={(e) => {
								active.enabled = e.currentTarget.checked;
								save();
							}}
						/>
						Active — highlights elements when extension is on
					</label>
				</div>
			{/key}
		</section>

		<section class="settings-section">
			<div class="section-header">
				<h2 class="section-title">Appearance</h2>
				<button type="button" class="reset-link" onclick={resetAppearance}>Reset</button>
			</div>

			<div class="setting-row">
				<span class="setting-label">Highlight color</span>
				<div class="swatch-row" role="radiogroup" aria-label="Preset colors">
					{#each PRESET_COLORS as color, i (color)}
						<label class="swatch-label" title={COLOR_NAMES[i]}>
							<input
								type="radio"
								name="color-preset"
								class="swatch-radio"
								aria-label={COLOR_NAMES[i]}
								checked={!showCustomColor && active.highlightColor.toLowerCase() === color}
								onchange={() => {
									customColorOpen = false;
									setColor(color);
								}}
							/>
							<span class="swatch" style:background={color}></span>
						</label>
					{/each}
					<label class="swatch-label" title="Custom color">
						<input
							type="radio"
							name="color-preset"
							class="swatch-radio"
							aria-label="Custom color"
							checked={showCustomColor}
							onchange={() => (customColorOpen = true)}
						/>
						<span class="swatch swatch-custom">+</span>
					</label>
				</div>
				{#if showCustomColor}
					{#key active.id}
						<div class="custom-color-row">
							<input
								type="color"
								aria-label="Custom color picker"
								value={active.highlightColor}
								oninput={(e) => setColor(e.currentTarget.value)}
							/>
							<input
								type="text"
								class="hex-input"
								maxlength="7"
								placeholder="#3b82f6"
								aria-label="Hex color value"
								value={active.highlightColor}
								oninput={(e) => {
									if (!isValidHex(e.currentTarget.value)) return;
									active.highlightColor = e.currentTarget.value;
									save(300);
								}}
							/>
						</div>
					{/key}
				{/if}
			</div>

			<div class="setting-row setting-row--split">
				<div class="setting-col">
					<label class="setting-label" for="outline-style">Outline style</label>
					<select
						id="outline-style"
						value={active.outlineStyle}
						onchange={(e) => {
							active.outlineStyle = e.currentTarget.value as OutlineStyle;
							save();
						}}
					>
						<option value="solid">Solid</option>
						<option value="dashed">Dashed</option>
						<option value="dotted">Dotted</option>
					</select>
				</div>
				<div class="setting-col">
					<label class="setting-label" for="outline-width">Outline width</label>
					<div class="range-row">
						<input
							type="range"
							id="outline-width"
							min="1"
							max="4"
							step="1"
							value={active.outlineWidth}
							oninput={(e) => {
								active.outlineWidth = Number(e.currentTarget.value);
								save();
							}}
						/>
						<span class="range-value">{active.outlineWidth}px</span>
					</div>
				</div>
			</div>
		</section>

		<section class="settings-section">
			<div class="section-header">
				<h2 class="section-title">Preview</h2>
			</div>
			<div class="preview-card" style:--highlight-color={active.highlightColor}>
				<div
					class="preview-component highlighted-component"
					style:--ch-outline-style={active.outlineStyle}
					style:--ch-outline-width="{active.outlineWidth}px"
				>
					<span class="preview-component-label">Button</span>
				</div>
				{#if previewLabel}
					<div class="info-layer preview-badge">button</div>
				{/if}
			</div>
			<div class="setting-row">
				<label class="toggle-row">
					<input type="checkbox" bind:checked={previewLabel} />
					Show info label in preview
				</label>
			</div>
		</section>

		<section class="settings-section">
			<div class="section-header">
				<h2 class="section-title">Target</h2>
				<button
					type="button"
					class="reset-link"
					onclick={() => {
						active.dataAttribute = SET_DEFAULTS.dataAttribute;
						save();
					}}
				>
					Reset
				</button>
			</div>
			<div class="setting-row">
				<label class="setting-label" for="data-attribute">Data attribute name</label>
				{#key active.id}
					<input
						type="text"
						id="data-attribute"
						placeholder="data-component"
						class="mono-input"
						spellcheck="false"
						value={active.dataAttribute}
						oninput={(e) => {
							active.dataAttribute = e.currentTarget.value;
							save(300);
						}}
					/>
				{/key}
				<span class="selector-preview">{buildSelector('all', attr, '', '')}</span>
			</div>
		</section>

		<section class="settings-section">
			<div class="section-header">
				<h2 class="section-title">Custom CSS <span class="global-tag">Global</span></h2>
				<button
					type="button"
					class="reset-link"
					onclick={() => {
						customCSS = '';
						save();
					}}
				>
					Clear
				</button>
			</div>
			<div class="setting-row">
				<p class="setting-hint">
					Overwrite default highlighting styles. Target <code>.highlighted-component</code> and
					<code>.info-layer</code>. Applies to all sets.
				</p>
				<textarea
					aria-label="Custom CSS"
					spellcheck="false"
					placeholder={CSS_PLACEHOLDER}
					bind:value={customCSS}
					oninput={() => save(400)}></textarea>
				<p class="sync-notice" role="status">{saveError || syncNotice}</p>
			</div>
		</section>

		<section class="settings-section">
			<div class="section-header">
				<h2 class="section-title">Backup</h2>
			</div>
			<div class="setting-row backup-row">
				<button type="button" class="button-primary" onclick={exportSettings}>
					Export settings
				</button>
				<button type="button" class="button-tertiary" onclick={() => fileInput.click()}>
					Import settings
				</button>
				<input type="file" accept=".json" hidden bind:this={fileInput} onchange={importSettings} />
				<span class="import-error" role="alert">{importError}</span>
			</div>
		</section>

		<footer class="page-footer">
			<button type="button" class="reset-all-link" onclick={resetAll}>Reset all to defaults</button>
		</footer>
	</main>
</div>
