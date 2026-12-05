import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from './entrypoints/background';
import type { StatsMessage } from './lib/messages';
import { makeSet, OLD_KEYS, SET_DEFAULTS, type TabStats } from './lib/settings';

const storage = fakeBrowser.storage.local;
const install = () => fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' } as never);
const report = (tabId: number, stats: TabStats) =>
	fakeBrowser.runtime.onMessage.trigger(
		{ type: 'CH_STATS', stats } satisfies StatsMessage,
		{ tab: { id: tabId } } as Browser.runtime.MessageSender,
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
		expect(data).toMatchObject({ activated: false, showInfo: false, customCSS: '', setStats: {} });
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

	it('keeps migrated settings and only adds setStats', async () => {
		const mine = makeSet({ name: 'Mine' });
		const sets = [mine];
		await storage.set({ sets, activated: true });
		await install();
		expect(await storage.get(null)).toEqual({ sets, activated: true, setStats: {} });

		const setStats = { 7: { [mine.id]: { count: 1, list: ['A'] } } };
		await storage.set({ setStats });
		await install();
		expect((await storage.get('setStats')).setStats).toEqual(setStats);
	});
});

describe('per-tab counts and badge', () => {
	const set = makeSet();
	const off = makeSet({ enabled: false });
	const stats = (count: number, offCount = 0): TabStats => ({
		[set.id]: { count, list: [] },
		[off.id]: { count: offCount, list: [] }
	});

	beforeEach(() => storage.set({ activated: true, sets: [set, off], setStats: {} }));

	it("stores a tab's counts and shows the enabled sets' total", async () => {
		await report(3, stats(5, 100));
		expect((await storage.get('setStats')).setStats).toEqual({ 3: stats(5, 100) });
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
		expect((await storage.get('setStats')).setStats).toEqual({ 1: stats(1), 2: stats(2) });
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
		expect((await storage.get('setStats')).setStats).toEqual({});
	});

	it("removes a closed tab's counts", async () => {
		await Promise.all([report(1, stats(1)), report(2, stats(2))]);
		await fakeBrowser.tabs.onRemoved.trigger(1, { windowId: 1, isWindowClosing: false });
		expect((await storage.get('setStats')).setStats).toEqual({ 2: stats(2) });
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
		expect(fakeBrowser.tabs.query).toHaveBeenCalledWith({ url: granted });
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
