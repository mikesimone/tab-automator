import { ClosedTabGroup, Group, Rule, TabModifierSettings } from '../common/types';
import { _getStorageAsync } from '../common/storage';

// Retry only the transient "user may be dragging a tab" error, a few times with backoff.
const MAX_GROUP_ATTEMPTS = 5;
const RETRY_BASE_MS = 200;
// How long a tab we just grouped ignores tabs.onMoved (our own move echoing back).
const SELF_MOVE_QUIET_MS = 1500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function isTransientTabEditError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error ?? '');
	return /cannot be edited right now|dragging/i.test(message);
}

/**
 * Service responsible for managing tab groups
 * Single Responsibility: Handle all tab grouping operations
 */
export class TabGroupsService {
	// All grouping runs one call at a time, so two tabs loading together can't both create a group
	// and the browser never sees overlapping tabs.group calls from us.
	private queue: Promise<unknown> = Promise.resolve();
	private recentlyGrouped: Map<number, number> = new Map();

	// Track tabs that are known to be in split view
	// This provides an extra layer of protection since Chrome can crash
	// if we try to group tabs that are transitioning to split view
	private splitViewTabs: Set<number> = new Set();

	/**
	 * Mark a tab as being in split view
	 */
	markTabInSplitView(tabId: number): void {
		this.splitViewTabs.add(tabId);
		console.log('[Tab Automator] Marked tab as split view:', tabId);
	}

	/**
	 * Mark a tab as no longer being in split view
	 */
	markTabNotInSplitView(tabId: number): void {
		this.splitViewTabs.delete(tabId);
		console.log('[Tab Automator] Unmarked tab from split view:', tabId);
	}

	/**
	 * Check if a tab is in split view (Chrome 140+)
	 * Tabs in split view cannot be grouped and attempting to do so crashes Chrome
	 */
	isTabInSplitView(tab: chrome.tabs.Tab): boolean {
		// Check our tracking set first (most reliable)
		if (tab.id && this.splitViewTabs.has(tab.id)) {
			return true;
		}

		// splitViewId is available in Chrome 140+
		// When a tab is in split view, splitViewId will be a positive number
		// When not in split view, it's either undefined or -1
		const splitViewId = (tab as chrome.tabs.Tab & { splitViewId?: number }).splitViewId;
		const inSplitView = splitViewId !== undefined && splitViewId !== -1;

		// If detected via splitViewId, also add to our tracking set
		if (inSplitView && tab.id) {
			this.splitViewTabs.add(tab.id);
		}

		return inSplitView;
	}

	/**
	 * Check if a tab ID is in our split view tracking set
	 */
	isTabIdInSplitView(tabId: number): boolean {
		return this.splitViewTabs.has(tabId);
	}

	/**
	 * Ungroup a tab if it doesn't have a group rule
	 */
	async ungroupTab(rule: Rule | undefined, tab: chrome.tabs.Tab): Promise<void> {
		if (!tab.id) return;

		// Skip if tab is in split view - ungrouping split view tabs can crash Chrome
		if (this.isTabInSplitView(tab)) {
			console.log('[Tab Automator] Skipping ungroup for tab in split view:', tab.id);
			return;
		}

		let isRuleHasGroup = false;

		if (rule && rule.tab.group_id && rule.tab.group_id !== '') {
			isRuleHasGroup = true;
		}

		if (!isRuleHasGroup && tab.groupId && tab.groupId !== -1) {
			try {
				// Check if the group is one of user's groups
				const group = await chrome.tabGroups.get(tab.groupId);

				const tabModifier = await _getStorageAsync();
				if (!tabModifier) return;

				const tmGroup = tabModifier.groups.find((g) => g.title === group.title);
				if (tmGroup) {
					// Re-check split view status before ungrouping
					const currentTab = await this.getGroupableTab(tab.id);
					if (!currentTab) {
						console.log('[Tab Automator] Tab not ungroupable right now, skipping:', tab.id);
						return;
					}
					await chrome.tabs.ungroup(tab.id);
				}
			} catch (error) {
				console.log('[Tab Automator] Error in ungroupTab (tab may be in split view):', error);
			}
		}
	}

	/**
	 * Apply a group rule to a tab
	 */
	async applyGroupRuleToTab(
		rule: Rule,
		tab: chrome.tabs.Tab,
		tabModifier: TabModifierSettings
	): Promise<void> {
		if (!tab.id) return;

		// Skip if tab is in split view - grouping split view tabs crashes Chrome
		if (this.isTabInSplitView(tab)) {
			console.log('[Tab Automator] Skipping group rule for tab in split view:', tab.id);
			return;
		}

		// remove tab from group if it's already in one
		if (!rule || !rule.tab.group_id) {
			await this.ungroupTab(rule, tab);
			return;
		}

		const tmGroup = tabModifier.groups.find((g) => g.id === rule.tab.group_id);

		if (!tmGroup) return;

		await this.enqueueGrouping(tab.id, tmGroup, tabModifier.groups);
	}

	/**
	 * Puts a tab restored from Tab Hive back into the group it was in, in the tab's own window.
	 * The group is made again if it's gone.
	 */
	async returnTabToGroup(tabId: number, group: ClosedTabGroup, ourGroups: Group[]): Promise<void> {
		await this.enqueueGrouping(tabId, { id: '', collapsed: false, ...group }, ourGroups);
	}

	private async enqueueGrouping(tabId: number, group: Group, ourGroups: Group[]): Promise<void> {
		const ourTitles = new Set(ourGroups.map((g) => g.title));
		const run = this.queue.then(() => this.groupTab(tabId, group, ourTitles));
		this.queue = run.catch(() => undefined);

		await run;
	}

	/**
	 * True for a short while after this service moved a tab into a group. tabs.group moves the tab,
	 * which fires tabs.onMoved; the onMoved handler uses this to ignore its own echo instead of
	 * grouping the same tab again (and again).
	 */
	wasJustGrouped(tabId: number): boolean {
		const at = this.recentlyGrouped.get(tabId);
		if (at === undefined) return false;
		if (Date.now() - at > SELF_MOVE_QUIET_MS) {
			this.recentlyGrouped.delete(tabId);
			return false;
		}
		return true;
	}

	/**
	 * Re-reads the tab and its window and returns the tab only when it is safe to group:
	 * still open, not pinned, not in split view, and in a normal browser window (not a popup,
	 * installed web app / PWA window, devtools, or anything else).
	 */
	private async getGroupableTab(tabId: number): Promise<chrome.tabs.Tab | null> {
		let tab: chrome.tabs.Tab;
		try {
			tab = await chrome.tabs.get(tabId);
		} catch {
			return null; // closed
		}

		if (!tab || this.isTabInSplitView(tab)) return null;
		if (tab.pinned) return null;
		if (tab.windowId === undefined || tab.windowId < 0) return null;

		try {
			const win = await chrome.windows.get(tab.windowId);
			if (win.type !== 'normal') return null;
		} catch {
			return null; // window is closing
		}

		return tab;
	}

	/**
	 * Puts one tab into the rule's group in the tab's OWN window. Runs one at a time (see queue).
	 *
	 * - The new-group call always names the tab's window. Without it Chrome/Edge use the "current"
	 *   (last focused) window, which moves the tab across windows when the user has just switched
	 *   windows, possibly into an app window.
	 * - A tab already in the right group is left alone, so a move never triggers another move.
	 * - Only the "user may be dragging a tab" error is retried, a few times with backoff.
	 *   Anything else stops: no retry loops against an error that won't go away.
	 * - A tab that is already in someone else's group (the user's own, or one made by another
	 *   extension such as an AI browser agent that keeps its tabs in its own group) is left alone.
	 *   Pulling it out breaks that extension's hold on the tab (#25). Only tabs that are ungrouped
	 *   or in one of our own groups get moved.
	 */
	private async groupTab(tabId: number, tmGroup: Group, ourTitles: Set<string>): Promise<void> {
		for (let attempt = 1; attempt <= MAX_GROUP_ATTEMPTS; attempt++) {
			const tab = await this.getGroupableTab(tabId);
			if (!tab) return;
			const windowId = tab.windowId;

			let groups: chrome.tabGroups.TabGroup[];
			try {
				groups = await chrome.tabGroups.query({
					title: tmGroup.title,
					color: tmGroup.color as chrome.tabGroups.ColorEnum,
					windowId,
				});
			} catch (error) {
				console.log('[Tab Automator] Could not look up tab groups:', error);
				return;
			}

			// If one or more groups exist, use the first one
			// This prevents duplicate groups from accumulating
			const existing = groups.find((g) => g.windowId === undefined || g.windowId === windowId);

			if (existing && tab.groupId === existing.id) return; // already where it belongs

			if (await this.isInForeignGroup(tab, ourTitles)) {
				console.log('[Tab Automator] Tab is in a group we did not make, leaving it:', tabId);
				return;
			}

			// The tab may have moved while we looked; never group across windows.
			const again = await this.getGroupableTab(tabId);
			if (!again || again.windowId !== windowId) return;

			try {
				const groupId = existing
					? await chrome.tabs.group({ groupId: existing.id, tabIds: [tabId] })
					: await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });

				this.recentlyGrouped.set(tabId, Date.now());
				await this.updateTabGroup(groupId, tmGroup);
				return;
			} catch (error) {
				if (!isTransientTabEditError(error) || attempt === MAX_GROUP_ATTEMPTS) {
					console.log('[Tab Automator] Could not group tab, giving up:', tabId, error);
					return;
				}
				await sleep(RETRY_BASE_MS * attempt);
			}
		}
	}

	/**
	 * True when the tab sits in a tab group whose title is not one of Tab Automator's groups.
	 */
	private async isInForeignGroup(tab: chrome.tabs.Tab, ourTitles: Set<string>): Promise<boolean> {
		if (tab.groupId === undefined || tab.groupId === -1) return false;
		try {
			const group = await chrome.tabGroups.get(tab.groupId);
			return !ourTitles.has(group.title ?? '');
		} catch {
			return false; // group just went away; the tab is effectively ungrouped
		}
	}

	/**
	 * Update tab group properties
	 */
	private async updateTabGroup(groupId: number, tmGroup: Group): Promise<void> {
		if (!groupId) return;

		const updateProperties = {
			title: tmGroup.title,
			color: tmGroup.color,
			collapsed: tmGroup.collapsed,
		} as chrome.tabGroups.UpdateProperties;

		for (let attempt = 1; attempt <= MAX_GROUP_ATTEMPTS; attempt++) {
			try {
				await chrome.tabGroups.update(groupId, updateProperties);
				return;
			} catch (error) {
				if (!isTransientTabEditError(error) || attempt === MAX_GROUP_ATTEMPTS) {
					console.log('[Tab Automator] Could not update tab group:', groupId, error);
					return;
				}
				await sleep(RETRY_BASE_MS * attempt);
			}
		}
	}

	/**
	 * Handle setting a group from a message
	 */
	async handleSetGroup(rule: Rule, tab: chrome.tabs.Tab): Promise<void> {
		if (tab.url?.startsWith('chrome')) return;

		const tabModifier = await _getStorageAsync();
		if (tabModifier) await this.applyGroupRuleToTab(rule, tab, tabModifier);
	}
}
