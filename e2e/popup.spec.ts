import { expect, makeSet, readStorage, seedStorage, test } from './fixtures.ts';

test('popup: Activate turns highlighting on for an open page', async ({
	context,
	sw,
	extensionId
}) => {
	const set = makeSet({ name: 'Components' });
	await seedStorage(sw, { activated: false, sets: [set], showInfo: false, setStats: {} });

	const page = await context.newPage();
	await page.goto('/page.html');
	await expect(page.locator('.highlighted-component')).toHaveCount(0);

	// Opened as a tab, the popup's active tab is itself, so its counts aren't checked here.
	const popup = await context.newPage();
	await popup.goto(`chrome-extension://${extensionId}/popup.html`);
	await expect(popup.getByRole('button', { name: /Components/ })).toBeVisible();
	await popup.getByRole('button', { name: 'Activate' }).click();

	await expect(popup.getByRole('button', { name: 'Deactivate' })).toBeVisible();
	expect((await readStorage(sw)).activated).toBe(true);
	await expect(page.locator('.highlighted-component')).toHaveCount(5);
});
