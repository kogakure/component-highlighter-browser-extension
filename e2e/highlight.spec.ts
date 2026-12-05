import { expect, makeSet, seedStorage, test } from './fixtures.ts';

test.describe('Content script highlighting', () => {
	test('no highlights when the extension is not activated', async ({ context, sw }) => {
		await seedStorage(sw, { activated: false, sets: [makeSet()], showInfo: false, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');
		await page.waitForLoadState('networkidle');

		await expect(page.locator('.highlighted-component')).toHaveCount(0);
	});

	test('highlights matching elements when activated', async ({ context, sw }) => {
		await seedStorage(sw, { activated: true, sets: [makeSet()], showInfo: false, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');

		// data-component: Button ×2, Card, Icon (img), Logo (svg)
		await expect(page.locator('.highlighted-component')).toHaveCount(5);
	});

	test('applies the set’s custom properties to highlighted elements', async ({ context, sw }) => {
		const set = makeSet({ highlightColor: '#ff0000', outlineStyle: 'dashed', outlineWidth: 3 });
		await seedStorage(sw, { activated: true, sets: [set], showInfo: false, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');
		await expect(page.locator('.highlighted-component')).toHaveCount(5);

		const btn = page.locator('#btn-a');
		await expect(btn).toHaveCSS('--highlight-color', '#ff0000');
		await expect(btn).toHaveCSS('--ch-outline-style', 'dashed');
	});

	test('shows info labels when showInfo is on', async ({ context, sw }) => {
		await seedStorage(sw, { activated: true, sets: [makeSet()], showInfo: true, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');

		// Labels for the non-SVG elements: Button ×2, Card, Icon (img)
		await expect(page.locator('.info-layer')).toHaveCount(4);
	});

	test('SVG element is highlighted but gets no info label', async ({ context, sw }) => {
		await seedStorage(sw, { activated: true, sets: [makeSet()], showInfo: true, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');

		await expect(page.locator('#svg-logo.highlighted-component')).toHaveCount(1);
		await expect(page.locator('.info-layer')).toHaveCount(4);
		await expect(page.locator('[data-ch-overlay] .info-layer', { hasText: 'Logo' })).toHaveCount(0);
	});

	test('removes highlights when deactivated', async ({ context, sw }) => {
		await seedStorage(sw, { activated: true, sets: [makeSet()], showInfo: false, setStats: {} });

		const page = await context.newPage();
		await page.goto('/page.html');
		await expect(page.locator('.highlighted-component')).toHaveCount(5);

		await seedStorage(sw, { activated: false });
		await expect(page.locator('.highlighted-component')).toHaveCount(0);
	});
});
