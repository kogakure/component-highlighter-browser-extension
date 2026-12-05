import { expect, makeSet, readStorage, seedStorage, test } from './fixtures.ts';

test.describe('Per-tab counts', () => {
	test('each tab reports its own counts', async ({ context, sw }) => {
		const set = makeSet();
		await seedStorage(sw, { activated: true, sets: [set], showInfo: false, setStats: {} });

		const page1 = await context.newPage();
		const page2 = await context.newPage();
		await page1.goto('/page.html');
		await page2.goto('/page.html');

		await expect
			.poll(async () => Object.keys((await readStorage(sw)).setStats ?? {}).length)
			.toBeGreaterThanOrEqual(2);

		const { setStats = {} } = await readStorage(sw);
		for (const stats of Object.values(setStats)) {
			expect(stats[set.id]?.count).toBe(5);
		}
	});

	test('a closed tab’s counts are removed', async ({ context, sw }) => {
		await seedStorage(sw, { activated: true, sets: [makeSet()], showInfo: false, setStats: {} });
		const tabCount = async () => Object.keys((await readStorage(sw)).setStats ?? {}).length;

		const page = await context.newPage();
		await page.goto('/page.html');
		await expect.poll(tabCount).toBe(1);

		await page.close();
		await expect.poll(tabCount).toBe(0);
	});
});
