import { browser } from 'wxt/browser';

/** Why the content script didn't answer on a tab. */
export type Unreachable = 'restricted' | 'no-access' | 'reload';

/** The pages the content script runs on, as in the manifest. */
const HOSTS = ['http://*/*', 'https://*/*'];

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
