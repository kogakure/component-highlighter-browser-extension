import { defineConfig } from 'wxt';

/**
 * Component Highlighter: `wxt build` makes the Chrome extension, `wxt build -b firefox` the
 * Firefox one; both are Manifest V3.
 */
export default defineConfig({
	srcDir: 'src',
	modules: ['@wxt-dev/module-svelte'],
	// Imports are written out.
	imports: false,
	// WXT builds Firefox as MV2 unless told.
	manifestVersion: 3
});
