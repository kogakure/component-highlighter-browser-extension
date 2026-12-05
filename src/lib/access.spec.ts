import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { originsFor, unreachable } from './access';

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
