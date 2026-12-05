// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { makeSet, type Set } from '../../lib/settings';
import App from './App.svelte';

const storage = fakeBrowser.storage.local;
const session = fakeBrowser.storage.session;
const sync = fakeBrowser.storage.sync;
const a = makeSet({ name: 'A', highlightColor: '#ff0000' });
const b = makeSet({ name: 'B', mode: 'selected', selectedComponent: 'Card' });
let tabId: number;
let app: ReturnType<typeof mount>;

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.set-tab')];
const settle = () => vi.waitFor(() => expect($<HTMLButtonElement>('.toggle').disabled).toBe(false));
const storedSets = async () => (await sync.get('sets')).sets as Set[];

async function open() {
	app = mount(App, { target: document.body });
	await settle();
	flushSync();
}

beforeEach(async () => {
	fakeBrowser.reset();
	document.body.innerHTML = '';
	tabId = 7;
	vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([
		{ id: tabId } as Browser.tabs.Tab
	] as never);
	vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue(undefined);
	vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(true as never);
	vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
		id: tabId,
		url: 'https://example.com/',
		status: 'complete'
	} as never);
	await sync.set({ sets: [a, b] });
	await storage.set({ activated: false, showInfo: false });
	await session.set({
		setStats: {
			[tabId]: { [a.id]: { count: 3, list: [] }, [b.id]: { count: 2, list: ['Button', 'Card'] } }
		}
	});
});

afterEach(() => unmount(app));

describe('popup', () => {
	it('shows the total and one tab per set with its count', async () => {
		await open();
		expect($('.component-counter-amount').textContent).toBe('5');
		expect(tabs().map((t) => t.textContent?.replace(/\s+/g, ''))).toEqual(['A3', 'B2']);
		expect(tabs()[0]!.classList).toContain('active');
	});

	it('asks the content script to recount on open', async () => {
		const send = vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockRejectedValue(new Error('none'));
		await open();
		expect(send).toHaveBeenCalledWith(tabId, { type: 'CH_REFRESH' });
	});

	it('remembers the last set tab', async () => {
		await open();
		tabs()[1]!.click();
		flushSync();
		expect(tabs()[1]!.classList).toContain('active');
		expect((await storage.get('lastActiveSetId')).lastActiveSetId).toBe(b.id);

		unmount(app);
		await open();
		expect(tabs()[1]!.classList).toContain('active');
		expect($<HTMLSelectElement>('select').value).toBe('Card');
	});

	it('falls back to the first set when the active one is deleted', async () => {
		await storage.set({ lastActiveSetId: b.id });
		await open();
		await sync.set({ sets: [a] });
		flushSync();
		expect(tabs()).toHaveLength(1);
		expect(tabs()[0]!.classList).toContain('active');
	});

	it('writes the mode, the selected value and the search text to the active set', async () => {
		await open();
		const radio = (value: string) => $<HTMLInputElement>(`input[value="${value}"]`);
		radio('custom').click();
		flushSync();
		const search = $<HTMLInputElement>('input[type="text"]');
		search.value = 'Btn';
		search.dispatchEvent(new Event('input', { bubbles: true }));
		await vi.waitFor(async () =>
			expect((await storedSets())[0]).toMatchObject({
				mode: 'custom',
				customComponentSearch: 'Btn'
			})
		);

		tabs()[1]!.click();
		flushSync();
		const select = $<HTMLSelectElement>('select');
		select.value = 'Button';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await vi.waitFor(async () =>
			expect((await storedSets())[1]).toMatchObject({ selectedComponent: 'Button' })
		);
	});

	it('keeps typed text when an older write of its own arrives late', async () => {
		await sync.set({ sets: [{ ...a, mode: 'custom' }] });
		await open();
		const realSet = sync.set.bind(sync);
		const writes: Record<string, unknown>[] = [];
		const spy = vi.spyOn(sync, 'set').mockImplementation(async (items) => void writes.push(items));
		const search = $<HTMLInputElement>('input[type="text"]');
		for (const value of ['c', 'ca']) {
			search.value = value;
			search.dispatchEvent(new Event('input', { bubbles: true }));
		}
		spy.mockRestore();
		// The "c" write lands after "ca" was typed.
		await realSet(writes[0]!);
		flushSync();
		expect(search.value).toBe('ca');
	});

	it('still shows set changes from elsewhere', async () => {
		await open();
		await sync.set({ sets: [{ ...a, name: 'Renamed' }] });
		await vi.waitFor(() => expect(tabs()[0]!.textContent).toContain('Renamed'));
	});

	it('has no form, so Enter in the search field cannot reload the popup', async () => {
		await open();
		expect(document.querySelector('form')).toBeNull();
	});

	it('toggles info labels and activation, asking for every site on Activate only', async () => {
		const request = vi.spyOn(fakeBrowser.permissions, 'request').mockResolvedValue(true as never);
		await open();
		$<HTMLInputElement>('input[type="checkbox"]').click();
		$<HTMLButtonElement>('.toggle').click();
		expect(request).toHaveBeenCalledExactlyOnceWith({ origins: ['http://*/*', 'https://*/*'] });
		await vi.waitFor(async () =>
			expect(await storage.get(['showInfo', 'activated'])).toEqual({
				showInfo: true,
				activated: true
			})
		);
		flushSync();
		expect($('.toggle').textContent?.trim()).toBe('Deactivate');

		$<HTMLButtonElement>('.toggle').click();
		await vi.waitFor(async () => expect((await storage.get('activated')).activated).toBe(false));
		expect(request).toHaveBeenCalledOnce();
	});

	it("updates the counts for this tab and ignores other tabs'", async () => {
		await open();
		const { setStats } = (await session.get('setStats')) as { setStats: object };
		await session.set({ setStats: { ...setStats, 999: { [a.id]: { count: 50, list: [] } } } });
		flushSync();
		expect($('.component-counter-amount').textContent).toBe('5');

		await session.set({ setStats: { [tabId]: { [a.id]: { count: 7, list: [] } } } });
		flushSync();
		expect($('.component-counter-amount').textContent).toBe('7');
	});

	it('keeps the selected value when the value list arrives after opening', async () => {
		await storage.set({ lastActiveSetId: b.id });
		await session.set({ setStats: {} });
		await open();
		await session.set({
			setStats: { [tabId]: { [b.id]: { count: 2, list: ['Button', 'Card'] } } }
		});
		flushSync();
		expect($<HTMLSelectElement>('select').value).toBe('Card');
	});

	describe('when the content script does not answer', () => {
		const onTab = (tab: Partial<Browser.tabs.Tab>) => {
			vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([{ id: tabId, ...tab }] as never);
			vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockRejectedValue(new Error('none'));
		};
		const notice = () => vi.waitFor(() => expect(document.querySelector('.notice')).not.toBeNull());

		it('on a fresh install, shows the counts once the first Activate is allowed', async () => {
			onTab({ status: 'complete' });
			vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
			await open();
			await notice();
			expect($('.notice').textContent).toContain('no access to this site');

			vi.spyOn(fakeBrowser.permissions, 'request').mockImplementation(async () => {
				vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(true as never);
				return true;
			});
			const tab = { id: tabId, url: 'https://example.com/', status: 'complete' };
			vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue(tab as never);
			$<HTMLButtonElement>('.toggle').click();
			await vi.waitFor(() => expect(document.querySelector('.notice')).toBeNull());
			expect($('.component-counter-amount').textContent).toBe('5');
			expect((await storage.get('activated')).activated).toBe(true);
		});

		it('says the site has no access when the first Activate is denied', async () => {
			onTab({ status: 'complete' });
			vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
			vi.spyOn(fakeBrowser.permissions, 'request').mockResolvedValue(false as never);
			vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
				id: tabId,
				status: 'complete'
			} as never);
			await open();
			await notice();
			$<HTMLButtonElement>('.toggle').click();
			await vi.waitFor(async () => expect((await storage.get('activated')).activated).toBe(true));
			await vi.waitFor(() => expect(fakeBrowser.tabs.get).toHaveBeenCalledWith(tabId));
			expect($('.notice').textContent).toContain('no access to this site');
		});

		it("still says it can't run on a browser page after Activate is allowed", async () => {
			onTab({ status: 'complete' });
			vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
			await open();
			await notice();
			vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(true as never);
			vi.spyOn(fakeBrowser.permissions, 'request').mockResolvedValue(true as never);
			// Chrome hides browser pages' URLs even with access to every site.
			vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
				id: tabId,
				status: 'complete'
			} as never);
			$<HTMLButtonElement>('.toggle').click();
			await vi.waitFor(() => expect($('.notice').textContent).toContain("can't run on this page"));
		});

		it("says it can't run on a browser page, instead of the counts", async () => {
			onTab({ url: 'chrome://extensions/', status: 'complete' });
			await open();
			await notice();
			expect($('.notice').textContent).toContain("can't run on this page");
			expect(document.querySelector('.component-counter-amount')).toBeNull();
			expect(document.querySelector('.set-tab-count')).toBeNull();
			expect(document.querySelector('.notice button')).toBeNull();
		});

		it('asks for access to the site and closes when granted', async () => {
			onTab({ status: 'complete' });
			vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
			const request = vi.spyOn(fakeBrowser.permissions, 'request').mockResolvedValue(true as never);
			const close = vi.spyOn(window, 'close').mockImplementation(() => {});
			await open();
			await notice();
			$<HTMLButtonElement>('.notice button').click();
			expect(request).toHaveBeenCalledWith({ origins: ['http://*/*', 'https://*/*'] });
			await vi.waitFor(() => expect(close).toHaveBeenCalled());
		});

		it('asks to reload an allowed page that has no content script yet', async () => {
			onTab({ url: 'https://example.com/', status: 'complete' });
			await open();
			await notice();
			expect($('.notice').textContent).toContain('Reload the page');
		});
	});
});
