import { beforeEach, describe, expect, it } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from './entrypoints/background';
import type { StatsMessage } from './lib/messages';
import { makeSet, OLD_KEYS, SET_DEFAULTS, type TabStats } from './lib/settings';

const storage = fakeBrowser.storage.local;
const local = storage;
const session = fakeBrowser.storage.session;
const sync = fakeBrowser.storage.sync;
const counts = async () => (await session.get('setStats')).setStats;
const install = () => fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' } as never);
const update = () => fakeBrowser.runtime.onInstalled.trigger({ reason: 'update' } as never);
const report = (tabId: number, stats: TabStats) =>
	fakeBrowser.runtime.onMessage.trigger(
		{ type: 'CH_STATS', stats } satisfies StatsMessage,
		{ tab: { id: tabId } } as Browser.runtime.MessageSender,
		() => {}
	);
const badge = (tabId: number) => fakeBrowser.action.getBadgeText({ tabId });

// fakeBrowser doesn't mock commands.onCommand.
let onCommand: (command: string) => Promise<void> | undefined;
Object.assign(fakeBrowser.commands, {
	onCommand: { addListener: (listener: typeof onCommand) => (onCommand = listener) }
});

beforeEach(() => {
	fakeBrowser.reset();
	background.main();
});

describe('install migration', () => {
	it('writes the defaults on a fresh install', async () => {
		await install();
		const data = await storage.get(null);
		expect(data).toEqual({
			activated: false,
			showInfo: false,
			customCSS: '',
			sets: [{ ...SET_DEFAULTS, id: expect.any(String) }]
		});
		expect(data.sets).toEqual([{ ...SET_DEFAULTS, id: expect.any(String) }]);
	});

	it('turns the flat 1.2.0 keys into one set and removes them', async () => {
		await storage.set({
			activated: true,
			dataAttribute: 'data-qa',
			highlightColor: '#ff0000',
			mode: 'selected',
			selectedComponent: 'Button',
			componentCount: 4,
			componentList: ['Button']
		});
		await install();
		const data = await storage.get(null);
		expect(data.activated).toBe(true);
		expect(data.sets).toEqual([
			expect.objectContaining({
				dataAttribute: 'data-qa',
				highlightColor: '#ff0000',
				mode: 'selected',
				selectedComponent: 'Button'
			})
		]);
		for (const key of OLD_KEYS) expect(data).not.toHaveProperty(key);
	});

	it('keeps the defaults local on a fresh install, so they cannot overwrite synced sets', async () => {
		await install();
		expect(await sync.get(null)).toEqual({});
	});

	it('writes no default set on a fresh install when sets are already synced', async () => {
		const sets = [makeSet({ name: 'Synced' })];
		await sync.set({ sets });
		await install();
		expect(await local.get('sets')).toEqual({});
		expect(await sync.get(null)).toEqual({ sets });
	});

	it('moves sets and custom CSS to sync on update', async () => {
		const sets = [makeSet({ name: 'Mine' })];
		await local.set({ sets, customCSS: 'a{}', activated: true });
		await update();
		expect(await sync.get(null)).toEqual({ sets, customCSS: 'a{}' });
		expect(await local.get(null)).toEqual({ activated: true });
	});

	it('moves the flat 1.2.0 keys to sync as one set on update', async () => {
		await local.set({ activated: true, highlightColor: '#ff0000' });
		await update();
		expect((await sync.get('sets')).sets).toEqual([
			expect.objectContaining({ highlightColor: '#ff0000' })
		]);
		expect(await local.get(null)).toEqual({ activated: true, showInfo: false });
	});

	it("keeps synced sets on update instead of this browser's", async () => {
		const synced = [makeSet({ name: 'Synced' })];
		await sync.set({ sets: synced });
		await local.set({ sets: [makeSet({ name: 'Local' })] });
		await update();
		expect(await sync.get(null)).toEqual({ sets: synced });
	});

	it('keeps migrated settings and removes the old local setStats', async () => {
		const mine = makeSet({ name: 'Mine' });
		const sets = [mine];
		const setStats = { 7: { [mine.id]: { count: 1, list: ['A'] } } };
		await storage.set({ sets, activated: true, setStats });
		await install();
		expect(await storage.get(null)).toEqual({ sets, activated: true });
	});
});

describe('per-tab counts and badge', () => {
	const set = makeSet();
	const off = makeSet({ enabled: false });
	const stats = (count: number, offCount = 0): TabStats => ({
		[set.id]: { count, list: [] },
		[off.id]: { count: offCount, list: [] }
	});

	beforeEach(() => storage.set({ activated: true, sets: [set, off] }));

	it("stores a tab's counts and shows the enabled sets' total", async () => {
		await report(3, stats(5, 100));
		expect(await counts()).toEqual({ 3: stats(5, 100) });
		expect(await storage.get('setStats')).toEqual({});
		expect(await badge(3)).toBe('5');
		expect(await fakeBrowser.action.getBadgeBackgroundColor({})).toEqual([59, 130, 246, 255]);
	});

	it('shows 999+ above 999', async () => {
		await report(3, stats(999));
		expect(await badge(3)).toBe('999');
		await report(3, stats(1000));
		expect(await badge(3)).toBe('999+');
	});

	it('clears the badge while deactivated', async () => {
		await report(3, stats(5));
		await storage.set({ activated: false });
		await report(3, stats(5));
		expect(await badge(3)).toBe('');
	});

	it('keeps both tabs when they report at the same time', async () => {
		await Promise.all([report(1, stats(1)), report(2, stats(2))]);
		expect(await counts()).toEqual({ 1: stats(1), 2: stats(2) });
	});

	it('ignores messages without a tab and other message types', async () => {
		await fakeBrowser.runtime.onMessage.trigger(
			{ type: 'CH_STATS', stats: stats(1) },
			{},
			() => {}
		);
		await fakeBrowser.runtime.onMessage.trigger(
			{ type: 'CH_REFRESH' },
			{ tab: { id: 1 } } as Browser.runtime.MessageSender,
			() => {}
		);
		expect(await counts()).toBeUndefined();
	});

	it("removes a closed tab's counts", async () => {
		await Promise.all([report(1, stats(1)), report(2, stats(2))]);
		await fakeBrowser.tabs.onRemoved.trigger(1, { windowId: 1, isWindowClosing: false });
		expect(await counts()).toEqual({ 2: stats(2) });
	});
});

describe('keyboard shortcut', () => {
	it('turns highlighting on and off', async () => {
		await onCommand('toggle-highlighting');
		expect(await storage.get('activated')).toEqual({ activated: true });
		await onCommand('toggle-highlighting');
		expect(await storage.get('activated')).toEqual({ activated: false });
	});

	it('ignores other commands', async () => {
		await onCommand('something-else');
		expect(await storage.get(null)).toEqual({});
	});
});
