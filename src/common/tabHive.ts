import type { ClosedTab, ClosedTabGroup } from './types.ts';
import { _clearThumbs, _deleteThumbs, _hiveThumbKey } from './thumbStore.ts';

/**
 * The list of tabs in Tab Hive. It lives in this device's local storage only, apart from the rules
 * config, so it is never synced or included in backups. There is no limit on its length.
 *
 * The background worker adds to the list while the side panel and settings page remove from it, so
 * every change goes through _updateClosedTabs, which lets one read-change-write finish before the
 * next one starts.
 */
export const CLOSED_TABS_KEY = 'closed_tabs';

export async function _loadClosedTabs(): Promise<ClosedTab[]> {
	const result = await chrome.storage.local.get(CLOSED_TABS_KEY);
	const tabs = result?.[CLOSED_TABS_KEY];

	return Array.isArray(tabs) ? tabs : [];
}

/** Applies one change to the list. Web Locks are shared by the worker and all extension pages. */
export async function _updateClosedTabs(change: (tabs: ClosedTab[]) => ClosedTab[]): Promise<void> {
	await navigator.locks.request('tab-hive-list', async () => {
		await chrome.storage.local.set({ [CLOSED_TABS_KEY]: change(await _loadClosedTabs()) });
	});
}

export async function _removeClosedTab(id: string): Promise<void> {
	await _updateClosedTabs((tabs) => tabs.filter((tab) => tab.id !== id));
	await _deleteThumbs([_hiveThumbKey(id)]).catch(() => {});
}

export async function _clearClosedTabs(): Promise<void> {
	await _updateClosedTabs(() => []);
	await _clearThumbs('hive').catch(() => {});
}

export type HiveSection = {
	key: string;
	title: string;
	/** The tab group's color; undefined for websites and for tabs that weren't in a group. */
	color?: string;
	tabs: ClosedTab[];
};

export type HiveSort = 'group' | 'website';

const _groupKey = (group: ClosedTabGroup) => `${group.title}\u0000${group.color}`;

/** One section per tab group, A to Z, then everything that wasn't in a group. */
export function _sectionsByGroup(tabs: ClosedTab[]): HiveSection[] {
	const sections = new Map<string, HiveSection>();
	const ungrouped: ClosedTab[] = [];

	for (const tab of tabs) {
		if (!tab.group) {
			ungrouped.push(tab);
			continue;
		}

		const key = _groupKey(tab.group);
		const section = sections.get(key);
		if (section) {
			section.tabs.push(tab);
		} else {
			sections.set(key, {
				key,
				title: tab.group.title || 'Unnamed group',
				color: tab.group.color,
				tabs: [tab],
			});
		}
	}

	const sorted = [...sections.values()].sort((a, b) => a.title.localeCompare(b.title));
	if (ungrouped.length > 0) {
		sorted.push({ key: 'ungrouped', title: 'Not in a group', tabs: ungrouped });
	}

	return sorted;
}

/** One section per website, A to Z. */
export function _sectionsByWebsite(tabs: ClosedTab[]): HiveSection[] {
	const sections = new Map<string, HiveSection>();

	for (const tab of tabs) {
		let host = 'Unknown';
		try {
			host = new URL(tab.url).hostname || host;
		} catch {
			// Not a valid address; keep it under Unknown.
		}

		const section = sections.get(host);
		if (section) {
			section.tabs.push(tab);
		} else {
			sections.set(host, { key: host, title: host, tabs: [tab] });
		}
	}

	return [...sections.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function _searchClosedTabs(tabs: ClosedTab[], search: string): ClosedTab[] {
	const query = search.trim().toLowerCase();
	if (!query) return tabs;

	return tabs.filter((tab) =>
		[tab.title, tab.url, tab.group?.title ?? ''].some((text) => text.toLowerCase().includes(query))
	);
}
