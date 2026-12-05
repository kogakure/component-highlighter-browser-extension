import { chromium, test as base } from '@playwright/test';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, makeSet } from './fixtures.ts';

// chrome.storage in the extension; chrome.developerPrivate on chrome://extensions.
declare const chrome: typeof import('wxt/browser').browser & {
	developerPrivate: {
		updateProfileConfiguration(config: { inDeveloperMode: boolean }): Promise<void>;
		reload(id: string, options: { failQuietly: boolean }): Promise<void>;
	};
};

const BUILD = path.resolve(import.meta.dirname, '../.output/e2e/chrome-mv3');

type Stored = { local: Record<string, unknown>; sync: Record<string, unknown> };

/**
 * A real update: a copy of the build is installed as version 1.2.0, its storage replaced with what
 * 1.2.0 left, then the copy is set to 2.0.0 and reloaded the way chrome://extensions does, which
 * fires onInstalled with reason 'update' and previousVersion '1.2.0'. Restarting Chrome doesn't:
 * it reports extensions loaded with --load-extension as installed again.
 */
const test = base.extend<{ updateFrom: (local: Record<string, unknown>) => Promise<Stored> }>({
	// eslint-disable-next-line no-empty-pattern
	updateFrom: async ({}, use, testInfo) => {
		const ext = testInfo.outputPath('ext');
		const manifestPath = path.join(ext, 'manifest.json');
		await cp(BUILD, ext, { recursive: true });
		const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
		await writeFile(manifestPath, JSON.stringify({ ...manifest, version: '1.2.0' }));
		const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), {
			channel: 'chromium',
			args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`]
		});

		await use(async (local) => {
			const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
			const id = new URL(sw.url()).hostname;
			await expect
				.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('sets')).sets))
				.toBeTruthy();
			await sw.evaluate(async (data) => {
				await Promise.all([chrome.storage.local.clear(), chrome.storage.sync.clear()]);
				await chrome.storage.local.set(data);
			}, local);

			await writeFile(manifestPath, JSON.stringify(manifest));
			const extensions = await context.newPage();
			await extensions.goto('chrome://extensions');
			// Without developer mode, Chrome disables a reloaded unpacked extension.
			await extensions.evaluate(async (id) => {
				await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
				await chrome.developerPrivate.reload(id, { failQuietly: true });
			}, id);

			// Playwright doesn't attach to the new worker; the options page writes only on edits.
			const page = await context.newPage();
			const read = () =>
				page.evaluate(async () => ({
					version: chrome.runtime.getManifest().version,
					local: await chrome.storage.local.get(null),
					sync: await chrome.storage.sync.get(null)
				}));
			await expect
				.poll(async () => {
					await page.goto(`chrome-extension://${id}/options.html`).catch(() => {});
					return read().then(
						({ version, sync }) => version === '2.0.0' && 'sets' in sync,
						() => false
					);
				})
				.toBe(true);
			const { local: after, sync } = await read();
			return { local: after, sync };
		});
		await context.close();
	}
});

test.describe('Update from 1.2.0', () => {
	test('keeps the sets, custom CSS and toggles, and moves sets and CSS to sync', async ({
		updateFrom
	}) => {
		const sets = [
			makeSet({ name: 'Mine', dataAttribute: 'data-testid', highlightColor: '#ff0000' }),
			makeSet({ name: 'Second', enabled: false, mode: 'custom', customComponentSearch: 'Card' })
		];
		const customCSS = '.highlighted-component { outline-offset: 2px; }';
		const { local, sync } = await updateFrom({
			sets,
			customCSS,
			activated: true,
			showInfo: true,
			lastActiveSetId: sets[1]!.id,
			setStats: { 7: { [sets[0]!.id]: { count: 3, list: ['A'] } } }
		});

		expect(sync).toEqual({ sets, customCSS });
		expect(local).toEqual({ activated: true, showInfo: true, lastActiveSetId: sets[1]!.id });
	});

	test('turns the older flat keys into one synced set', async ({ updateFrom }) => {
		const { local, sync } = await updateFrom({
			activated: true,
			dataAttribute: 'data-qa',
			highlightColor: '#00ff00',
			outlineStyle: 'dashed',
			outlineWidth: 3,
			mode: 'selected',
			selectedComponent: 'Header',
			componentCount: 4,
			componentList: ['Header']
		});

		expect(sync).toEqual({
			sets: [
				expect.objectContaining({
					name: 'Default',
					enabled: true,
					dataAttribute: 'data-qa',
					highlightColor: '#00ff00',
					outlineStyle: 'dashed',
					outlineWidth: 3,
					mode: 'selected',
					selectedComponent: 'Header',
					customComponentSearch: ''
				})
			],
			customCSS: ''
		});
		expect(local).toEqual({ activated: true, showInfo: false });
	});
});
