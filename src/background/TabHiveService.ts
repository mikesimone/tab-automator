import type { ClosedTabGroup, Settings } from '../common/types';
import { _getStorageAsync, _isUrlSkippedBySettings } from '../common/storage';
import { _loadClosedTabs, _removeClosedTab, _updateClosedTabs } from '../common/tabHive';
import type { TabGroupsService } from './TabGroupsService';

// The name dates from before the rename; keeping it means existing alarms carry on.
export const AUTO_CLOSE_ALARM = 'tabee-auto-close-checker';
const CHECK_INTERVAL_MINUTES = 1;

/**
 * When each open tab was last used, one entry per tab. This is in session storage because Chrome
 * shuts the background worker down after about 30 seconds without events: anything kept in a
 * variable is lost, and the idle time would start over. Session storage lasts until the browser
 * closes, which is also how long tab ids stay valid.
 */
const LAST_USED_PREFIX = 'tab_hive_last_used_';

// The list shares Chrome's 10 MB of local storage with the rules, and has no length limit. Icons
// embedded in their own address can be many times bigger than the rest of an entry, so leave those out.
const MAX_ICON_URL_LENGTH = 2_000;

const lastUsedKey = (tabId: number) => `${LAST_USED_PREFIX}${tabId}`;

/** Only these can be opened again later. Browser pages and other extensions' pages can't. */
const isRestorable = (url: string | undefined): url is string =>
	!!url && /^(https?|file):/i.test(url);

/**
 * Service responsible for Tab Hive (auto-close inactive tabs)
 * Single Responsibility: Manage tab hive operations
 */
export class TabHiveService {
	private checking = false;

	constructor(private readonly tabGroups: TabGroupsService) {}

	/**
	 * Brings the auto-close checker in line with the settings. Safe to call at any time: it runs on
	 * every worker start and every settings change, and never resets a running countdown.
	 */
	async initialize(): Promise<void> {
		try {
			const settings = (await _getStorageAsync())?.settings;
			const alarm = await chrome.alarms.get(AUTO_CLOSE_ALARM);

			if (!settings?.auto_close_enabled) {
				if (alarm) await this.stopAutoCloseChecker();
				return;
			}

			// No alarm means auto-close was just switched on, so every countdown starts now.
			await this.trackOpenTabs({ restart: !alarm });

			// Creating the alarm again would push the next check back every time the worker starts.
			if (!alarm) {
				await chrome.alarms.create(AUTO_CLOSE_ALARM, { periodInMinutes: CHECK_INTERVAL_MINUTES });
			}
		} catch (error) {
			console.error('[Tab Automator] Error starting Tab Hive:', error);
		}
	}

	private async trackOpenTabs({ restart }: { restart: boolean }): Promise<void> {
		const tabs = await chrome.tabs.query({});
		const known = restart ? {} : await chrome.storage.session.get(null);
		const now = Date.now();
		const added: Record<string, number> = {};

		for (const tab of tabs) {
			if (tab.id && known[lastUsedKey(tab.id)] === undefined) added[lastUsedKey(tab.id)] = now;
		}

		await chrome.storage.session.set(added);
	}

	/**
	 * Update tab activity timestamp
	 */
	async updateTabActivity(tabId: number): Promise<void> {
		await chrome.storage.session.set({ [lastUsedKey(tabId)]: Date.now() });
	}

	/**
	 * Remove tab from tracking
	 */
	async removeTab(tabId: number): Promise<void> {
		await chrome.storage.session.remove(lastUsedKey(tabId));
	}

	/**
	 * Stop the auto-close checker
	 */
	async stopAutoCloseChecker(): Promise<void> {
		await chrome.alarms.clear(AUTO_CLOSE_ALARM);
	}

	/** False for tabs that are never closed automatically, however long they sit unused. */
	private canAutoClose(tab: chrome.tabs.Tab, settings: Settings): boolean {
		if (tab.pinned || !isRestorable(tab.url)) return false;
		if (this.isTabInRejectList(tab.url, settings.tab_hive_reject_list)) return false;

		return !(
			settings.lightweight_mode_apply_to_tab_hive !== false &&
			_isUrlSkippedBySettings(settings, tab.url)
		);
	}

	/**
	 * Check and close inactive tabs based on settings
	 * This method is called by the chrome.alarms listener
	 */
	async checkAndCloseInactiveTabs(): Promise<void> {
		if (this.checking) return;
		this.checking = true;

		try {
			const settings = (await _getStorageAsync())?.settings;
			if (!settings?.auto_close_enabled) {
				await this.stopAutoCloseChecker();
				return;
			}

			const timeoutMs = settings.auto_close_timeout * 60 * 1000;
			const tabs = await chrome.tabs.query({});
			const lastUsed = await chrome.storage.session.get(null);

			for (const tab of tabs) {
				if (!tab.id) continue;

				// A tab counts as used for as long as it's showing, not just when it was opened.
				const since = lastUsed[lastUsedKey(tab.id)];
				if (tab.active || since === undefined) {
					await this.updateTabActivity(tab.id);
					continue;
				}

				if (Date.now() - since < timeoutMs || !this.canAutoClose(tab, settings)) continue;

				// Closing the tabs before this one takes time; the person may have opened this one.
				const current = await chrome.tabs.get(tab.id).catch(() => undefined);
				if (!current || current.active) continue;

				await this.saveAndClose(current);
			}
		} catch (error) {
			console.error('[Tab Automator] ❌ Error in auto-close checker:', error);
		} finally {
			this.checking = false;
		}
	}

	/** The tab is only closed once it's safely in the list. */
	private async saveAndClose(tab: chrome.tabs.Tab): Promise<void> {
		if (!tab.id || !(await this.saveClosedTab(tab))) return;

		try {
			await chrome.tabs.remove(tab.id);
		} catch (error) {
			console.error(`[Tab Automator] ❌ Error closing tab ${tab.id}:`, error);
		}
	}

	/**
	 * Generate a SHA-256 hash for a URL
	 */
	private async hashUrl(url: string): Promise<string> {
		const encoder = new TextEncoder();
		const data = encoder.encode(url);
		const hashBuffer = await crypto.subtle.digest('SHA-256', data);
		const hashArray = Array.from(new Uint8Array(hashBuffer));
		return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
	}

	private async groupOf(tab: chrome.tabs.Tab): Promise<ClosedTabGroup | undefined> {
		if (tab.groupId === undefined || tab.groupId === -1) return undefined;

		try {
			const group = await chrome.tabGroups.get(tab.groupId);
			return { title: group.title ?? '', color: group.color };
		} catch {
			return undefined; // The group just went away.
		}
	}

	/**
	 * Save a tab to the hive. Returns false, leaving the list as it was, if it can't be saved.
	 */
	async saveClosedTab(tab: chrome.tabs.Tab): Promise<boolean> {
		if (!tab.id || !isRestorable(tab.url)) return false;

		const { url } = tab;

		try {
			const urlHash = await this.hashUrl(url);
			const group = await this.groupOf(tab);
			const icon =
				tab.favIconUrl && tab.favIconUrl.length <= MAX_ICON_URL_LENGTH ? tab.favIconUrl : undefined;

			await _updateClosedTabs((tabs) => {
				// A page that's already in the hive moves to the top instead of being listed twice.
				const existing = tabs.find((t) => t.urlHash === urlHash);

				return [
					{
						id: existing?.id ?? crypto.randomUUID(),
						title: tab.title || existing?.title || 'Untitled',
						url,
						urlHash,
						favIconUrl: icon ?? existing?.favIconUrl,
						closedAt: Date.now(),
						group,
					},
					...tabs.filter((t) => t !== existing),
				];
			});
		} catch (error) {
			console.error('[Tab Automator] Error saving closed tab:', error);
			return false;
		}

		return true;
	}

	/**
	 * Manually send a tab to the hive
	 */
	async sendTabToHive(tab: chrome.tabs.Tab): Promise<void> {
		await this.saveAndClose(tab);
	}

	/**
	 * Restore a closed tab, back into the group it was in
	 */
	async restoreClosedTab(closedTabId: string): Promise<void> {
		try {
			const closedTab = (await _loadClosedTabs()).find((t) => t.id === closedTabId);
			if (!closedTab) {
				console.error('[Tab Automator] Closed tab not found:', closedTabId);
				return;
			}

			const tab = await chrome.tabs.create({ url: closedTab.url, active: true });
			await _removeClosedTab(closedTabId);

			if (closedTab.group && tab.id) {
				const config = await _getStorageAsync();
				await this.tabGroups.returnTabToGroup(tab.id, closedTab.group, config?.groups ?? []);
			}
		} catch (error) {
			console.error('[Tab Automator] Error restoring tab:', error);
		}
	}

	/**
	 * Check if a tab URL is in the reject list
	 * The reject list can contain:
	 * - Full URLs (e.g., "https://example.com/page")
	 * - Domains (e.g., "example.com")
	 */
	private isTabInRejectList(tabUrl: string, rejectList: string[]): boolean {
		if (!rejectList || rejectList.length === 0) {
			return false;
		}

		try {
			const url = new URL(tabUrl);
			const domain = url.hostname;

			for (const pattern of rejectList) {
				// Check for exact URL match
				if (pattern === tabUrl) {
					return true;
				}

				// Check for domain match
				// pattern could be "example.com" or "*.example.com"
				if (pattern === domain) {
					return true;
				}

				// Check if pattern matches domain or any subdomain
				if (domain.endsWith('.' + pattern) || domain === pattern) {
					return true;
				}
			}

			return false;
		} catch (error) {
			console.error('[Tab Automator] Error checking reject list:', error);
			return false;
		}
	}
}
