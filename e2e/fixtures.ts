import { test as base, chromium, type Worker } from '@playwright/test';
import path from 'node:path';
import type { Session, Settings } from '../src/lib/settings.ts';

export { makeSet } from '../src/lib/settings.ts';

// Built by `pnpm test:e2e` with E2E=1: it starts with access to every site (wxt.config.ts).
const EXT_PATH = path.resolve(import.meta.dirname, '../.output/e2e/chrome-mv3');

// The service worker's global; the specs only use storage.local, storage.sync and storage.session.
declare const chrome: typeof import('wxt/browser').browser;

export const test = base.extend<{ sw: Worker; extensionId: string }>({
	// A fresh persistent context with the extension per test.
	context: async ({ baseURL }, use) => {
		const context = await chromium.launchPersistentContext('', {
			baseURL,
			// Playwright's headless shell can't load extensions; Chromium's new headless can.
			channel: 'chromium',
			args: [`--disable-extensions-except=${EXT_PATH}`, `--load-extension=${EXT_PATH}`]
		});
		const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
		// onInstalled writes `sets` last; seeding before that would be overwritten.
		await expect
			.poll(() =>
				sw.evaluate(async () => Array.isArray((await chrome.storage.local.get('sets')).sets))
			)
			.toBe(true);
		await use(context);
		await context.close();
	},

	sw: async ({ context }, use) => {
		await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
	},

	extensionId: async ({ sw }, use) => {
		await use(new URL(sw.url()).hostname);
	}
});

export const expect = test.expect;

// Sets and custom CSS go to sync storage, the rest to local, like the extension keeps them.
export async function seedStorage(sw: Worker, data: Partial<Settings>) {
	const { sets, customCSS, ...rest } = data;
	const synced = { ...(sets && { sets }), ...(customCSS != null && { customCSS }) };
	await sw.evaluate(
		([l, s]) => Promise.all([chrome.storage.local.set(l), chrome.storage.sync.set(s)]),
		[rest, synced] as const
	);
}

export async function readStorage(sw: Worker) {
	return sw.evaluate(async () => ({
		...(await chrome.storage.local.get(null)),
		...(await chrome.storage.sync.get(null))
	})) as Promise<Partial<Settings>>;
}

export async function readSession(sw: Worker) {
	return sw.evaluate(() => chrome.storage.session.get(null)) as Promise<Partial<Session>>;
}
