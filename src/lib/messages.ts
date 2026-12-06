import type { TabStats } from './settings';

/** Content script → background: match counts for the sender's frame. */
export interface StatsMessage {
	type: 'CH_STATS';
	stats: TabStats;
	/** The frame's first report since its script started: in the top frame, a new page. */
	fresh?: boolean;
}

/** Popup → content script: count and highlight again. */
export interface RefreshMessage {
	type: 'CH_REFRESH';
}

export type Message = StatsMessage | RefreshMessage;
