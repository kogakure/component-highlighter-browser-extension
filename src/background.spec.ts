import { beforeEach, describe, expect, it, vi } from 'vitest';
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
const report = (tabId: number, stats: TabStats, frameId = 0, fresh = false) =>
	fakeBrowser.runtime.onMessage.trigger(
		{ type: 'CH_STATS', stats, fresh } satisfies StatsMessage,
		{ tab: { id: tabId }, frameId } as Browser.runtime.MessageSender,
		() => {}
	);
const badge = (tabId: number) => fakeBrowser.action.getBadgeText({ tabId });

// fakeBrowser doesn't mock commands.onCommand or the permission events.
let onCommand: (command: string) => Promise<void> | undefined;
Object.assign(fakeBrowser.commands, {
	onCommand: { addListener: (listener: typeof onCommand) => (onCommand = listener) }
});
let onAdded: (permissions: Browser.permissions.Permissions) => Promise<void>;
Object.assign(fakeBrowser.permissions, {
	onAdded: { addListener: (listener: typeof onAdded) => (onAdded = listener) },
	onRemoved: { addListener: () => {} }
});

let granted: string[];
let registered: string[][];
beforeEach(() => {
	fakeBrowser.reset();
	vi.restoreAllMocks();
	granted = [];
	registered = [];
	const { permissions, scripting, tabs } = fakeBrowser;
	vi.spyOn(permissions, 'getAll').mockImplementation(async () => ({ origins: granted }));
	vi.spyOn(scripting, 'getRegisteredContentScripts').mockResolvedValue([] as never);
	vi.spyOn(scripting, 'registerContentScripts').mockImplementation(async ([script]) => {
		registered.push(script!.matches!);
	});
	vi.spyOn(tabs, 'query').mockResolvedValue([] as never);
	vi.spyOn(permissions, 'request').mockResolvedValue(true as never);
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

	it("adds up the tab's frames, each replacing only its own counts", async () => {
		await report(3, stats(2));
		await report(3, stats(0), 7);
		await report(3, stats(1), 7);
		expect(await counts()).toEqual({ 3: stats(3) });
		expect(await badge(3)).toBe('3');
	});

	it("drops the old page's frames when the top frame of a new page reports", async () => {
		const refresh = vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue(undefined);
		await report(3, stats(2), 7);
		await report(3, stats(1), 0, true);
		expect(await counts()).toEqual({ 3: stats(1) });
		// Frames of the new page that reported before the top frame count again.
		expect(refresh).toHaveBeenCalledWith(3, { type: 'CH_REFRESH' });
	});

	it("removes a closed tab's counts", async () => {
		await Promise.all([report(1, stats(1)), report(2, stats(2))]);
		await fakeBrowser.tabs.onRemoved.trigger(1, { windowId: 1, isWindowClosing: false });
		expect(await counts()).toEqual({ 2: stats(2) });
		const { frameStats } = (await session.get('frameStats')) as { frameStats: object };
		expect(Object.keys(frameStats)).toEqual(['2']);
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

describe('site access', () => {
	it('registers the content script on install when access is there, as after a 1.2.0 update', async () => {
		granted = ['http://*/*', 'https://*/*'];
		await install();
		expect(registered).toEqual([granted]);
	});

	it('registers nothing on a fresh install, and the allowed sites once granted', async () => {
		await install();
		expect(registered).toEqual([]);
		granted = ['http://*/*', 'https://*/*'];
		await onAdded({ origins: granted });
		expect(registered).toEqual([granted]);
		expect(fakeBrowser.tabs.query).toHaveBeenCalledWith({ url: granted, status: 'complete' });
	});

	it('handles counts while starting the script in open tabs is pending', async () => {
		await storage.set({ activated: true, sets: [makeSet()] });
		vi.mocked(fakeBrowser.tabs.query).mockResolvedValue([{ id: 5 }] as never);
		vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockRejectedValue(new Error('no receiver'));
		vi.spyOn(fakeBrowser.scripting, 'insertCSS').mockResolvedValue(undefined);
		// An injection that never finishes, like one into a page that doesn't load.
		vi.spyOn(fakeBrowser.scripting, 'executeScript').mockReturnValue(
			new Promise(() => {}) as never
		);
		void onAdded({ origins: ['http://*/*', 'https://*/*'] });
		await report(3, {});
		expect(await counts()).toEqual({ 3: {} });
		expect(fakeBrowser.scripting.executeScript).toHaveBeenCalled();
	});
});

describe('keyboard shortcut without access', () => {
	it('asks for every site, and opens the popup when turned on without it', async () => {
		const request = vi.spyOn(fakeBrowser.permissions, 'request').mockRejectedValue(new Error());
		const openPopup = vi.spyOn(fakeBrowser.action, 'openPopup').mockResolvedValue(undefined);
		await onCommand('toggle-highlighting');
		expect(request).toHaveBeenCalledWith({ origins: ['http://*/*', 'https://*/*'] });
		expect(await storage.get('activated')).toEqual({ activated: true });
		await vi.waitFor(() => expect(openPopup).toHaveBeenCalledOnce());

		await onCommand('toggle-highlighting');
		expect(await storage.get('activated')).toEqual({ activated: false });
		await new Promise((resolve) => setTimeout(resolve));
		expect(openPopup).toHaveBeenCalledOnce();
	});

	it("doesn't open the popup once access is granted", async () => {
		const openPopup = vi.spyOn(fakeBrowser.action, 'openPopup').mockResolvedValue(undefined);
		await onCommand('toggle-highlighting');
		expect(await storage.get('activated')).toEqual({ activated: true });
		await new Promise((resolve) => setTimeout(resolve));
		expect(openPopup).not.toHaveBeenCalled();
	});
});
