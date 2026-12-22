import { DefineComponent } from 'vue';

export type MenuItem = {
	title: string;
	emoji: string;
	description?: string;
	component?: string;
	link?: string;
	isNew?: boolean;
};

export type AutoRefresh = {
	enabled: boolean;
	interval_seconds: number;
	only_when_tab_inactive: boolean;
	only_when_window_unfocused: boolean;
	skip_if_playing_audio: boolean;
	skip_if_editing: boolean;
	bypass_cache: boolean;
};

export type Tab = {
	title: string;
	icon: string | null;
	muted: boolean;
	pinned: boolean;
	protected: boolean;
	unique: boolean;
	group_id?: string | null;
	title_matcher: string | null;
	url_matcher: string | null;
	// Optional so rules exported before auto-refresh existed still import; missing means off.
	auto_refresh?: AutoRefresh | null;
	// Optional so older rules still import; missing means off. Matching tabs gather in one window.
	dedicated_window?: boolean;
};

export type Rule = {
	id: string;
	name: string;
	detection: string;
	url_fragment: string;
	tab: Tab;
	is_enabled: boolean;
};

export type Group = {
	id: string;
	title: string;
	color: string;
	collapsed: boolean;
};

export type LightweightModePattern = {
	id: string;
	pattern: string;
	type: 'domain' | 'regex';
	enabled: boolean;
};

export type ClosedTabGroup = {
	title: string; // Empty for a group the person never named
	color: string;
};

export type ClosedTab = {
	id: string;
	title: string;
	url: string;
	urlHash: string; // SHA-256 hash of URL for duplicate detection
	favIconUrl?: string;
	closedAt: number; // timestamp
	group?: ClosedTabGroup; // The tab group it was in; missing if none, or if saved before 1.10.0
};

export type Settings = {
	enable_new_version_notification: boolean;
	theme: string;
	lightweight_mode_enabled: boolean;
	lightweight_mode_patterns: LightweightModePattern[];
	lightweight_mode_apply_to_rules: boolean;
	lightweight_mode_apply_to_tab_hive: boolean;
	auto_close_enabled: boolean;
	auto_close_timeout: number; // en minutes
	tab_hive_reject_list: string[]; // List of domains to exclude from auto-close
	tab_hive_thumbnails?: boolean; // Save a small picture of each page; missing = on
	debug_mode: boolean; // Enable/disable console logs in content script
	auto_backup_enabled: boolean; // Auto-export a config copy to Downloads on every change
	sync_enabled: boolean; // Mirror config through chrome.storage.sync for cross-device sync
	last_synced_at?: number; // Timestamp (ms) of the last successful sync push/pull
};

export type TabModifierSettings = {
	rules: Rule[];
	groups: Group[];
	settings: Settings;
};

export const GLOBAL_EVENTS = {
	OPEN_ADD_RULE_MODAL: 'OPEN_ADD_RULE_MODAL',
	OPEN_ADD_GROUP_MODAL: 'OPEN_ADD_GROUP_MODAL',
	CLOSE_ADD_RULE_MODAL: 'CLOSE_ADD_RULE_MODAL',
	CLOSE_ADD_GROUP_MODAL: 'CLOSE_ADD_GROUP_MODAL',
	GLOBAL_KEY_SAVE: 'GLOBAL_KEY_SAVE',
	SHOW_TOAST: 'SHOW_TOAST',
	NAVIGATE_TO_SETTINGS: 'NAVIGATE_TO_SETTINGS',
};

export type RuleModalParams = {
	rule?: Rule;
};

export type GroupModalParams = {
	group?: Group;
};

export type ToastType = 'success' | 'error' | 'info' | 'warning' | 'none';

export type ToastParams = {
	type: ToastType;
	message: string;
	timeout?: number;
};

export type Components = Record<
	string,
	DefineComponent<NonNullable<unknown>, NonNullable<unknown>, any>
>;
