import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
	plugins: [WxtVitest()],
	// The first specs come with the manifest and the settings issues.
	test: { include: ['src/**/*.spec.ts'], passWithNoTests: true }
});
