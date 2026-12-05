import { expect, test } from './fixtures.ts';

declare const chrome: typeof import('wxt/browser').browser;

test.describe('Sync', () => {
	test('a custom CSS over 8 KB stays in this browser, with a notice, and still applies', async ({
		context,
		sw,
		extensionId
	}) => {
		const options = await context.newPage();
		await options.goto(`chrome-extension://${extensionId}/options.html`);
		const css = `.highlighted-component { outline-color: rgb(255, 0, 0) !important; }/*${'x'.repeat(9000)}*/`;
		await options.getByLabel('Custom CSS').fill(css);
		await expect(options.getByRole('status').filter({ hasText: 'over 8 KB' })).toBeVisible();
		await expect
			.poll(() => sw.evaluate(() => chrome.storage.local.get('customCSS')))
			.toEqual({ customCSS: css });
		expect(await sw.evaluate(() => chrome.storage.sync.get('customCSS'))).toEqual({});

		await sw.evaluate(() => chrome.storage.local.set({ activated: true }));
		const page = await context.newPage();
		await page.goto('/page.html');
		await expect(page.locator('.highlighted-component').first()).toHaveCSS(
			'outline-color',
			'rgb(255, 0, 0)'
		);
	});

	test("Chrome's 8 KB per item, as fitsSync counts it", async ({ sw }) => {
		const tryWrite = (value: string) =>
			sw.evaluate(
				(v) =>
					chrome.storage.sync.set({ customCSS: v }).then(
						() => true,
						() => false
					),
				value
			);
		// 'customCSS' plus the JSON quotes is 11 bytes.
		expect(await tryWrite('x'.repeat(8192 - 11))).toBe(true);
		expect(await tryWrite('x'.repeat(8192 - 10))).toBe(false);
		// Chrome writes < as \u003C: 6 bytes. fitsSync counts it so (storage.spec.ts).
		expect(await tryWrite('<'.repeat(1363))).toBe(true);
		expect(await tryWrite('<'.repeat(1364))).toBe(false);
	});
});
