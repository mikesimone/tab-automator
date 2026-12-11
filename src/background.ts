/**
 * Main background service worker
 * Orchestrates all services following Dependency Inversion Principle
 */
import {
	_getRuleFromUrl,
	_getStorageAsync,
	_setStorage,
	STORAGE_KEY_METADATA,
} from './common/storage';
import {
	_hasJoinedSync,
	_joinSync,
	_pullFromSyncIfNewer,
	LOCAL_SYNC_FIRST_SEEN_KEY,
	SYNC_JOIN_WAIT_MS,
} from './common/syncStorage';
import { _applyPausedBadge, _isPaused, _setPaused, PAUSE_STORAGE_KEY } from './common/pause';
import { TabRulesService } from './background/TabRulesService';
import { TabGroupsService } from './background/TabGroupsService';
import { TabHiveService } from './background/TabHiveService';
import { WindowService } from './background/WindowService';
import {
	AUTO_REFRESH_MENU_PAUSE,
	AUTO_REFRESH_MENU_PRESET_PREFIX,
	AUTO_REFRESH_MENU_RESUME,
	ContextMenuService,
	MOVE_TO_NEW_WINDOW_MENU,
} from './background/ContextMenuService';
import { WindowRoutingService } from './background/WindowRoutingService';
import { _moveTabOrWorkspaceToNewWindow } from './common/workspaces';
import { _openWhatsNewAfterUpdate } from './common/whatsNew';
import { SpotSearchService } from './background/SpotSearchService';
import { AutoRefreshService } from './background/AutoRefreshService';

// Initialize services (Dependency Injection)
const tabRulesService = new TabRulesService();
const tabGroupsService = new TabGroupsService();
const tabHiveService = new TabHiveService();
const windowService = new WindowService();
const contextMenuService = new ContextMenuService();
const spotSearchService = new SpotSearchService();
const autoRefreshService = new AutoRefreshService();
const windowRoutingService = new WindowRoutingService();

// =============================================================================
// TAB EVENT LISTENERS
// =============================================================================

/**
 * Handle tab updates - apply rules when URL changes
 */
chrome.tabs.onUpdated.addListener(
	async (tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
		// Track split view changes (Chrome 140+)
		// Manipulating tabs in split view can crash Chrome
		const changeInfoWithSplitView = changeInfo as chrome.tabs.TabChangeInfo & {
			splitViewId?: number;
		};

		// If splitViewId changed, update our tracking
		if (changeInfoWithSplitView.splitViewId !== undefined) {
			if (changeInfoWithSplitView.splitViewId === -1) {
				// Tab exited split view
				tabGroupsService.markTabNotInSplitView(tabId);
			} else {
				// Tab entered split view
				tabGroupsService.markTabInSplitView(tabId);
				console.log('[Tab Automator] Skipping tab update - split view change detected:', tabId);
				return;
			}
		}

		// Also check the tab object for split view status
		if (tabGroupsService.isTabInSplitView(tab)) {
			console.log('[Tab Automator] Skipping tab update - tab is in split view:', tabId);
			return;
		}

		// Process on URL change OR when tab completes loading
		const shouldProcess = changeInfo.url || (changeInfo.status === 'complete' && tab.url);

		if (!shouldProcess) {
			return;
		}

		const urlToProcess = changeInfo.url || tab.url;
		if (!urlToProcess) {
			return;
		}

		// Skip processing if lightweight mode excludes this URL
		if (!(await tabRulesService.shouldProcessUrl(urlToProcess))) {
			return;
		}

		const rule = await _getRuleFromUrl(urlToProcess);
		const tabModifier = await _getStorageAsync();

		// Move the tab into its rule's own window first, so grouping happens in the window it ends up in.
		tab = await windowRoutingService.routeTab(rule, tab);

		// Apply grouping logic FIRST to avoid race condition
		// where ungroupTab removes the tab from group before content script re-applies it
		try {
			if (rule && tabModifier) {
				await tabGroupsService.applyGroupRuleToTab(rule, tab, tabModifier);
			} else {
				await tabGroupsService.ungroupTab(rule, tab);
			}
		} catch (error) {
			console.log('[Tab Automator] Error applying group rule (tab may be in split view):', error);
		}

		// Handle unique tab logic in background for faster duplicate closing
		// This runs before content script is injected, closing duplicates during page load
		if (rule?.tab?.unique && tab.id) {
			await tabRulesService.handleSetUnique(
				{
					url_fragment: rule.url_fragment,
					rule: rule,
				},
				tab
			);
		}

		await tabRulesService.applyRuleToTab(tab);

		try {
			await autoRefreshService.onTabUpdated(tab, changeInfo);
		} catch (error) {
			console.log('[Tab Automator] Error scheduling auto-refresh:', error);
		}
	}
);

/**
 * Handle tab moves - reapply group rules
 */
chrome.tabs.onMoved.addListener(async (tabId) => {
	let tab: chrome.tabs.Tab;
	try {
		tab = await chrome.tabs.get(tabId);
	} catch {
		// Tab may have been closed or is in an invalid state
		return;
	}

	if (!tab?.url) return;

	// Our own tabs.group call moved this tab; regrouping it would loop.
	if (tabGroupsService.wasJustGrouped(tabId)) return;

	// Skip if tab is in split view (Chrome 140+)
	if (tabGroupsService.isTabInSplitView(tab)) {
		console.log('[Tab Automator] Skipping tab move - tab is in split view:', tabId);
		return;
	}

	// Skip processing if lightweight mode excludes this URL
	if (!(await tabRulesService.shouldProcessUrl(tab.url))) {
		return;
	}

	const tabModifier = await _getStorageAsync();
	if (!tabModifier) return;

	const rule = await _getRuleFromUrl(tab.url);
	if (!rule) return;

	try {
		await tabGroupsService.applyGroupRuleToTab(rule, tab, tabModifier);
	} catch (error) {
		console.log(
			'[Tab Automator] Error applying group rule on move (tab may be in split view):',
			error
		);
	}
});

/**
 * Track tab activation for Tab Hive
 */
chrome.tabs.onActivated.addListener((activeInfo) => {
	tabHiveService.updateTabActivity(activeInfo.tabId);
});

/**
 * Track tab updates for Tab Hive
 */
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
	if (changeInfo.status === 'loading' || changeInfo.url) {
		tabHiveService.updateTabActivity(tabId);
	}
});

/**
 * Track new tabs for Tab Hive
 */
chrome.tabs.onCreated.addListener((tab) => {
	if (tab.id) {
		tabHiveService.updateTabActivity(tab.id);
	}
});

/**
 * Clean up closed tabs from Tab Hive tracking
 */
chrome.tabs.onRemoved.addListener((tabId) => {
	tabHiveService.removeTab(tabId);
	void autoRefreshService.onTabRemoved(tabId);
});

// =============================================================================
// RUNTIME MESSAGE LISTENERS
// =============================================================================

chrome.runtime.onMessage.addListener(async (message, sender) => {
	// Handle messages from SidePanel (no sender.tab)
	if (message.action === 'restoreClosedTab') {
		await tabHiveService.restoreClosedTab(message.tabId);
		return;
	}

	// Handle spot search requests
	if (message.action === 'spotSearch') {
		const results = await spotSearchService.search(message.query);
		if (sender.tab?.id) {
			await chrome.tabs.sendMessage(sender.tab.id, {
				action: 'spotSearchResults',
				tabs: results.tabs,
				bookmarks: results.bookmarks,
			});
		}
		return;
	}

	// Handle spot search activate tab
	if (message.action === 'spotSearchActivateTab') {
		await spotSearchService.activateTab(message.tabId, message.windowId);
		return;
	}

	// Handle spot search open bookmark
	if (message.action === 'spotSearchOpenBookmark') {
		await spotSearchService.openBookmark(message.url);
		return;
	}

	if (!sender.tab) return;

	const tab = sender.tab as chrome.tabs.Tab;
	if (!tab.id) return;

	switch (message.action) {
		case 'setUnique':
			await tabRulesService.handleSetUnique(message, tab);
			break;
		case 'setPinned':
			await chrome.tabs.update(tab.id, { pinned: true });
			break;
		case 'setProtected':
			await handleSetProtected(tab.id);
			break;
		case 'setMuted':
			await chrome.tabs.update(tab.id, { muted: true });
			break;
		case 'renameTab':
			await tabRulesService.handleRenameTab(tab, message.title);
			break;
	}
});

/**
 * Handle tab protection - set beforeunload handler
 */
async function handleSetProtected(tabId: number): Promise<void> {
	/**
	 * https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event#usage_notes
	 * Require sticky activation for the dialog to be displayed.
	 */
	await chrome.scripting.executeScript({
		target: { tabId: tabId },
		func: () => {
			let removeListener = false;

			const bindBeforeUnload = () => {
				window.addEventListener('beforeunload', function (e) {
					e.preventDefault();
					e.returnValue = true;
					return 'Are you sure?';
				});

				if (removeListener) {
					window.removeEventListener('click', bindBeforeUnload);
					window.removeEventListener('mousedown', bindBeforeUnload);
					window.removeEventListener('keydown', bindBeforeUnload);
					window.removeEventListener('pointerdown', bindBeforeUnload);
					window.removeEventListener('pointerup', bindBeforeUnload);
					window.removeEventListener('touchend', bindBeforeUnload);
				}
			};

			bindBeforeUnload();

			removeListener = true;
			window.removeEventListener('click', bindBeforeUnload);
			window.removeEventListener('mousedown', bindBeforeUnload);
			window.removeEventListener('keydown', bindBeforeUnload);
			window.removeEventListener('pointerdown', bindBeforeUnload);
			window.removeEventListener('pointerup', bindBeforeUnload);
			window.removeEventListener('touchend', bindBeforeUnload);
		},
	});
}

// =============================================================================
// CONTEXT MENUS
// =============================================================================

/**
 * Add URL or domain to Tab Hive reject list
 */
async function addToTabHiveRejectList(url: string, type: 'domain' | 'url'): Promise<void> {
	try {
		const tabModifier = await _getStorageAsync();
		if (!tabModifier) return;

		let pattern: string;
		if (type === 'domain') {
			const urlObj = new URL(url);
			pattern = urlObj.hostname;
		} else {
			pattern = url;
		}

		// Check if already in list
		if (!tabModifier.settings.tab_hive_reject_list.includes(pattern)) {
			tabModifier.settings.tab_hive_reject_list.push(pattern);
			await _setStorage(tabModifier);
			console.log(`[Tab Automator] 🚫 Added to Tab Hive reject list (${type}): ${pattern}`);
		} else {
			console.log(`[Tab Automator] Pattern already in reject list: ${pattern}`);
		}
	} catch (error) {
		console.error('[Tab Automator] Error adding to reject list:', error);
	}
}

contextMenuService.initialize();

chrome.contextMenus.onClicked.addListener(async function (info, tab) {
	if (info.menuItemId === 'rename-tab') {
		if (!tab?.id) return;
		await chrome.tabs.sendMessage(tab.id, { action: 'openPrompt' });
	} else if (info.menuItemId === 'merge-windows') {
		await windowService.mergeAllWindows();
	} else if (info.menuItemId === MOVE_TO_NEW_WINDOW_MENU) {
		if (!tab) return;
		await _moveTabOrWorkspaceToNewWindow(tab);
	} else if (info.menuItemId === 'send-to-hive') {
		if (!tab) return;
		await tabHiveService.sendTabToHive(tab);
	} else if (info.menuItemId === 'tab-hive-reject-domain') {
		if (!tab?.url) return;
		await addToTabHiveRejectList(tab.url, 'domain');
	} else if (info.menuItemId === 'tab-hive-reject-url') {
		if (!tab?.url) return;
		await addToTabHiveRejectList(tab.url, 'url');
	} else if (String(info.menuItemId).startsWith(AUTO_REFRESH_MENU_PRESET_PREFIX)) {
		if (!tab) return;
		const seconds = Number(String(info.menuItemId).slice(AUTO_REFRESH_MENU_PRESET_PREFIX.length));
		await autoRefreshService.startForTab(tab, seconds);
	} else if (info.menuItemId === AUTO_REFRESH_MENU_PAUSE) {
		if (tab?.id === undefined) return;
		await autoRefreshService.pauseTab(tab.id);
	} else if (info.menuItemId === AUTO_REFRESH_MENU_RESUME) {
		if (!tab) return;
		await autoRefreshService.resumeTab(tab);
	}
});

// =============================================================================
// STORAGE CHANGE LISTENER
// =============================================================================

/**
 * Listen for storage changes to react to settings updates
 */
chrome.storage.onChanged.addListener((changes, areaName) => {
	if (areaName !== 'sync' && areaName !== 'local') return;

	// Pausing or resuming all rules: update the toolbar badge and stop/restart auto-refresh.
	if (areaName === 'local' && changes[PAUSE_STORAGE_KEY]) {
		void _applyPausedBadge(changes[PAUSE_STORAGE_KEY].newValue === true);
		void autoRefreshService.syncAllTabs().catch((error) => {
			console.log('[Tab Automator] Error syncing auto-refresh alarms:', error);
		});
	}

	// Rules are saved compressed in local storage; re-check which tabs auto-refresh.
	if (areaName === 'local' && (changes.tab_modifier_compressed || changes.tab_modifier)) {
		void autoRefreshService.syncAllTabs().catch((error) => {
			console.log('[Tab Automator] Error syncing auto-refresh alarms:', error);
		});
	}

	// Check if tab_modifier settings changed
	if (changes.tab_modifier) {
		const oldSettings = changes.tab_modifier.oldValue?.settings;
		const newSettings = changes.tab_modifier.newValue?.settings;

		// Check if auto-close settings changed
		if (oldSettings && newSettings) {
			const wasEnabled = oldSettings.auto_close_enabled;
			const isEnabled = newSettings.auto_close_enabled;
			const oldTimeout = oldSettings.auto_close_timeout;
			const newTimeout = newSettings.auto_close_timeout;

			// If auto-close was just enabled
			if (!wasEnabled && isEnabled) {
				console.log('[Tab Automator] 🍯 Auto-close enabled via settings, initializing tracking...');
				tabHiveService.initialize();
			}
			// If auto-close was just disabled
			else if (wasEnabled && !isEnabled) {
				tabHiveService.stopAutoCloseChecker();
			}
			// If timeout changed while enabled
			else if (isEnabled && oldTimeout !== newTimeout) {
				console.log(
					`[Tab Automator] 🍯 Auto-close timeout changed from ${oldTimeout} to ${newTimeout} minutes`
				);
				// No need to restart, the next check will use the new timeout
			}
		}
	}

	// A change to sync storage's chunk metadata means another device pushed
	// a config update. Pull it down and apply it locally, but only if this
	// device also has sync turned on - a remote push shouldn't silently
	// override a device that opted out.
	if (areaName === 'sync' && changes[STORAGE_KEY_METADATA]) {
		void (async () => {
			// A device that hasn't joined yet takes the account's rules (Chrome often delivers them
			// a little after install).
			if (!(await _hasJoinedSync())) {
				await _joinSyncAndTell();
				return;
			}

			const local = await _getStorageAsync();

			if (!local?.settings?.sync_enabled) {
				return;
			}

			const result = await _pullFromSyncIfNewer();

			if (result.status === 'updated') {
				await _setStorage(result.data);

				console.log(
					'[Tab Automator] 🔄 Applied config pulled from sync (another device made a change)'
				);

				// Best-effort: let an open Options/Popup page know to refresh.
				// No listener being present (nothing open) is expected and fine.
				chrome.runtime.sendMessage({ action: 'syncConfigUpdated' }).catch(() => {});
			}
		})();
	}
});

// =============================================================================
// COMMAND HANDLERS
// =============================================================================

chrome.commands.onCommand.addListener(async (command, tab) => {
	console.log('[Tab Automator] 🔍 Command received:', command);

	if (command === 'merge-windows') {
		await windowService.mergeAllWindows();
	} else if (command === 'toggle-pause') {
		await _setPaused(!(await _isPaused()));
	} else if (command === 'move-to-new-window') {
		const [active] = tab ? [tab] : await chrome.tabs.query({ active: true, currentWindow: true });

		if (active) {
			await _moveTabOrWorkspaceToNewWindow(active);
		}
	} else if (command === 'spot-search') {
		console.log('[Tab Automator] 🔍 Spot search command triggered');
		console.log('[Tab Automator] 🔍 Tab:', tab);

		// Toggle spot search in the active tab
		if (!tab?.id) {
			console.log('[Tab Automator] ❌ No tab ID found');
			return;
		}

		// Skip chrome:// and about: pages
		if (tab.url && (tab.url.startsWith('chrome://') || tab.url.startsWith('about:'))) {
			console.log('[Tab Automator] ❌ Cannot open spot search on chrome:// or about: pages');
			return;
		}

		console.log('[Tab Automator] 🔍 Sending toggleSpotSearch message to tab', tab.id);
		try {
			await chrome.tabs.sendMessage(tab.id, { action: 'toggleSpotSearch' });
			console.log('[Tab Automator] ✅ Message sent successfully');
		} catch (error) {
			console.error('[Tab Automator] ❌ Error toggling spot search:', error);
		}
	}
});

// =============================================================================
// EXTENSION ICON CLICK
// =============================================================================

/**
 * Handle clicks on the extension icon to open the side panel
 * Note: Chrome doesn't allow programmatic closing of side panels
 * Users need to click the X button in the side panel to close it
 */
chrome.action.onClicked.addListener(async (tab) => {
	if (!tab.windowId) return;

	// Open the side panel for the current window
	await chrome.sidePanel.open({ windowId: tab.windowId });
});

// =============================================================================
// ALARM LISTENERS (for Tab Hive auto-close)
// =============================================================================

/**
 * Listen for alarms to trigger Tab Hive auto-close checks
 * chrome.alarms is used instead of setInterval because service workers
 * can be suspended, which would stop setInterval timers
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
	if (alarm.name === 'tabee-auto-close-checker') {
		console.log('[Tab Automator] 🍯 Alarm triggered, checking for inactive tabs...');
		await tabHiveService.checkAndCloseInactiveTabs();
	} else if (autoRefreshService.isAutoRefreshAlarm(alarm)) {
		await autoRefreshService.handleAlarm(alarm);
	} else if (alarm.name === SYNC_JOIN_ALARM) {
		await _joinSyncAndTell();
	}
});

// =============================================================================
// INITIALIZATION
// =============================================================================

// Initialize Tab Hive auto-close tracking when extension loads
tabHiveService.initialize();

// Make sure tabs that should auto-refresh have an alarm (e.g. after a browser restart)
void autoRefreshService.syncAllTabs().catch((error) => {
	console.log('[Tab Automator] Error syncing auto-refresh alarms:', error);
});

// Log that background script is loaded
console.log('[Tab Automator] 🐝 Background service worker loaded and ready');
console.log('[Tab Automator] 🔍 Spot search command handler registered');

// Export for use in other modules
export { tabHiveService };

// The badge doesn't survive a browser restart, so restore it whenever the worker starts.
void _isPaused().then(_applyPausedBadge);

// Show the What's new page once after an update that has release notes
chrome.runtime.onInstalled.addListener((details) => {
	if (details.reason === 'update') {
		void _openWhatsNewAfterUpdate(details.previousVersion);
		void _turnSyncOnOnce().then(_joinSyncAndTell);
	} else if (details.reason === 'install') {
		// New installs start with sync on, so there's nothing to turn on later.
		void chrome.storage.local.set({ [SYNC_DEFAULT_ON_KEY]: true }).catch(() => {});
	}
});

const SYNC_DEFAULT_ON_KEY = 'tab_modifier_sync_default_on';
const SYNC_JOIN_ALARM = 'tab-automator-sync-join';

/**
 * Sync used to be off by default, so almost every existing install has it off without anyone
 * choosing that. Turn it on once, on the first update to a version where it's the default.
 */
async function _turnSyncOnOnce(): Promise<void> {
	try {
		const flags = await chrome.storage.local.get(SYNC_DEFAULT_ON_KEY);
		if (flags[SYNC_DEFAULT_ON_KEY]) return;
		await chrome.storage.local.set({ [SYNC_DEFAULT_ON_KEY]: true });

		// This device has been in use for a while, so whatever the account holds has long since
		// arrived: no need to wait before joining.
		const seen = await chrome.storage.local.get(LOCAL_SYNC_FIRST_SEEN_KEY);
		if (typeof seen[LOCAL_SYNC_FIRST_SEEN_KEY] !== 'number') {
			await chrome.storage.local.set({ [LOCAL_SYNC_FIRST_SEEN_KEY]: 0 });
		}

		const config = await _getStorageAsync();
		if (config && config.settings && config.settings.sync_enabled !== true) {
			config.settings.sync_enabled = true;
			await _setStorage(config);
			console.log('[Tab Automator] 🔄 Sync across devices is now on by default');
		}
	} catch (error) {
		console.error('[Tab Automator] Failed to turn sync on:', error);
	}
}

/** Join sync if this device hasn't yet, and refresh any open settings page if rules arrived. */
async function _joinSyncAndTell(): Promise<void> {
	const result = await _joinSync();
	if (result === 'adopted') {
		chrome.runtime.sendMessage({ action: 'syncConfigUpdated' }).catch(() => {});
	} else if (result === 'waiting') {
		// Look again once the wait is over, even if nothing else wakes the worker.
		await chrome.alarms.create(SYNC_JOIN_ALARM, { delayInMinutes: SYNC_JOIN_WAIT_MS / 60000 + 1 });
	}
}

// Every time the worker starts: a new device keeps checking the account until it has joined.
void _joinSyncAndTell().catch(() => {});
