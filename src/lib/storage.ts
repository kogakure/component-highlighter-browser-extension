/**
 * Sets and custom CSS live in `storage.sync`, so they follow the user to their other browsers. A
 * value too big for one sync item stays in `storage.local` on this browser instead. Everything else
 * (`activated`, `showInfo`, `lastActiveSetId`) is per browser and stays local.
 */
import { browser } from 'wxt/browser';
import type { Settings } from './settings';

export const SYNC_KEYS = ['sets', 'customCSS'] as const;
export type SyncKey = (typeof SYNC_KEYS)[number];

// QUOTA_BYTES_PER_ITEM of storage.sync, the same in Chrome and Firefox; counts key and JSON value.
const QUOTA_BYTES_PER_ITEM = 8192;

export function fitsSync(key: string, value: unknown): boolean {
	// Chrome writes <, U+2028 and U+2029 as \uXXXX (6 bytes); JSON.stringify doesn't escape them.
	const json = JSON.stringify(value).replace(/[<\u2028\u2029]/g, '\\u0000');
	return new TextEncoder().encode(key + json).length <= QUOTA_BYTES_PER_ITEM;
}

/**
 * Reads settings from both areas. Sync wins: a synced key is in local only as a leftover, and a key
 * too big for sync was removed from sync when it was written to local.
 */
export async function loadSettings<K extends keyof Settings>(
	keys: readonly K[]
): Promise<Partial<Pick<Settings, K>>> {
	const [local, sync] = await Promise.all([
		browser.storage.local.get([...keys]),
		browser.storage.sync.get([...keys])
	]);
	// Skips keys sync has no value for (fakeBrowser returns them as undefined).
	const synced = Object.entries(sync).filter(([, value]) => value != null);
	return { ...local, ...Object.fromEntries(synced) } as Partial<Pick<Settings, K>>;
}

/**
 * Writes sets and custom CSS to sync, one item each, so one that is too big doesn't fail the other.
 * Returns the keys that were too big and were saved on this browser only.
 *
 * Listeners see a removal (no `newValue`) from the other area as a value moves; they ignore
 * it, since the area written gets the same value.
 */
export async function saveSynced(data: Partial<Pick<Settings, SyncKey>>): Promise<SyncKey[]> {
	const kept: SyncKey[] = [];
	for (const key of SYNC_KEYS) {
		if (!(key in data)) continue;
		const value = data[key];
		if (fitsSync(key, value)) {
			await browser.storage.sync.set({ [key]: value });
			await browser.storage.local.remove(key);
		} else {
			await browser.storage.local.set({ [key]: value });
			await browser.storage.sync.remove(key);
			kept.push(key);
		}
	}
	return kept;
}
