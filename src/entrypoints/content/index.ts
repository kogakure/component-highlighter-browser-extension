/**
 * Highlights matching elements on every page and frame, and tells the background the counts.
 * Not in the manifest: the background registers it on the sites the user allowed (SI-614).
 */
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import '../../assets/highlight.css';
import { render, RENDER_KEYS, repositionLabels, type RenderData } from '../../lib/highlight.ts';
import type { Message, StatsMessage } from '../../lib/messages.ts';

export default defineContentScript({
	registration: 'runtime',
	main() {
		// Live updates (SI-609): while highlighting is on, page changes trigger a debounced refresh.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const observer = new MutationObserver(() => {
			clearTimeout(timer);
			timer = setTimeout(() => void refresh(), 250);
		});

		async function refresh() {
			const data = (await browser.storage.local.get([...RENDER_KEYS])) as RenderData;
			// Not observing while rendering, so the overlay, labels and classes render adds don't loop.
			observer.disconnect();
			const stats = render(data);
			const attrs = (data.sets ?? [])
				.filter((set) => set.enabled)
				.map((set) => set.dataAttribute || 'data-component');
			if (data.activated && attrs.length) {
				observer.observe(document.body, {
					childList: true,
					subtree: true,
					attributeFilter: attrs
				});
			}
			const message: StatsMessage = { type: 'CH_STATS', stats };
			browser.runtime.sendMessage(message).catch(() => {
				// The extension was reloaded under the page, or the background isn't listening yet.
			});
		}

		void refresh();
		browser.storage.local.onChanged.addListener((changes) => {
			if (RENDER_KEYS.some((key) => key in changes)) void refresh();
		});
		// The popup asks on open, so elements added since the page loaded are counted.
		browser.runtime.onMessage.addListener((message: Message) => {
			if (message?.type === 'CH_REFRESH') void refresh();
		});

		let frame = 0;
		const schedule = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(repositionLabels);
		};
		addEventListener('scroll', schedule, { passive: true, capture: true });
		addEventListener('resize', schedule, { passive: true });
	}
});
