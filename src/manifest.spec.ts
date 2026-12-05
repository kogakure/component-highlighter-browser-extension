/**
 * Builds both extensions from the one codebase and checks what they ask the browser for (SI-596).
 */
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Manifest = Record<string, unknown> & {
	permissions?: string[];
	host_permissions?: string[];
	optional_host_permissions?: string[];
};

const root = join(import.meta.dirname, '..');
const manifests: Record<'chrome' | 'firefox', Manifest> = {} as never;
let outDir = '';

/** WXT's build, in a Node of its own: inside Vitest's module graph WXT can't load. */
const BUILD = `
import { build } from 'wxt';
const [root, outDir, browser] = process.argv.slice(1);
const noop = () => {};
const logger = { debug: noop, log: noop, info: noop, success: noop, warn: console.warn, error: console.error, fatal: console.error };
await build({ root, outDir, browser, logger });
`;

beforeAll(async () => {
	outDir = await mkdtemp(join(tmpdir(), 'component-highlighter-'));
	for (const browser of ['chrome', 'firefox'] as const) {
		await promisify(execFile)(
			process.execPath,
			['--input-type=module', '-e', BUILD, root, outDir, browser],
			{ cwd: root }
		);
		manifests[browser] = JSON.parse(
			await readFile(join(outDir, `${browser}-mv3`, 'manifest.json'), 'utf8')
		) as Manifest;
	}
}, 120_000);

afterAll(async () => {
	if (outDir) await rm(outDir, { recursive: true, force: true });
});

describe.each(['chrome', 'firefox'] as const)('the %s manifest', (browser) => {
	it('is Manifest V3 with a name, icons, a popup and the options page in a tab', () => {
		const m = manifests[browser];
		expect(m.manifest_version).toBe(3);
		expect(m.name).toBe('Component Highlighter');
		expect(m.version).toBe('2.0.0');
		expect(m.icons).toMatchObject({ 16: 'icon/16.png', 128: 'icon/128.png' });
		expect(m.action).toMatchObject({ default_popup: 'popup.html' });
		expect(m.options_ui).toMatchObject({ page: 'options.html', open_in_tab: true });
	});

	it('asks for storage and scripting, and for every http and https page only later', () => {
		const m = manifests[browser];
		expect(m.permissions).toEqual(['storage', 'scripting']);
		expect(m).not.toHaveProperty('host_permissions');
		expect(m.optional_host_permissions?.sort()).toEqual(['http://*/*', 'https://*/*']);
	});

	it('has a shortcut for the popup and one that turns highlighting on and off', () => {
		expect(manifests[browser].commands).toEqual({
			_execute_action: { suggested_key: { default: 'Alt+Shift+C' } },
			'toggle-highlighting': {
				suggested_key: { default: 'Alt+Shift+K' },
				description: 'Turn highlighting on or off'
			}
		});
	});

	it('leaves the content script out, but builds the files the background registers', async () => {
		// In content_scripts its matches would count as host permissions at install (SI-614).
		expect(manifests[browser]).not.toHaveProperty('content_scripts');
		expect(manifests[browser]).not.toHaveProperty('web_accessible_resources');
		for (const file of ['content-scripts/content.js', 'content-scripts/content.css']) {
			await expect(access(join(outDir, `${browser}-mv3`, file))).resolves.toBeUndefined();
		}
	});
});

it('gives Chrome a service worker and Firefox a background script', () => {
	expect(manifests.chrome.background).toEqual({ service_worker: 'background.js' });
	expect(manifests.firefox.background).toEqual({ scripts: ['background.js'] });
});

it('gives Firefox its add-on ID and declares that no data is collected', () => {
	expect(manifests.firefox.browser_specific_settings).toEqual({
		gecko: {
			id: 'component-highlighter@kogakure',
			strict_min_version: '140.0',
			data_collection_permissions: { required: ['none'] }
		}
	});
	expect(manifests.chrome).not.toHaveProperty('browser_specific_settings');
});
