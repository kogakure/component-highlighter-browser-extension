import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Browser } from 'wxt/browser';
import { injectIntoOpenTabs, originsFor, syncContentScript, unreachable } from './access';

let allowed: boolean;
beforeEach(() => {
	allowed = true;
	vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(async () => allowed);
});

describe('originsFor', () => {
	it("is the site's pattern on http and https, any port", () => {
		expect(originsFor('https://example.com:8080/a?b')).toEqual(['https://example.com/*']);
		expect(originsFor('http://localhost:5173/')).toEqual(['http://localhost/*']);
	});

	it('is nothing on browser pages', () => {
		expect(originsFor('chrome://extensions/')).toEqual([]);
		expect(originsFor('about:addons')).toEqual([]);
	});

	it('is every page when the URL is hidden', () => {
		expect(originsFor()).toEqual(['http://*/*', 'https://*/*']);
	});
});

describe('unreachable', () => {
	it('is restricted on browser pages', async () => {
		expect(await unreachable({ url: 'chrome://extensions/', status: 'complete' })).toBe(
			'restricted'
		);
		// Hidden URL although the extension has access: not an http or https page.
		expect(await unreachable({ status: 'complete' })).toBe('restricted');
	});

	it('is no-access when site access is off', async () => {
		allowed = false;
		expect(await unreachable({ status: 'complete' })).toBe('no-access');
		expect(await unreachable({ url: 'https://example.com/', status: 'complete' })).toBe(
			'no-access'
		);
		expect(fakeBrowser.permissions.contains).toHaveBeenLastCalledWith({
			origins: ['https://example.com/*']
		});
	});

	it('is reload on an allowed page without the content script, nothing while it loads', async () => {
		expect(await unreachable({ url: 'https://example.com/', status: 'complete' })).toBe('reload');
		expect(await unreachable({ url: 'https://example.com/', status: 'loading' })).toBeUndefined();
	});
});

describe('syncContentScript', () => {
	let granted: string[];
	let registered: Browser.scripting.RegisteredContentScript[];
	beforeEach(() => {
		granted = [];
		registered = [];
		const { scripting, permissions } = fakeBrowser;
		vi.spyOn(permissions, 'getAll').mockImplementation(async () => ({ origins: granted }));
		vi.spyOn(scripting, 'getRegisteredContentScripts').mockImplementation(async () => registered);
		vi.spyOn(scripting, 'registerContentScripts').mockImplementation(async (list) => {
			if (registered.length) throw new Error('Duplicate script ID');
			registered = list;
		});
		vi.spyOn(scripting, 'unregisterContentScripts').mockImplementation(async () => {
			registered = [];
		});
	});

	it('registers nothing before any site is allowed', async () => {
		expect(await syncContentScript()).toEqual([]);
		expect(registered).toEqual([]);
	});

	it('registers the script with its CSS on the allowed sites, in every frame when idle', async () => {
		granted = ['http://*/*', 'https://*/*'];
		await syncContentScript();
		expect(registered).toEqual([
			{
				id: 'content',
				js: ['/content-scripts/content.js'],
				css: ['/content-scripts/content.css'],
				matches: ['http://*/*', 'https://*/*'],
				allFrames: true,
				runAt: 'document_idle',
				persistAcrossSessions: true
			}
		]);
	});

	it('follows the allowed sites as they change, and removes the script when none are left', async () => {
		granted = ['https://example.com/*'];
		await syncContentScript();
		granted = ['https://example.com/*', 'http://*/*', 'https://*/*'];
		await syncContentScript();
		expect(registered[0]?.matches).toEqual(granted);
		granted = [];
		await syncContentScript();
		expect(registered).toEqual([]);
	});
});

describe('injectIntoOpenTabs', () => {
	let inject: ReturnType<typeof vi.fn>;
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([{ id: 1 }, { id: 2 }] as never);
		// Tab 1 has the content script; tab 2 doesn't.
		vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async (id: number) => {
			if (id !== 1) throw new Error('Receiving end does not exist');
		});
		inject = vi.fn(async () => []);
		vi.spyOn(fakeBrowser.scripting, 'executeScript').mockImplementation(inject as never);
		vi.spyOn(fakeBrowser.scripting, 'insertCSS').mockResolvedValue(undefined);
	});

	it('starts the script in open tabs of the new sites that lack it', async () => {
		await injectIntoOpenTabs(['http://*/*', 'https://*/*']);
		expect(fakeBrowser.tabs.query).toHaveBeenCalledWith({
			url: ['http://*/*', 'https://*/*'],
			status: 'complete'
		});
		expect(inject).toHaveBeenCalledExactlyOnceWith({
			target: { tabId: 2, allFrames: true },
			files: ['/content-scripts/content.js']
		});
		expect(fakeBrowser.scripting.insertCSS).toHaveBeenCalledExactlyOnceWith({
			target: { tabId: 2, allFrames: true },
			files: ['/content-scripts/content.css']
		});
	});

	it('does nothing without new http or https sites, and survives pages that refuse', async () => {
		await injectIntoOpenTabs([]);
		await injectIntoOpenTabs();
		expect(fakeBrowser.tabs.query).not.toHaveBeenCalled();
		inject.mockRejectedValue(new Error('Cannot access contents of the page'));
		await expect(injectIntoOpenTabs(['https://example.com/*'])).resolves.toBeUndefined();
	});
});
