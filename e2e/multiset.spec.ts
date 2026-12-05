import { expect, makeSet, seedStorage, test } from './fixtures.ts';

test.describe('Multiple sets at once', () => {
	test('two enabled sets highlight their own elements', async ({ context, sw }) => {
		const setA = makeSet({ dataAttribute: 'data-component', highlightColor: '#ff0000' });
		const setB = makeSet({ dataAttribute: 'data-widget', highlightColor: '#00ff00' });
		await seedStorage(sw, { activated: true, sets: [setA, setB], showInfo: false, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');

		// 5 data-component + 2 data-widget
		await expect(page.locator('.highlighted-component')).toHaveCount(7);
		await expect(page.locator('#btn-a')).toHaveCSS('--highlight-color', '#ff0000');
		await expect(page.locator('#widget-sidebar')).toHaveCSS('--highlight-color', '#00ff00');
	});

	test('a disabled set is skipped', async ({ context, sw }) => {
		const setA = makeSet({ dataAttribute: 'data-component' });
		const setB = makeSet({ dataAttribute: 'data-widget', enabled: false });
		await seedStorage(sw, { activated: true, sets: [setA, setB], showInfo: false, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');

		await expect(page.locator('.highlighted-component')).toHaveCount(5);
		await expect(page.locator('#widget-sidebar.highlighted-component')).toHaveCount(0);
	});
});
