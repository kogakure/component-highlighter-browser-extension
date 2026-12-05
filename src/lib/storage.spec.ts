import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { makeSet } from './settings';
import { fitsSync, loadSettings, saveSynced } from './storage';

const local = fakeBrowser.storage.local;
const sync = fakeBrowser.storage.sync;
const big = 'a{}'.repeat(3000);

beforeEach(() => fakeBrowser.reset());

describe('fitsSync', () => {
	it('counts the key and the JSON value against 8 KB, in UTF-8 bytes', () => {
		expect(fitsSync('customCSS', 'x'.repeat(8192 - 9 - 2))).toBe(true);
		expect(fitsSync('customCSS', 'x'.repeat(8192 - 9 - 1))).toBe(false);
		expect(fitsSync('customCSS', 'ü'.repeat(4000))).toBe(true);
		expect(fitsSync('customCSS', 'ü'.repeat(4100))).toBe(false);
	});

	it('counts the characters Chrome escapes as 6 bytes', () => {
		expect(fitsSync('customCSS', '<'.repeat(1363))).toBe(true);
		expect(fitsSync('customCSS', '<'.repeat(1364))).toBe(false);
		expect(fitsSync('customCSS', '\u2028'.repeat(1364))).toBe(false);
	});
});

describe('saveSynced and loadSettings', () => {
	it('writes to sync and removes the local copy', async () => {
		const sets = [makeSet()];
		await local.set({ sets: [], customCSS: 'old', activated: true });
		expect(await saveSynced({ sets, customCSS: 'a{}' })).toEqual([]);
		expect(await sync.get(null)).toEqual({ sets, customCSS: 'a{}' });
		expect(await local.get(null)).toEqual({ activated: true });
		expect(await loadSettings(['sets', 'customCSS', 'activated'])).toEqual({
			sets,
			customCSS: 'a{}',
			activated: true
		});
	});

	it('keeps a value too big for sync in local, and still syncs the rest', async () => {
		const sets = [makeSet()];
		await sync.set({ customCSS: 'old' });
		expect(await saveSynced({ sets, customCSS: big })).toEqual(['customCSS']);
		expect(await sync.get(null)).toEqual({ sets });
		expect(await local.get(null)).toEqual({ customCSS: big });
		expect(await loadSettings(['sets', 'customCSS'])).toEqual({ sets, customCSS: big });
	});

	it('moves the value back to sync once it fits again', async () => {
		await saveSynced({ customCSS: big });
		await saveSynced({ customCSS: 'a{}' });
		expect(await sync.get(null)).toEqual({ customCSS: 'a{}' });
		expect(await local.get(null)).toEqual({});
	});
});
