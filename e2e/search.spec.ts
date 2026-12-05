import { expect, makeSet, readStorage, seedStorage, test } from './fixtures.ts';

declare const chrome: typeof import('wxt/browser').browser;

test.describe('Component search', () => {
	for (const query of ['card', 'Card', 'CARD']) {
		test(`"${query}" highlights every name containing it, and the counts agree`, async ({
			context,
			sw,
			extensionId
		}) => {
			const set = makeSet({ name: 'Components', mode: 'custom' });
			await seedStorage(sw, { activated: true, sets: [set], showInfo: false, setStats: {} });

			const page = await context.newPage();
			await page.goto('/search.html');
			await expect(page.locator('.highlighted-component')).toHaveCount(4);

			const popup = await context.newPage();
			await popup.goto(`chrome-extension://${extensionId}/popup.html`);
			// Typing alone, no Enter or blur.
			await popup.getByRole('textbox', { name: 'Component search' }).pressSequentially(query);

			const highlighted = page.locator('.highlighted-component');
			await expect(highlighted).toHaveCount(3);
			await expect(page.locator('[data-component="Button"].highlighted-component')).toHaveCount(0);

			const tabId = await sw.evaluate(
				async (url) => (await chrome.tabs.query({ url }))[0]?.id,
				page.url()
			);
			await expect
				.poll(async () => (await readStorage(sw)).setStats?.[tabId!]?.[set.id]?.count)
				.toBe(3);
			await expect
				.poll(() => sw.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId!))
				.toBe('3');
		});
	}
});
