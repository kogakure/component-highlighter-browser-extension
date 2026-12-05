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
	manifestVersion: 3,
	manifest: ({ browser }) => ({
		name: 'Component Highlighter',
		description: 'Highlights the elements on a page that carry a data attribute you choose.',
		permissions: ['storage'],
		// The content script highlights on every page, as in 1.2.0; the store listing keeps these.
		host_permissions: ['http://*/*', 'https://*/*'],
		...(browser === 'firefox'
			? {
					browser_specific_settings: {
						gecko: {
							// Mozilla ties the signed add-on to this ID for good. It only looks like an email.
							id: 'component-highlighter@kogakure',
							strict_min_version: '140.0',
							// Settings and counts stay in the browser; nothing is sent anywhere.
							data_collection_permissions: { required: ['none'] }
						}
					}
				}
			: {})
	})
});
