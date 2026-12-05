export function buildSelector(
	mode: string,
	attr: string,
	selected: string,
	custom: string
): string {
	const escapedAttr = CSS.escape(attr);
	const escapeValue = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
	if (mode === 'selected' && selected) return `[${escapedAttr}="${escapeValue(selected)}"]`;
	if (mode === 'custom' && custom) return `[${escapedAttr}*="${escapeValue(custom)}" i]`;
	return `[${escapedAttr}]`;
}

/** Sorted unique values of `attr` on the given elements. */
export function getUniqueComponents(elements: Iterable<Element>, attr: string): string[] {
	return [...new Set(Array.from(elements, (el) => el.getAttribute(attr) ?? ''))].sort();
}
