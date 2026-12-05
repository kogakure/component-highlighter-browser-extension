// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { buildSelector, getUniqueComponents } from './selector';

describe('buildSelector', () => {
	describe('mode "all"', () => {
		it('returns bare attribute selector', () => {
			expect(buildSelector('all', 'data-component', '', '')).toBe('[data-component]');
		});

		it('CSS-escapes attribute name with special chars', () => {
			expect(buildSelector('all', 'data-x:y', '', '')).toBe('[data-x\\:y]');
		});
	});

	describe('mode "selected"', () => {
		it('returns exact-match selector when selected value is provided', () => {
			expect(buildSelector('selected', 'data-component', 'Button', '')).toBe(
				'[data-component="Button"]'
			);
		});

		it('stays exact and case-sensitive', () => {
			document.body.innerHTML = `
				<div data-component="Card"></div>
				<div data-component="ProductCard"></div>`;
			expect(
				document.querySelectorAll(buildSelector('selected', 'data-component', 'Card', ''))
			).toHaveLength(1);
			expect(
				document.querySelectorAll(buildSelector('selected', 'data-component', 'card', ''))
			).toHaveLength(0);
		});

		it('falls back to bare attribute selector when selected is empty', () => {
			expect(buildSelector('selected', 'data-component', '', '')).toBe('[data-component]');
		});

		it('escapes double-quotes in selected value', () => {
			expect(buildSelector('selected', 'data-component', 'Say "hi"', '')).toBe(
				'[data-component="Say \\"hi\\""]'
			);
		});

		it('escapes backslashes in selected value', () => {
			expect(buildSelector('selected', 'data-component', 'a\\b', '')).toBe(
				'[data-component="a\\\\b"]'
			);
		});
	});

	describe('mode "custom"', () => {
		it('returns a case-insensitive substring selector when custom value is provided', () => {
			expect(buildSelector('custom', 'data-component', '', 'Button')).toBe(
				'[data-component*="Button" i]'
			);
		});

		it('matches part of a name in any case', () => {
			document.body.innerHTML = `
				<div data-component="ProductCard"></div>
				<div data-component="CardHeader"></div>
				<div data-component="Button"></div>`;
			const names = (q: string) =>
				[...document.querySelectorAll(buildSelector('custom', 'data-component', '', q))].map((el) =>
					el.getAttribute('data-component')
				);
			for (const q of ['card', 'Card', 'CARD'])
				expect(names(q)).toEqual(['ProductCard', 'CardHeader']);
		});

		it('falls back to bare attribute selector when custom is empty', () => {
			expect(buildSelector('custom', 'data-component', '', '')).toBe('[data-component]');
		});

		it('escapes double-quotes in custom value', () => {
			expect(buildSelector('custom', 'data-component', '', '"foo"')).toBe(
				'[data-component*="\\"foo\\"" i]'
			);
		});
	});

	it('unknown mode falls back to bare attribute selector', () => {
		expect(buildSelector('unknown', 'data-component', 'x', 'y')).toBe('[data-component]');
	});
});

describe('getUniqueComponents', () => {
	it('returns sorted unique attribute values', () => {
		document.body.innerHTML = `
			<div data-component="Card"></div>
			<div data-component="Button"></div>
			<div data-component="Card"></div>
			<div data-component="Avatar"></div>
		`;
		const els = document.querySelectorAll('[data-component]');
		expect(getUniqueComponents(els, 'data-component')).toEqual(['Avatar', 'Button', 'Card']);
	});

	it('returns empty array for no elements', () => {
		expect(getUniqueComponents([], 'data-component')).toEqual([]);
	});

	it('handles elements with empty attribute value', () => {
		document.body.innerHTML = `<div data-component=""></div>`;
		const els = document.querySelectorAll('[data-component]');
		expect(getUniqueComponents(els, 'data-component')).toEqual(['']);
	});
});
