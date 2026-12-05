// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { positionBadge, render, repositionLabels } from './highlight';
import { makeSet } from './settings';

function rect(el: Element, top: number, left = 0, width = 100, height = 40) {
	el.getBoundingClientRect = () =>
		({ top, left, width, height, bottom: top + height, right: left + width }) as DOMRect;
}

const labels = () => [...document.querySelectorAll<HTMLElement>('[data-ch-overlay] .info-layer')];
const highlighted = () => [...document.querySelectorAll('.highlighted-component')];

beforeEach(() => {
	document.head.innerHTML = '';
	document.body.innerHTML = `
		<div id="a" data-component="Card" data-x="A"></div>
		<div id="b" data-component="Button"></div>
		<svg data-component="Icon"></svg>`;
});

describe('positionBadge', () => {
	it('puts the label centered above the element', () => {
		const el = document.createElement('div');
		const badge = document.createElement('div');
		rect(el, 100, 50, 200);
		positionBadge(badge, el);
		expect(badge.style.top).toBe('74px');
		expect(badge.style.left).toBe('150px');
		expect(badge.classList.contains('flipped')).toBe(false);
	});

	it('flips the label below the element near the top edge', () => {
		const el = document.createElement('div');
		const badge = document.createElement('div');
		rect(el, 10, 0, 100, 40);
		positionBadge(badge, el);
		expect(badge.style.top).toBe('56px');
		expect(badge.classList.contains('flipped')).toBe(true);
		rect(el, 100);
		positionBadge(badge, el);
		expect(badge.classList.contains('flipped')).toBe(false);
	});
});

describe('render', () => {
	it('counts every set but highlights nothing while deactivated', () => {
		const set = makeSet();
		const stats = render({ activated: false, sets: [set], customCSS: 'p{}', showInfo: true });
		expect(stats).toEqual({ [set.id]: { count: 3, list: ['Button', 'Card', 'Icon'] } });
		expect(highlighted()).toEqual([]);
		expect(labels()).toEqual([]);
		expect(document.querySelector('style[data-custom-css]')).toBeNull();
	});

	it('counts what a search highlights, in any case, and lists every value', () => {
		document.body.innerHTML = `
			<div data-component="ProductCard"></div>
			<div data-component="CardHeader"></div>
			<div data-component="Button"></div>`;
		const set = makeSet({ mode: 'custom', customComponentSearch: 'card' });
		const stats = render({ activated: true, sets: [set] });
		expect(highlighted().map((el) => el.getAttribute('data-component'))).toEqual([
			'ProductCard',
			'CardHeader'
		]);
		expect(stats).toEqual({
			[set.id]: { count: 2, list: ['Button', 'CardHeader', 'ProductCard'] }
		});
	});

	it('outlines matches in the set style, applies custom CSS, and labels all but SVG', () => {
		const set = makeSet({ highlightColor: '#ff0000', outlineStyle: 'dashed', outlineWidth: 3 });
		render({ activated: true, sets: [set], customCSS: 'p{}', showInfo: true });
		expect(highlighted()).toHaveLength(3);
		const a = document.getElementById('a')!;
		expect(a.style.getPropertyValue('--highlight-color')).toBe('#ff0000');
		expect(a.style.getPropertyValue('--ch-outline-style')).toBe('dashed');
		expect(a.style.getPropertyValue('--ch-outline-width')).toBe('3px');
		expect(labels().map((l) => l.textContent)).toEqual(['Card', 'Button']);
		expect(document.querySelector('style[data-custom-css]')?.textContent).toBe('p{}');
	});

	it('skips disabled sets and honours the selected mode', () => {
		const sets = [
			makeSet({ mode: 'selected', selectedComponent: 'Button' }),
			makeSet({ enabled: false, dataAttribute: 'data-x' })
		];
		render({ activated: true, sets, showInfo: true });
		expect(highlighted().map((el) => el.id)).toEqual(['b']);
	});

	it('removes highlights, labels and custom CSS on deactivate', () => {
		const sets = [makeSet()];
		render({ activated: true, sets, customCSS: 'p{}', showInfo: true });
		render({ activated: false, sets, customCSS: 'p{}', showInfo: true });
		expect(highlighted()).toEqual([]);
		expect(labels()).toEqual([]);
		expect(document.querySelector('style[data-custom-css]')).toBeNull();
		for (const el of document.querySelectorAll<HTMLElement>('[data-component]')) {
			expect(el.getAttribute('style') ?? '').not.toContain('--highlight-color');
		}
	});

	it('keeps labels on their own element after scrolling with two sets', () => {
		const a = document.getElementById('a')!;
		const b = document.getElementById('b')!;
		rect(a, 100, 0);
		rect(b, 300, 200);
		// Set 2 matches only #a, so it gets a second label that 1.2.0 paired with #b.
		render({
			activated: true,
			sets: [makeSet(), makeSet({ dataAttribute: 'data-x' })],
			showInfo: true
		});
		rect(a, 500, 0);
		rect(b, 700, 200);
		repositionLabels();
		expect(labels().map((l) => [l.textContent, l.style.left, l.style.top])).toEqual([
			['Card', '50px', '474px'],
			['Button', '250px', '674px'],
			['A', '50px', '474px']
		]);
	});
});

describe('label click', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		Reflect.deleteProperty(document, 'execCommand');
	});

	it('copies the value, shows "Copied", then the value again', async () => {
		vi.useFakeTimers();
		const writeText = vi.fn().mockResolvedValue(undefined);
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		const pageClick = vi.fn();
		document.body.addEventListener('click', pageClick);
		render({ activated: true, sets: [makeSet()], showInfo: true });
		const card = labels()[0]!;
		card.click();
		expect(pageClick).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(card.textContent).toBe('Copied'));
		expect(writeText).toHaveBeenCalledWith('Card');
		vi.advanceTimersByTime(1000);
		expect(card.textContent).toBe('Card');
	});

	it('falls back to execCommand when the Clipboard API is missing', async () => {
		vi.stubGlobal('navigator', {});
		const execCommand = vi.fn(() => {
			const event = new Event('copy') as ClipboardEvent;
			const setData = vi.fn();
			Object.defineProperty(event, 'clipboardData', { value: { setData } });
			document.dispatchEvent(event);
			expect(setData).toHaveBeenCalledWith('text/plain', 'Button');
			return true;
		});
		// happy-dom has no execCommand.
		document.execCommand = execCommand;
		render({ activated: true, sets: [makeSet()], showInfo: true });
		const button = labels()[1]!;
		button.click();
		await vi.waitFor(() => expect(button.textContent).toBe('Copied'));
		expect(execCommand).toHaveBeenCalledWith('copy');
	});
});
