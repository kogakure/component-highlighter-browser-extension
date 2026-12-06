import { browser } from 'wxt/browser';
import type { RefreshMessage } from './messages';

/** Why the content script didn't answer on a tab. */
export type Unreachable = 'restricted' | 'no-access' | 'reload';

/** The pages the content script may run on: the manifest's optional host permissions. */
export const HOSTS = ['http://*/*', 'https://*/*'];

const SCRIPT = {
	id: 'content',
	js: ['/content-scripts/content.js' as const],
	css: ['/content-scripts/content.css']
};

/**
 * The host permission the content script needs on a tab: that site's, or every page when the
 * browser hides the URL (it does without access). None where content scripts never run.
 */
export function originsFor(url?: string): string[] {
	if (!url) return HOSTS;
	const { protocol, hostname } = new URL(url);
	return protocol === 'http:' || protocol === 'https:' ? [`${protocol}//${hostname}/*`] : [];
}

/**
 * Why the content script didn't answer on a tab, or nothing when it may still: it runs once the
 * page has loaded.
 */
export async function unreachable(tab: {
	url?: string;
	status?: string;
}): Promise<Unreachable | undefined> {
	const origins = originsFor(tab.url);
	if (!origins.length) return 'restricted';
	// shortcut: with access off, Firefox hides every URL, so about:addons also offers the access
	// button; adding `activeTab` would show it, if that ever matters.
	if (!(await browser.permissions.contains({ origins }))) return 'no-access';
	// With access the URL is visible, so a hidden one is a browser page.
	if (!tab.url) return 'restricted';
	// Loaded before the extension was installed or allowed, or a store page that never allows it.
	return tab.status === 'complete' ? 'reload' : undefined;
}

/** The http and https sites among `origins`. */
const sites = (origins: string[] = []) => origins.filter((o) => /^(https?|\*):\/\//.test(o));

/**
 * Registers the content script on the sites the user allowed (every site after Activate, or the
 * ones allowed one by one), or removes it when none are left. Returns the sites. Run at install,
 * at startup and whenever access changes; the caller runs it one at a time (duplicate IDs throw).
 */
export async function syncContentScript(): Promise<string[]> {
	const matches = sites((await browser.permissions.getAll()).origins);
	const existing = await browser.scripting.getRegisteredContentScripts({ ids: [SCRIPT.id] });
	if (existing.length) await browser.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
	if (matches.length) {
		await browser.scripting.registerContentScripts([
			{ ...SCRIPT, matches, allFrames: true, runAt: 'document_idle', persistAcrossSessions: true }
		]);
	}
	return matches;
}

/**
 * Starts the content script in the open tabs of newly allowed sites; registered scripts only run
 * on pages loaded afterwards. Tabs where it already answers are left alone, and so are tabs still
 * loading: the registered script runs there, and injecting would wait until they finish.
 */
export async function injectIntoOpenTabs(origins?: string[]): Promise<void> {
	const url = sites(origins);
	if (!url.length) return;
	const tabs = await browser.tabs.query({ url, status: 'complete' });
	await Promise.all(
		tabs.map(({ id }) => {
			if (id == null) return;
			const target = { tabId: id, allFrames: true };
			return browser.tabs
				.sendMessage(id, { type: 'CH_REFRESH' } satisfies RefreshMessage)
				.catch(() =>
					Promise.all([
						browser.scripting.insertCSS({ target, files: SCRIPT.css }),
						browser.scripting.executeScript({ target, files: SCRIPT.js })
					]).catch(() => {
						// Pages that never allow extensions, like the stores.
					})
				);
		})
	);
}
