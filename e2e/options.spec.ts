import { expect, readStorage, test } from './fixtures.ts';

test('options: adding a set stores it', async ({ context, sw, extensionId }) => {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/options.html`);
	await expect(page.getByRole('heading', { name: 'Configuration Sets' })).toBeVisible();
	await expect(page.getByRole('tab')).toHaveCount(1);

	await page.getByRole('button', { name: '+ Add Set' }).click();

	await expect(page.getByRole('tab')).toHaveCount(2);
	await expect.poll(async () => (await readStorage(sw)).sets?.length).toBe(2);
});
