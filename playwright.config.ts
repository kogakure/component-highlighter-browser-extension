import { defineConfig } from '@playwright/test';

export default defineConfig({
	// Not Playwright's default match: it would also pick up the Vitest specs in src/.
	testDir: 'e2e',
	// One persistent context with the extension at a time.
	workers: 1,
	webServer: {
		command: 'node e2e/server.ts',
		url: 'http://localhost:5577/page.html',
		reuseExistingServer: true
	},
	use: { baseURL: 'http://localhost:5577' }
});
