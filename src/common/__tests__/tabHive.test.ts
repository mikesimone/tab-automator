import { describe, expect, it } from 'vitest';
import { _searchClosedTabs, _sectionsByGroup, _sectionsByWebsite } from '../tabHive';
import type { ClosedTab } from '../types';

const tab = (id: string, url: string, title?: string, color = 'blue'): ClosedTab => ({
	id,
	url,
	title: id,
	urlHash: id,
	closedAt: 0,
	group: title === undefined ? undefined : { title, color },
});

const tabs = [
	tab('1', 'https://b.com/1'),
	tab('2', 'https://a.com/2', 'Work'),
	tab('3', 'https://b.com/3', 'Trip', 'green'),
	tab('4', 'https://a.com/4', 'Work'),
	tab('5', 'https://a.com/5', 'Work', 'red'),
	tab('6', 'https://a.com/6', ''),
];
const shape = (sections: ReturnType<typeof _sectionsByGroup>) =>
	sections.map((s) => [s.title, s.color, s.tabs.map((t) => t.id).join()]);

describe('Tab Hive sections', () => {
	it('sorts by tab group, with ungrouped tabs last', () => {
		expect(shape(_sectionsByGroup(tabs))).toEqual([
			['Trip', 'green', '3'],
			['Unnamed group', 'blue', '6'],
			['Work', 'blue', '2,4'],
			['Work', 'red', '5'],
			['Not in a group', undefined, '1'],
		]);
	});

	it('sorts by website', () => {
		expect(shape(_sectionsByWebsite(tabs))).toEqual([
			['a.com', undefined, '2,4,5,6'],
			['b.com', undefined, '1,3'],
		]);
	});

	it('finds tabs by group name too', () => {
		expect(_searchClosedTabs(tabs, ' trip ').map((t) => t.id)).toEqual(['3']);
	});
});
