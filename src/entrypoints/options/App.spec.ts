// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { makeSet, type Set as HighlightSet } from '../../lib/settings';
import App from './App.svelte';

const storage = fakeBrowser.storage.sync;
const pills = () => [...document.querySelectorAll('.set-pill')].map((p) => p.textContent?.trim());
const button = (text: string) =>
	[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const stored = async () => (await storage.get('sets')).sets as HighlightSet[];

let app: ReturnType<typeof mount>;

async function open() {
	app = mount(App, { target: document.body });
	await vi.waitFor(() => expect(pills()).not.toEqual(['Default']));
}

beforeEach(async () => {
	if (app) unmount(app);
	document.body.innerHTML = '';
	fakeBrowser.reset();
	await storage.set({ sets: [makeSet({ name: 'Cards' })], customCSS: '' });
});

describe('options page', () => {
	it('adds a set with the next name and color and saves it', async () => {
		await open();
		button('+ Add Set').click();
		await vi.waitFor(async () =>
			expect((await stored()).map((s) => s.name)).toEqual(['Cards', 'Set 2'])
		);
		expect((await stored())[1]?.highlightColor).toBe('#f59e0b');
		expect(document.querySelector('.save-status')?.textContent?.trim()).toBe('Saved');
	});

	it('shows changes made elsewhere, such as in the popup', async () => {
		await open();
		await storage.set({ sets: [makeSet({ name: 'From popup' })], customCSS: 'a{}' });
		await vi.waitFor(() => expect(pills()).toEqual(['From popup']));
		expect(document.querySelector('textarea')?.value).toBe('a{}');
	});

	it('keeps a trailing space while typing and stores the trimmed name', async () => {
		await open();
		const input = document.querySelector<HTMLInputElement>('#set-name')!;
		input.value = 'My ';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await vi.waitFor(async () => expect((await stored())[0]?.name).toBe('My'), { timeout: 1000 });
		flushSync();
		expect(input.value).toBe('My ');
	});

	it('keeps a custom CSS too big for sync in this browser and says so', async () => {
		await open();
		const textarea = document.querySelector('textarea')!;
		textarea.value = 'a{}'.repeat(3000);
		textarea.dispatchEvent(new Event('input', { bubbles: true }));
		const notice = () => document.querySelector('.sync-notice')?.textContent?.trim();
		flushSync();
		expect(notice()).toMatch(/custom CSS is over 8 KB/);
		await vi.waitFor(
			async () =>
				expect((await fakeBrowser.storage.local.get('customCSS')).customCSS).toBe(textarea.value),
			{ timeout: 1000 }
		);
		expect(await storage.get('customCSS')).toEqual({ customCSS: undefined });
		expect(textarea.value).toHaveLength(9000);

		textarea.value = 'a{}';
		textarea.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
		expect(notice()).toBe('');
		await vi.waitFor(
			async () => expect(await storage.get('customCSS')).toEqual({ customCSS: 'a{}' }),
			{ timeout: 1000 }
		);
	});

	it('leaves a custom CSS kept in another browser alone when a set changes', async () => {
		// Another browser's CSS was too big to sync, so sync has none and this browser shows none.
		await open();
		const input = document.querySelector<HTMLInputElement>('#set-name')!;
		input.value = 'Renamed';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await vi.waitFor(async () => expect((await stored())[0]?.name).toBe('Renamed'), {
			timeout: 1000
		});
		await storage.remove('customCSS');
		input.value = 'Again';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await vi.waitFor(async () => expect((await stored())[0]?.name).toBe('Again'), {
			timeout: 1000
		});
		expect(await storage.get('customCSS')).toEqual({ customCSS: undefined });
	});

	it('shows the sync notice on open when the custom CSS is too big', async () => {
		await storage.remove('customCSS');
		await fakeBrowser.storage.local.set({ customCSS: 'a{}'.repeat(3000) });
		await open();
		await vi.waitFor(() =>
			expect(document.querySelector('.sync-notice')?.textContent).toMatch(/over 8 KB/)
		);
	});

	it('does not delete the last set', async () => {
		await open();
		expect(button('Delete set').disabled).toBe(true);
	});

	describe('import', () => {
		const importFile = (content: string) => {
			const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
			Object.defineProperty(input, 'files', {
				configurable: true,
				value: [new File([content], 'settings.json')]
			});
			input.dispatchEvent(new Event('change', { bubbles: true }));
		};
		const error = () => document.querySelector('.import-error')?.textContent?.trim();

		it.each([
			['invalid JSON', '{nope'],
			['an empty file', ''],
			['a file without sets', '{"sets":[]}']
		])('shows an error for %s and changes nothing', async (_, content) => {
			await open();
			importFile(content);
			await vi.waitFor(() => expect(error()).toMatch(/isn't a valid settings file/));
			expect(pills()).toEqual(['Cards']);
			expect((await stored()).map((s) => s.name)).toEqual(['Cards']);
		});

		it('clears the error after a valid import', async () => {
			await open();
			importFile('{nope');
			await vi.waitFor(() => expect(error()).not.toBe(''));
			importFile(JSON.stringify({ sets: [makeSet({ name: 'Imported' })] }));
			await vi.waitFor(() => expect(pills()).toEqual(['Imported']));
			expect(error()).toBe('');
		});
	});
});
