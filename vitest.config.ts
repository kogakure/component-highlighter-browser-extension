import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
	plugins: [WxtVitest(), svelte()],
	// Svelte's browser build, so component specs can mount.
	resolve: { conditions: ['browser'] },
	test: { include: ['src/**/*.spec.ts'], passWithNoTests: true }
});
