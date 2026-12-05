/**
 * Highlights and labels the elements that match the enabled sets (content script, SI-599).
 * Class names, custom properties and `[data-ch-overlay]` / `[data-custom-css]` match 1.2.0:
 * users' custom CSS targets them.
 */
import { buildSelector, getUniqueComponents } from './selector.ts';
import type { Set as HighlightSet, Settings, TabStats } from './settings.ts';

/** The settings that change what the page shows (`storage.local`, sets and custom CSS in `storage.sync`). */
export const RENDER_KEYS = ['activated', 'customCSS', 'sets', 'showInfo'] as const;
export type RenderData = Partial<Pick<Settings, (typeof RENDER_KEYS)[number]>>;

const BADGE_H = 20;
const ARROW_H = 6;

let overlay: HTMLElement | null = null;
// Each label with its element, so labels follow the right element with several sets (1.2.0 paired them by index).
let labels: [Element, HTMLElement][] = [];

function getOverlay(): HTMLElement {
	if (!overlay || !document.body.contains(overlay)) {
		overlay = document.createElement('div');
		overlay.setAttribute('data-ch-overlay', '');
		overlay.style.cssText =
			'all:initial;position:fixed;top:0;left:0;width:0;height:0;' +
			'pointer-events:none;z-index:2147483647;overflow:visible;';
		document.body.appendChild(overlay);
	}
	return overlay;
}

/** Puts the label above the element, or below it when there is no room at the top. */
export function positionBadge(badge: HTMLElement, el: Element): void {
	const r = el.getBoundingClientRect();
	let top = r.top - BADGE_H - ARROW_H;
	const flipped = top < 4;
	if (flipped) top = r.bottom + ARROW_H;
	badge.classList.toggle('flipped', flipped);
	// Single properties, so the label's inline --highlight-color stays.
	badge.style.position = 'fixed';
	badge.style.top = `${top}px`;
	badge.style.left = `${r.left + r.width / 2}px`;
	badge.style.transform = 'translateX(-50%)';
}

function clear(): void {
	document.querySelectorAll<HTMLElement>('.highlighted-component').forEach((el) => {
		el.classList.remove('highlighted-component');
		el.style.removeProperty('--highlight-color');
		el.style.removeProperty('--ch-outline-style');
		el.style.removeProperty('--ch-outline-width');
	});
	overlay?.replaceChildren();
	labels = [];
}

function highlight(
	set: HighlightSet,
	attr: string,
	showInfo: boolean,
	matches: NodeListOf<HTMLElement>
): void {
	matches.forEach((el) => {
		el.classList.add('highlighted-component');
		el.style.setProperty('--highlight-color', set.highlightColor);
		el.style.setProperty('--ch-outline-style', set.outlineStyle);
		el.style.setProperty('--ch-outline-width', `${set.outlineWidth}px`);
		if (!showInfo || el.tagName.toUpperCase() === 'SVG') return;
		const badge = document.createElement('div');
		badge.className = 'info-layer';
		const value = el.getAttribute(attr) ?? '';
		const text = badge.appendChild(document.createTextNode(value));
		badge.title = 'Click to copy';
		badge.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			void copyText(value).then((copied) => {
				if (!copied) return;
				// Changing the text node's data isn't a childList change, so live updates don't re-render.
				text.data = 'Copied';
				setTimeout(() => (text.data = value), 1000);
			});
		});
		badge.style.setProperty('--highlight-color', set.highlightColor);
		getOverlay().appendChild(badge);
		positionBadge(badge, el);
		labels.push([el, badge]);
	});
}

/** Copies with the Clipboard API, or with `execCommand` where it is missing (http pages) or denied. */
async function copyText(value: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(value);
		return true;
	} catch {
		// No helper element: adding one to the page would trigger a live update.
		const onCopy = (event: ClipboardEvent) => {
			event.clipboardData?.setData('text/plain', value);
			event.preventDefault();
		};
		document.addEventListener('copy', onCopy, { once: true });
		const copied = document.execCommand('copy');
		document.removeEventListener('copy', onCopy);
		return copied;
	}
}

function syncCustomCSS(css: string): void {
	let style = document.querySelector('style[data-custom-css]');
	if (!css) return style?.remove();
	if (!style) {
		style = document.createElement('style');
		style.setAttribute('data-custom-css', '');
		document.head.appendChild(style);
	}
	style.textContent = css;
}

/** Draws the page for these settings and returns the match counts of every set. */
export function render({
	activated = false,
	customCSS = '',
	sets = [],
	showInfo = false
}: RenderData): TabStats {
	clear();
	const stats: TabStats = {};
	for (const set of sets) {
		const attr = set.dataAttribute || 'data-component';
		const elements = document.querySelectorAll(`[${CSS.escape(attr)}]`);
		const selector = buildSelector(
			set.mode,
			attr,
			set.selectedComponent,
			set.customComponentSearch
		);
		const matches = document.querySelectorAll<HTMLElement>(selector);
		// The count is what the set highlights; the list keeps every value for the value list.
		stats[set.id] = { count: matches.length, list: getUniqueComponents(elements, attr) };
		if (activated && set.enabled) highlight(set, attr, showInfo, matches);
	}
	syncCustomCSS(activated ? customCSS : '');
	return stats;
}

/** Moves every label back onto its element, after a scroll or resize. */
export function repositionLabels(): void {
	for (const [el, badge] of labels) positionBadge(badge, el);
}
