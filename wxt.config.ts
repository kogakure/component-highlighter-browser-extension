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
	// `pnpm test:e2e` builds here with E2E=1: Playwright can't answer the access prompt.
	...(process.env.E2E ? { outDir: '.output/e2e' } : {}),
	// `pnpm zip`: component-highlighter-<version>-{chrome,firefox,sources}.zip in .output/. The
	// sources zip is for addons.mozilla.org: what a reviewer needs to rebuild the Firefox zip
	// (REVIEW.md) and the fixture page to test it.
	zip: {
		name: 'component-highlighter',
		// .npmrc and .nvmrc start with a dot; every other hidden path is excluded below.
		dotSources: true,
		includeSources: [
			'{package.json,pnpm-lock.yaml,pnpm-workspace.yaml,.npmrc,.nvmrc}',
			'{tsconfig.json,wxt.config.ts,README.md,REVIEW.md,LICENSE}',
			'{public,src}/**',
			'e2e/server.ts',
			'e2e/fixtures/**'
		],
		excludeSources: ['.output/**', '.wxt/**', '**/.DS_Store', '**/.env*']
	},
	manifest: ({ browser }) => ({
		name: 'Component Highlighter',
		description: 'Highlights the elements on a page that carry a data attribute you choose.',
		// `scripting` registers the content script once the user allows sites (src/lib/access.ts).
		permissions: ['storage', 'scripting'],
		// Asked for on the first Activate, so installing shows no warning. Chrome keeps the access
		// that 1.2.0 users granted when it moves from required to optional.
		optional_host_permissions: ['http://*/*', 'https://*/*'],
		// The e2e build starts with access, like an update from 1.2.0; never in a release build.
		...(process.env.E2E ? { host_permissions: ['http://*/*', 'https://*/*'] } : {}),
		// Both keys can be changed in chrome://extensions/shortcuts and Firefox's add-on shortcuts.
		commands: {
			_execute_action: { suggested_key: { default: 'Alt+Shift+C' } },
			'toggle-highlighting': {
				suggested_key: { default: 'Alt+Shift+K' },
				description: 'Turn highlighting on or off'
			}
		},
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
