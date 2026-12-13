import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TabGroupsService } from '../TabGroupsService';

// Mock chrome APIs
const mockChrome = {
	tabs: {
		ungroup: vi.fn(),
		group: vi.fn(),
		get: vi.fn(),
	},
	windows: {
		get: vi.fn(),
	},
	tabGroups: {
		get: vi.fn(),
		query: vi.fn(),
		update: vi.fn(),
	},
	runtime: {
		lastError: undefined,
	},
};

// @ts-expect-error test double for a browser global
global.chrome = mockChrome;

// Mock storage module
vi.mock('../../common/storage', () => ({
	_getStorageAsync: vi.fn(() =>
		Promise.resolve({
			rules: [],
			groups: [
				{
					id: 'group1',
					title: 'GitHub',
					color: 'blue',
					collapsed: false,
				},
				{
					id: 'group2',
					title: 'YouTube',
					color: 'red',
					collapsed: false,
				},
			],
			settings: {
				enable_new_version_notification: true,
				theme: 'light',
				lightweight_mode_enabled: false,
				lightweight_mode_patterns: [],
				auto_close_enabled: false,
				auto_close_timeout: 60,
			},
		})
	),
}));

import { _getStorageAsync } from '../../common/storage';

describe('TabGroupsService', () => {
	let service: TabGroupsService;

	beforeEach(() => {
		service = new TabGroupsService();
		vi.clearAllMocks();
		mockChrome.windows.get.mockResolvedValue({ id: 1, type: 'normal' });
	});

	describe('ungroupTab', () => {
		it('should not ungroup if tab has no ID', async () => {
			const tab = { url: 'https://example.com' } as chrome.tabs.Tab;
			const rule = undefined;

			await service.ungroupTab(rule, tab);

			expect(mockChrome.tabs.ungroup).not.toHaveBeenCalled();
		});

		it('should not ungroup if rule has a group', async () => {
			const tab = {
				id: 1,
				groupId: 5,
				url: 'https://example.com',
			} as chrome.tabs.Tab;
			const rule = {
				id: 'rule1',
				name: 'Test',
				detection: 'CONTAINS',
				url_fragment: 'example.com',
				tab: {
					title: 'Test',
					icon: null,
					muted: false,
					pinned: false,
					protected: false,
					unique: false,
					title_matcher: null,
					url_matcher: null,
					group_id: 'group1',
				},
				is_enabled: true,
			};

			await service.ungroupTab(rule, tab);

			expect(mockChrome.tabs.ungroup).not.toHaveBeenCalled();
		});

		it('should ungroup tab if rule has no group but tab is in a Tabee group', async () => {
			const tab = {
				id: 1,
				windowId: 1,
				groupId: 5,
				url: 'https://example.com',
			} as chrome.tabs.Tab;
			const rule = {
				id: 'rule1',
				name: 'Test',
				detection: 'CONTAINS',
				url_fragment: 'example.com',
				tab: {
					title: 'Test',
					icon: null,
					muted: false,
					pinned: false,
					protected: false,
					unique: false,
					title_matcher: null,
					url_matcher: null,
					group_id: null,
				},
				is_enabled: true,
			};

			mockChrome.tabGroups.get.mockResolvedValue({
				id: 5,
				title: 'GitHub',
				color: 'blue',
			});
			// Mock chrome.tabs.get to return tab without splitViewId (not in split view)
			mockChrome.tabs.get.mockResolvedValue(tab);

			await service.ungroupTab(rule, tab);

			expect(mockChrome.tabGroups.get).toHaveBeenCalledWith(5);
			expect(mockChrome.tabs.ungroup).toHaveBeenCalledWith(1);
		});

		it('should not ungroup if tab is in a non-Tabee group', async () => {
			const tab = {
				id: 1,
				groupId: 5,
				url: 'https://example.com',
			} as chrome.tabs.Tab;
			const rule = undefined;

			mockChrome.tabGroups.get.mockResolvedValue({
				id: 5,
				title: 'Some Other Group',
				color: 'grey',
			});

			await service.ungroupTab(rule, tab);

			expect(mockChrome.tabGroups.get).toHaveBeenCalledWith(5);
			expect(mockChrome.tabs.ungroup).not.toHaveBeenCalled();
		});
	});

	describe('applyGroupRuleToTab', () => {
		it('should call ungroupTab if rule has no group_id', async () => {
			const tab = {
				id: 1,
				windowId: 1,
				url: 'https://example.com',
			} as chrome.tabs.Tab;
			const rule = {
				id: 'rule1',
				name: 'Test',
				detection: 'CONTAINS',
				url_fragment: 'example.com',
				tab: {
					title: 'Test',
					icon: null,
					muted: false,
					pinned: false,
					protected: false,
					unique: false,
					title_matcher: null,
					url_matcher: null,
					group_id: null,
				},
				is_enabled: true,
			};
			const tabModifier = (await _getStorageAsync())!;

			const ungroupSpy = vi.spyOn(service, 'ungroupTab' as any);

			await service.applyGroupRuleToTab(rule, tab, tabModifier);

			expect(ungroupSpy).toHaveBeenCalledWith(rule, tab);
		});

		const githubRule = () => ({
			id: 'rule1',
			name: 'GitHub',
			detection: 'CONTAINS',
			url_fragment: 'github.com',
			tab: {
				title: 'GitHub',
				icon: null,
				muted: false,
				pinned: false,
				protected: false,
				unique: false,
				title_matcher: null,
				url_matcher: null,
				group_id: 'group1',
			},
			is_enabled: true,
		});

		const githubTab = (extra: Partial<chrome.tabs.Tab> = {}) =>
			({ id: 1, windowId: 1, groupId: -1, url: 'https://github.com', ...extra }) as chrome.tabs.Tab;

		const setup = (tab: chrome.tabs.Tab, groups: any[], groupResult: any = 10) => {
			mockChrome.tabs.get.mockResolvedValue(tab);
			mockChrome.tabGroups.query.mockResolvedValue(groups);
			if (groupResult instanceof Error) mockChrome.tabs.group.mockRejectedValue(groupResult);
			else mockChrome.tabs.group.mockResolvedValue(groupResult);
			mockChrome.tabGroups.update.mockResolvedValue({});
		};

		it('creates a new group in the tab own window (explicit windowId)', async () => {
			const tab = githubTab({ windowId: 7 });
			mockChrome.windows.get.mockResolvedValue({ id: 7, type: 'normal' });
			setup(tab, []);

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabGroups.query).toHaveBeenCalledWith({
				title: 'GitHub',
				color: 'blue',
				windowId: 7,
			});
			expect(mockChrome.tabs.group).toHaveBeenCalledWith({
				tabIds: [1],
				createProperties: { windowId: 7 },
			});
			expect(mockChrome.tabGroups.update).toHaveBeenCalledWith(10, {
				title: 'GitHub',
				color: 'blue',
				collapsed: false,
			});
		});

		it('adds the tab to an existing group', async () => {
			const tab = githubTab();
			setup(tab, [{ id: 5, windowId: 1, title: 'GitHub', color: 'blue' }], 5);

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).toHaveBeenCalledWith({ groupId: 5, tabIds: [1] });
		});

		it('uses the first group when duplicate groups exist', async () => {
			const tab = githubTab();
			setup(
				tab,
				[
					{ id: 5, windowId: 1, title: 'GitHub', color: 'blue' },
					{ id: 6, windowId: 1, title: 'GitHub', color: 'blue' },
				],
				5
			);

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).toHaveBeenCalledTimes(1);
			expect(mockChrome.tabs.group).toHaveBeenCalledWith({ groupId: 5, tabIds: [1] });
		});

		it('does nothing when the tab is already in the right group', async () => {
			const tab = githubTab({ groupId: 5 });
			setup(tab, [{ id: 5, windowId: 1, title: 'GitHub', color: 'blue' }], 5);

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).not.toHaveBeenCalled();
			expect(mockChrome.tabGroups.update).not.toHaveBeenCalled();
		});

		it('leaves a tab alone when it is in a group we did not make (#25)', async () => {
			const tab = githubTab({ groupId: 42 });
			setup(tab, [{ id: 5, windowId: 1, title: 'GitHub', color: 'blue' }], 5);
			mockChrome.tabGroups.get.mockResolvedValue({ id: 42, title: 'Muse', color: 'cyan' });

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).not.toHaveBeenCalled();
		});

		it('leaves a tab alone when it is in an unnamed group', async () => {
			const tab = githubTab({ groupId: 42 });
			setup(tab, []);
			mockChrome.tabGroups.get.mockResolvedValue({ id: 42, title: '', color: 'grey' });

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).not.toHaveBeenCalled();
		});

		it('still moves a tab out of one of our own groups into the right one', async () => {
			const tab = githubTab({ groupId: 42 });
			setup(tab, [{ id: 5, windowId: 1, title: 'GitHub', color: 'blue' }], 5);
			mockChrome.tabGroups.get.mockResolvedValue({ id: 42, title: 'YouTube', color: 'red' });

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).toHaveBeenCalledWith({ groupId: 5, tabIds: [1] });
		});

		it.each(['app', 'popup', 'devtools', 'panel'])(
			'leaves tabs in %s windows alone',
			async (type) => {
				const tab = githubTab();
				mockChrome.windows.get.mockResolvedValue({ id: 1, type });
				setup(tab, []);

				await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

				expect(mockChrome.tabs.group).not.toHaveBeenCalled();
			}
		);

		it('leaves pinned tabs alone', async () => {
			const tab = githubTab({ pinned: true });
			setup(tab, []);

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).not.toHaveBeenCalled();
		});

		it('stops when the tab has closed', async () => {
			const tab = githubTab();
			setup(tab, []);
			mockChrome.tabs.get.mockRejectedValue(new Error('No tab with id: 1'));

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).not.toHaveBeenCalled();
		});

		it('does not group when the tab changed windows mid-way', async () => {
			const tab = githubTab();
			setup(tab, []);
			mockChrome.tabs.get
				.mockResolvedValueOnce(tab)
				.mockResolvedValueOnce(githubTab({ windowId: 2 }));
			mockChrome.windows.get.mockImplementation((id: number) =>
				Promise.resolve({ id, type: 'normal' })
			);

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).not.toHaveBeenCalled();
		});

		it('does not retry a permanent error', async () => {
			const tab = githubTab();
			setup(tab, [], new Error('Grouping is not supported by tabs in this window.'));

			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);

			expect(mockChrome.tabs.group).toHaveBeenCalledTimes(1);
		});

		it('retries the drag error a bounded number of times', async () => {
			vi.useFakeTimers();
			try {
				const tab = githubTab();
				setup(tab, [], new Error('Tabs cannot be edited right now (user may be dragging a tab).'));

				const done = service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);
				await vi.runAllTimersAsync();
				await done;

				expect(mockChrome.tabs.group).toHaveBeenCalledTimes(5);
			} finally {
				vi.useRealTimers();
			}
		});

		it('remembers its own move so onMoved can ignore the echo', async () => {
			const tab = githubTab();
			setup(tab, []);

			expect(service.wasJustGrouped(1)).toBe(false);
			await service.applyGroupRuleToTab(githubRule(), tab, (await _getStorageAsync())!);
			expect(service.wasJustGrouped(1)).toBe(true);
		});

		it('runs grouping calls one at a time', async () => {
			let active = 0;
			let maxActive = 0;
			const tab = githubTab();
			setup(tab, []);
			mockChrome.tabs.group.mockImplementation(async () => {
				active++;
				maxActive = Math.max(maxActive, active);
				await new Promise((r) => setTimeout(r, 5));
				active--;
				return 10;
			});
			const settings = (await _getStorageAsync())!;

			await Promise.all([
				service.applyGroupRuleToTab(githubRule(), tab, settings),
				service.applyGroupRuleToTab(githubRule(), githubTab({ id: 2 }), settings),
			]);

			expect(maxActive).toBe(1);
		});
	});

	describe('handleSetGroup', () => {
		it('should not process chrome:// URLs', async () => {
			const tab = {
				id: 1,
				url: 'chrome://extensions',
			} as chrome.tabs.Tab;
			const rule = {
				id: 'rule1',
				name: 'Test',
				detection: 'CONTAINS',
				url_fragment: 'test',
				tab: {
					title: 'Test',
					icon: null,
					muted: false,
					pinned: false,
					protected: false,
					unique: false,
					title_matcher: null,
					url_matcher: null,
					group_id: 'group1',
				},
				is_enabled: true,
			};

			await service.handleSetGroup(rule, tab);

			expect(mockChrome.tabGroups.query).not.toHaveBeenCalled();
		});
	});
});
