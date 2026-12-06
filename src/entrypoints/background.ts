/**
 * The background: migrates 1.2.0 settings on install and moves sets and custom CSS to sync storage, keeps each tab's match counts in session
 * storage and shows their total on the toolbar icon, and turns highlighting on or off on the
 * keyboard shortcut. It may stop at any time (service worker in Chrome, event page in Firefox), so
 * listeners are registered at once and all state lives in storage.
 */
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { HOSTS, injectIntoOpenTabs, syncContentScript } from '../lib/access';
import type { Message, RefreshMessage } from '../lib/messages';
import { migrateLegacy, type Session, type Settings } from '../lib/settings';
import { computeBadgeTotal, mergeFrames } from '../lib/stats';
import { loadSettings, saveSynced, SYNC_KEYS } from '../lib/storage';

export default defineBackground(() => {
	const storage = browser.storage.local;
	// Counts belong to tabs that exist now; session storage forgets them when the browser closes.
	const session = browser.storage.session;

	// Two tabs reporting at once would both read the old setStats and one write would be lost.
	let queue: Promise<void> = Promise.resolve();
	const serial = (task: () => Promise<void>) =>
		(queue = queue.then(task).catch((error: unknown) => console.error(error)));

	// The content script runs where the user allowed it (SI-614). An update clears registered
	// scripts, so install registers again, before the migration below.
	const sync = () => serial(async () => void (await syncContentScript()));
	browser.runtime.onInstalled.addListener(sync);
	browser.runtime.onStartup.addListener(sync);
	browser.permissions.onRemoved.addListener(sync);
	// Injecting runs outside the queue: it can take a while, and counts shouldn't wait for it.
	browser.permissions.onAdded.addListener(({ origins }) =>
		Promise.all([sync(), injectIntoOpenTabs(origins).catch((e: unknown) => console.error(e))])
	);

	browser.runtime.onInstalled.addListener(({ reason }) =>
		serial(async () => {
			// Versions before 2.0 kept the counts in local storage.
			await storage.remove('setStats');
			const data = (await storage.get(null)) as Partial<Settings>;
			const synced = Array.isArray((await browser.storage.sync.get('sets')).sets);
			if (!Array.isArray(data.sets) && !synced) {
				// Fresh install, or an update from the flat keys before configuration sets.
				const { keysToRemove, ...payload } = migrateLegacy(data);
				await storage.remove(keysToRemove);
				await storage.set(payload);
			}
			// Versions before 2.0 kept sets and custom CSS in local storage. Only on update: a fresh
			// install keeps its default set local until the first edit, so it can't overwrite sets
			// another browser synced. Sets already in sync win over this browser's.
			if (reason !== 'update' || synced) return;
			const local = (await storage.get([...SYNC_KEYS])) as Partial<Settings>;
			if (Array.isArray(local.sets)) await saveSynced(local);
		})
	);

	browser.runtime.onMessage.addListener((message: Message, sender) => {
		const tabId = sender.tab?.id;
		if (message?.type !== 'CH_STATS' || tabId == null) return;
		const frameId = sender.frameId ?? 0;
		return serial(async () => {
			const { activated, sets } = await loadSettings(['activated', 'sets']);
			const { setStats, frameStats } = (await session.get([
				'setStats',
				'frameStats'
			])) as Partial<Session>;
			// The content script runs in every frame, and each reports only its own matches.
			// shortcut: an iframe removed from the page keeps its counts until the next page load;
			// clear it on `pagehide` if that ever shows.
			let frames = { ...frameStats?.[tabId], [frameId]: message.stats };
			if (frameId === 0 && message.fresh) {
				// A new page: the frames of the old one are gone. Frames of this page that reported
				// before the top frame are asked again.
				if (Object.keys(frames).length > 1) {
					browser.tabs
						.sendMessage(tabId, { type: 'CH_REFRESH' } satisfies RefreshMessage)
						.catch(() => {});
				}
				frames = { 0: message.stats };
			}
			const tabStats = mergeFrames(frames);
			await session.set({
				setStats: { ...setStats, [tabId]: tabStats },
				frameStats: { ...frameStats, [tabId]: frames }
			});

			if (!activated) {
				await browser.action.setBadgeText({ text: '', tabId });
				return;
			}
			const total = computeBadgeTotal(sets ?? [], tabStats);
			await browser.action.setBadgeBackgroundColor({ color: '#3b82f6' });
			await browser.action.setBadgeTextColor({ color: '#ffffff' });
			await browser.action.setBadgeText({ text: total < 1000 ? String(total) : '999+', tabId });
		});
	});

	// The content scripts re-render on the storage change and report counts, which sets the badge.
	browser.commands.onCommand.addListener((command) => {
		if (command !== 'toggle-highlighting') return;
		// A shortcut counts as a user gesture only until the first await, so access is asked for at
		// once, before knowing the direction (no prompt once allowed). Chrome may refuse it here.
		const allowed = browser.permissions.request({ origins: HOSTS }).catch(() => false);
		return serial(async () => {
			const { activated } = (await storage.get('activated')) as Partial<Settings>;
			await storage.set({ activated: !activated });
			// Turned on without access: the popup says so and offers it. Not awaited here, so an
			// unanswered prompt doesn't hold up the queue.
			if (activated) return;
			void allowed.then(async (ok) => {
				if (!ok) await browser.action.openPopup().catch(() => {});
			});
		});
	});

	browser.tabs.onRemoved.addListener((tabId) =>
		serial(async () => {
			const { setStats, frameStats } = (await session.get([
				'setStats',
				'frameStats'
			])) as Partial<Session>;
			if (!setStats || !(tabId in setStats)) return;
			delete setStats[tabId];
			delete frameStats?.[tabId];
			await session.set({ setStats, frameStats: frameStats ?? {} });
		})
	);
});
