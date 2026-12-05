import type { TabStats } from './settings';

/** Content script → background: match counts for the sender's tab. */
export interface StatsMessage {
	type: 'CH_STATS';
	stats: TabStats;
}

/** Popup → content script: count and highlight again. */
export interface RefreshMessage {
	type: 'CH_REFRESH';
}

export type Message = StatsMessage | RefreshMessage;
