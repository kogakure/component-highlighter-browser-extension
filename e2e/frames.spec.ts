import { expect, makeSet, readSession, seedStorage, test } from './fixtures.ts';

declare const chrome: typeof import('wxt/browser').browser;

// Every frame runs the content script and reports its own counts. Each report used to replace the
// tab's counts, so an iframe without matches set the page to 0 (in Chrome, on every popup open).
test('a page counts the components of all its frames', async ({ context, sw }) => {
	const set = makeSet();
	await seedStorage(sw, { activated: true, sets: [set], showInfo: false });
	const page = await context.newPage();
	await page.goto('/frame.html');
	await expect(page.frameLocator('iframe').locator('.highlighted-component')).toHaveCount(2);

	const counts = async () => {
		const { setStats = {} } = await readSession(sw);
		const [tabId] = Object.keys(setStats).map(Number);
		const badge = await sw.evaluate((tabId) => chrome.action.getBadgeText({ tabId }), tabId!);
		return { ...setStats[tabId!]?.[set.id], badge };
	};
	const all = { count: 3, list: ['Footer', 'Header'], badge: '3' };
	await expect.poll(counts).toEqual(all);

	// What the popup sends when it opens: every frame counts again.
	await sw.evaluate(async () => {
		const [tab] = await chrome.tabs.query({ url: 'http://localhost/*' });
		await chrome.tabs.sendMessage(tab!.id!, { type: 'CH_REFRESH' });
	});
	await page.waitForTimeout(500);
	await expect.poll(counts).toEqual(all);

	// A new page in the tab drops the old page's frames.
	await page.goto('/page.html');
	await expect.poll(async () => (await counts()).count).toBe(5);
});
