import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
	// WxtVitest doesn't load WXT modules, so component specs need the Svelte plugin itself.
	plugins: [WxtVitest(), svelte()],
	// Svelte's browser build, so mount() works in happy-dom.
	resolve: { conditions: ['browser'] },
	test: { include: ['src/**/*.spec.ts'] }
});
