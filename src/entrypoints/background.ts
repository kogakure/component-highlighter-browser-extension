/**
 * The background: migrates 1.2.0 settings on install, keeps each tab's match counts in session
 * storage and shows their total on the toolbar icon, and turns highlighting on or off on the
 * keyboard shortcut. It may stop at any time (service worker in Chrome, event page in Firefox), so
 * listeners are registered at once and all state lives in storage.
 */
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import type { Message } from '../lib/messages';
import { migrateLegacy, type Session, type Settings } from '../lib/settings';
import { computeBadgeTotal } from '../lib/stats';

export default defineBackground(() => {
	const storage = browser.storage.local;
	// Counts belong to tabs that exist now; session storage forgets them when the browser closes.
	const session = browser.storage.session;

	// Two tabs reporting at once would both read the old setStats and one write would be lost.
	let queue: Promise<void> = Promise.resolve();
	const serial = (task: () => Promise<void>) =>
		(queue = queue.then(task).catch((error: unknown) => console.error(error)));

	browser.runtime.onInstalled.addListener(() =>
		serial(async () => {
			// Versions before 2.0 kept the counts in local storage.
			await storage.remove('setStats');
			const data = (await storage.get(null)) as Partial<Settings>;
			if (Array.isArray(data.sets)) return;
			// Fresh install, or an update from the flat keys before configuration sets.
			const { keysToRemove, ...payload } = migrateLegacy(data);
			await storage.remove(keysToRemove);
			await storage.set(payload);
		})
	);

	browser.runtime.onMessage.addListener((message: Message, sender) => {
		const tabId = sender.tab?.id;
		if (message?.type !== 'CH_STATS' || tabId == null) return;
		return serial(async () => {
			const { activated, sets } = (await storage.get(['activated', 'sets'])) as Partial<Settings>;
			const { setStats } = (await session.get('setStats')) as Partial<Session>;
			await session.set({ setStats: { ...setStats, [tabId]: message.stats } });

			if (!activated) {
				await browser.action.setBadgeText({ text: '', tabId });
				return;
			}
			const total = computeBadgeTotal(sets ?? [], message.stats);
			await browser.action.setBadgeBackgroundColor({ color: '#3b82f6' });
			await browser.action.setBadgeTextColor({ color: '#ffffff' });
			await browser.action.setBadgeText({ text: total < 1000 ? String(total) : '999+', tabId });
		});
	});

	// The content scripts re-render on the storage change and report counts, which sets the badge.
	browser.commands.onCommand.addListener((command) => {
		if (command !== 'toggle-highlighting') return;
		return serial(async () => {
			const { activated } = (await storage.get('activated')) as Partial<Settings>;
			await storage.set({ activated: !activated });
		});
	});

	browser.tabs.onRemoved.addListener((tabId) =>
		serial(async () => {
			const { setStats } = (await session.get('setStats')) as Partial<Session>;
			if (!setStats || !(tabId in setStats)) return;
			delete setStats[tabId];
			await session.set({ setStats });
		})
	);
});
