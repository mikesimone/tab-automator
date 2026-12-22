import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_CLOSE_ALARM, TabHiveService } from '../TabHiveService';
import type { TabGroupsService } from '../TabGroupsService';
import type { ThumbnailService } from '../ThumbnailService';
import type { ClosedTab } from '../../common/types';

const thumbs = vi.hoisted(() => new Map<string, unknown>());
const settings = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock('../../common/thumbStore', () => ({
	_tabThumbKey: (id: number) => `tab:${id}`,
	_hiveThumbKey: (id: string) => `hive:${id}`,
	_getThumb: async (key: string) => thumbs.get(key),
	_putThumb: async (key: string, thumb: unknown) => void thumbs.set(key, thumb),
	_deleteThumbs: async (keys: string[]) => keys.forEach((key) => thumbs.delete(key)),
	_clearThumbs: async (kind: string) =>
		[...thumbs.keys()].filter((k) => k.startsWith(`${kind}:`)).forEach((k) => thumbs.delete(k)),
}));
vi.mock('../../common/storage', async (original) => ({
	...(await original<typeof import('../../common/storage')>()),
	_getStorageAsync: async () => ({ rules: [], groups: [], settings: settings.current }),
}));

const MINUTE = 60_000;
const START = 1_800_000_000_000;

function fakeArea() {
	const data: Record<string, any> = {};
	return {
		data,
		get: vi.fn(async (key: string | null) => (key === null ? { ...data } : { [key]: data[key] })),
		set: vi.fn(async (items: Record<string, unknown>) => void Object.assign(data, items)),
		remove: vi.fn(async (key: string) => void delete data[key]),
	};
}

let local: ReturnType<typeof fakeArea>;
let session: ReturnType<typeof fakeArea>;
let tabs: chrome.tabs.Tab[];
let alarm: object | undefined;
let picture: { capture: any; forget: any; forgetAll: any; whenSettled: any };
let groups: { returnTabToGroup: any };

/** A new instance is what Chrome gives us each time it restarts the background worker. */
const newWorker = () =>
	new TabHiveService(picture as unknown as ThumbnailService, groups as unknown as TabGroupsService);
const addTab = (id: number, url: string, more: Partial<chrome.tabs.Tab> = {}) => {
	const tab = { id, url, title: `Tab ${id}`, windowId: 1, groupId: -1, ...more };
	tabs.push(tab as chrome.tabs.Tab);
	return tab as chrome.tabs.Tab;
};
const hive = () => (local.data.closed_tabs ?? []) as ClosedTab[];

beforeEach(() => {
	vi.useFakeTimers({ now: START, toFake: ['Date'] });
	thumbs.clear();
	local = fakeArea();
	session = fakeArea();
	tabs = [];
	alarm = undefined;
	settings.current = {
		auto_close_enabled: true,
		auto_close_timeout: 30,
		tab_hive_reject_list: [],
	};
	picture = { capture: vi.fn(), forget: vi.fn(), forgetAll: vi.fn(), whenSettled: vi.fn() };
	groups = { returnTabToGroup: vi.fn() };

	let queue: Promise<unknown> = Promise.resolve();
	vi.stubGlobal('navigator', {
		locks: {
			request: (_name: string, work: () => Promise<unknown>) => (queue = queue.then(work)),
		},
	});
	vi.stubGlobal('chrome', {
		storage: { local, session },
		tabs: {
			query: vi.fn(async () => [...tabs]),
			get: vi.fn(async (id: number) => tabs.find((t) => t.id === id)),
			remove: vi.fn(async (id: number) => void (tabs = tabs.filter((t) => t.id !== id))),
			create: vi.fn(async () => ({ id: 456 })),
		},
		tabGroups: { get: vi.fn(async () => ({ title: 'Trip', color: 'green' })) },
		windows: { getLastFocused: vi.fn(async () => ({ focused: false })) },
		alarms: {
			get: vi.fn(async () => alarm),
			create: vi.fn(async () => void (alarm = {})),
			clear: vi.fn(async () => void (alarm = undefined)),
		},
	});
});

describe('auto-close', () => {
	it('keeps counting when the background worker restarts', async () => {
		addTab(1, 'https://example.com/');
		await newWorker().initialize();

		vi.setSystemTime(START + 20 * MINUTE);
		await newWorker().initialize();
		await newWorker().checkAndCloseInactiveTabs();
		expect(tabs).toHaveLength(1);

		vi.setSystemTime(START + 31 * MINUTE);
		await newWorker().initialize();
		await newWorker().checkAndCloseInactiveTabs();
		expect(tabs).toHaveLength(0);
		expect(hive()[0].url).toBe('https://example.com/');
	});

	it('does not push the next check back when the worker restarts', async () => {
		await newWorker().initialize();
		await newWorker().initialize();
		expect(chrome.alarms.create).toHaveBeenCalledTimes(1);
	});

	it('starts every countdown when it is switched on, and stops when switched off', async () => {
		addTab(1, 'https://example.com/');
		session.data.tab_hive_last_used_1 = START - 500 * MINUTE;

		await newWorker().initialize();
		await newWorker().checkAndCloseInactiveTabs();
		expect(tabs).toHaveLength(1);

		settings.current.auto_close_enabled = false;
		await newWorker().initialize();
		expect(chrome.alarms.clear).toHaveBeenCalledWith(AUTO_CLOSE_ALARM);
		expect(picture.forgetAll).toHaveBeenCalled();
	});

	it('gives a tab its full time after the person leaves it', async () => {
		const tab = addTab(1, 'https://example.com/', { active: true });
		await newWorker().initialize();

		vi.setSystemTime(START + 60 * MINUTE);
		await newWorker().checkAndCloseInactiveTabs();
		tab.active = false;
		vi.setSystemTime(START + 61 * MINUTE);
		await newWorker().checkAndCloseInactiveTabs();
		expect(tabs).toHaveLength(1);
	});

	it('leaves protected tabs, and tabs it could not reopen, open', async () => {
		settings.current = {
			...settings.current,
			tab_hive_reject_list: ['bank.com'],
			lightweight_mode_enabled: true,
			lightweight_mode_patterns: [{ id: '1', pattern: 'maps.com', type: 'domain', enabled: true }],
		};
		addTab(1, 'https://www.bank.com/');
		addTab(2, 'https://maps.com/');
		addTab(3, 'https://pinned.com/', { pinned: true });
		addTab(4, 'chrome://settings');
		addTab(5, 'https://other.com/');
		await newWorker().initialize();

		vi.setSystemTime(START + 31 * MINUTE);
		await newWorker().checkAndCloseInactiveTabs();
		expect(tabs.map((t) => t.id)).toEqual([1, 2, 3, 4]);
	});

	it('does not close a tab that could not be saved', async () => {
		addTab(1, 'https://example.com/');
		await newWorker().initialize();
		local.set.mockRejectedValue(new Error('disk full'));

		vi.setSystemTime(START + 31 * MINUTE);
		await newWorker().checkAndCloseInactiveTabs();
		expect(tabs).toHaveLength(1);
	});
});

describe('saving a tab', () => {
	it('has no limit', async () => {
		local.data.closed_tabs = Array.from({ length: 500 }, (_, i) => ({
			id: `${i}`,
			urlHash: `${i}`,
		}));
		await newWorker().saveClosedTab(addTab(1, 'https://example.com/'));
		expect(hive()).toHaveLength(501);
	});

	it('keeps every tab when several are saved at once', async () => {
		const service = newWorker();
		await Promise.all(
			[1, 2, 3].map((id) => service.saveClosedTab(addTab(id, `https://example.com/${id}`)))
		);
		expect(hive()).toHaveLength(3);
	});

	it('remembers the tab group', async () => {
		await newWorker().saveClosedTab(addTab(1, 'https://a.com/', { groupId: 7 }));
		await newWorker().saveClosedTab(addTab(2, 'https://b.com/'));
		expect(hive().map((t) => t.group)).toEqual([undefined, { title: 'Trip', color: 'green' }]);
	});

	it('lists a page once, with its latest title and group', async () => {
		await newWorker().saveClosedTab(addTab(1, 'https://a.com/'));
		await newWorker().saveClosedTab(addTab(2, 'https://a.com/', { title: 'New', groupId: 7 }));
		expect(hive()).toHaveLength(1);
		expect(hive()[0]).toMatchObject({ title: 'New', group: { title: 'Trip' } });
	});

	it('keeps the picture only if it shows the page being saved', async () => {
		thumbs.set('tab:1', { url: 'https://a.com/' });
		thumbs.set('tab:2', { url: 'https://b.com/earlier' });
		await newWorker().saveClosedTab(addTab(1, 'https://a.com/'));
		await newWorker().saveClosedTab(addTab(2, 'https://b.com/'));
		const [b, a] = hive();
		expect([...thumbs.keys()]).toEqual([`hive:${a.id}`]);
		expect(b.url).toBe('https://b.com/');
	});
});

describe('sending a tab by hand', () => {
	it('takes a picture, saves and closes', async () => {
		const tab = addTab(1, 'https://example.com/', { active: true });
		await newWorker().sendTabToHive(tab);
		expect(picture.capture).toHaveBeenCalledWith(tab);
		expect(hive()).toHaveLength(1);
		expect(tabs).toHaveLength(0);
	});

	it('takes no picture when pictures are off', async () => {
		settings.current.tab_hive_thumbnails = false;
		await newWorker().sendTabToHive(addTab(1, 'https://example.com/', { active: true }));
		expect(picture.capture).not.toHaveBeenCalled();
		expect(hive()).toHaveLength(1);
	});
});

describe('restoring a tab', () => {
	it('opens it, returns it to its group and drops the entry', async () => {
		const group = { title: 'Trip', color: 'green' };
		local.data.closed_tabs = [{ id: 'x', url: 'https://example.com/', group }];
		thumbs.set('hive:x', {});

		await newWorker().restoreClosedTab('x');
		expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://example.com/', active: true });
		expect(groups.returnTabToGroup).toHaveBeenCalledWith(456, group, []);
		expect(hive()).toHaveLength(0);
		expect(thumbs.size).toBe(0);
	});

	it('does nothing for an entry that is gone', async () => {
		await newWorker().restoreClosedTab('nope');
		expect(chrome.tabs.create).not.toHaveBeenCalled();
	});
});
