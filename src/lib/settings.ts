// Storage keys and shapes match 1.2.0, so settings and export files from it keep working.

export type Mode = 'all' | 'selected' | 'custom';
export type OutlineStyle = 'solid' | 'dashed' | 'dotted';

/** One configuration set, as stored in `sets`. */
export interface Set {
	id: string;
	name: string;
	enabled: boolean;
	dataAttribute: string;
	highlightColor: string;
	outlineStyle: OutlineStyle;
	outlineWidth: number;
	mode: Mode;
	selectedComponent: string;
	customComponentSearch: string;
}

/** Match counts of one tab: `{ [setId]: { count, list } }`. */
export type TabStats = Record<string, { count: number; list: string[] }>;

/** The settings: `sets` and `customCSS` in `storage.sync` (see `storage.ts`), the rest in `storage.local`. */
export interface Settings {
	activated: boolean;
	showInfo: boolean;
	customCSS: string;
	sets: Set[];
	lastActiveSetId?: string;
}

/**
 * Everything in `storage.session`: each tab's counts, `{ [tabId]: TabStats }`, the sum of its
 * frames' counts, `{ [tabId]: { [frameId]: TabStats } }`.
 */
export interface Session {
	setStats: Record<number, TabStats>;
	frameStats: Record<number, Record<number, TabStats>>;
}

export const SET_DEFAULTS: Omit<Set, 'id'> = {
	name: 'Default',
	enabled: true,
	dataAttribute: 'data-component',
	highlightColor: '#3b82f6',
	outlineStyle: 'solid',
	outlineWidth: 2,
	mode: 'all',
	selectedComponent: '',
	customComponentSearch: ''
};

/** Flat keys from before configuration sets existed. */
export const OLD_KEYS = [
	'componentCount',
	'componentList',
	'customComponentSearch',
	'dataAttribute',
	'highlightColor',
	'mode',
	'outlineStyle',
	'outlineWidth',
	'selectedComponent'
];

const OUTLINE_STYLES: readonly string[] = ['solid', 'dashed', 'dotted'];

export function makeSet(overrides: Partial<Set> = {}): Set {
	return { ...SET_DEFAULTS, ...overrides, id: crypto.randomUUID() };
}

/** Converts a flat-key storage snapshot to the sets schema; the caller removes `keysToRemove`. */
export function migrateLegacy(
	data: Partial<Omit<Set, 'id' | 'name' | 'enabled'> & Settings>
): Omit<Settings, 'lastActiveSetId'> & { keysToRemove: string[] } {
	const set = makeSet({
		dataAttribute: data.dataAttribute ?? SET_DEFAULTS.dataAttribute,
		highlightColor: data.highlightColor ?? SET_DEFAULTS.highlightColor,
		outlineStyle: data.outlineStyle ?? SET_DEFAULTS.outlineStyle,
		outlineWidth: data.outlineWidth ?? SET_DEFAULTS.outlineWidth,
		mode: data.mode ?? SET_DEFAULTS.mode,
		selectedComponent: data.selectedComponent ?? SET_DEFAULTS.selectedComponent,
		customComponentSearch: data.customComponentSearch ?? SET_DEFAULTS.customComponentSearch
	});
	return {
		keysToRemove: OLD_KEYS,
		activated: data.activated ?? false,
		showInfo: data.showInfo ?? false,
		customCSS: data.customCSS ?? '',
		sets: [set]
	};
}

/**
 * Parses an already-parsed JSON import, in the current sets format or the legacy flat format.
 * Returns null for invalid payloads.
 */
export function parseImport(parsed: unknown): { sets: Set[]; customCSS: string } | null {
	if (!parsed || typeof parsed !== 'object') return null;
	const p = parsed as Record<string, unknown>;
	const customCSS = typeof p.customCSS === 'string' ? p.customCSS : '';
	let sets: Set[];

	if (Array.isArray(p.sets)) {
		sets = p.sets
			.filter((s): s is Set => !!s && typeof s.id === 'string')
			.map((s) => ({ ...SET_DEFAULTS, ...s, id: s.id }));
	} else {
		sets = [
			makeSet({
				...(typeof p.highlightColor === 'string' && { highlightColor: p.highlightColor }),
				...(OUTLINE_STYLES.includes(p.outlineStyle as string) && {
					outlineStyle: p.outlineStyle as OutlineStyle
				}),
				...(typeof p.outlineWidth === 'number' && { outlineWidth: p.outlineWidth }),
				...(typeof p.dataAttribute === 'string' && { dataAttribute: p.dataAttribute })
			})
		];
	}

	if (!sets.length) return null;
	return { sets, customCSS };
}

export function isValidHex(hex: string): boolean {
	return /^#[0-9a-f]{6}$/i.test(hex);
}
