export type ReleaseNote = {
	version: string;
	features: { emoji: string; title: string; description: string }[];
};

// Newest first. Add an entry here for every release that users should hear about.
export const RELEASES: ReleaseNote[] = [
	{
		version: '1.10.0',
		features: [
			{
				emoji: '🍯',
				title: 'Tab Hive sorts by tab group and shows page pictures',
				description:
					'Tabs in Tab Hive are now listed under the tab group they were in, and Restore puts a tab back into its group. Each tab also gets a small picture of the page, so the one you want is easier to spot. Pictures stay on this computer, and you can turn them off in Tab Hive → Settings & Reject List. Prefer the old list? Choose By website.',
			},
			{
				emoji: '♾️',
				title: 'No more 100-tab limit',
				description: 'Tab Hive keeps every tab until you restore it or remove it.',
			},
			{
				emoji: '⏲️',
				title: 'Auto-close now closes tabs on time',
				description:
					"If you have auto-close on, expect it to start closing tabs it used to miss. The timers kept starting over, so tabs could stay open long past the time you set. Tabs are now closed only after they're safely in the list, tabs you skip in Lightweight Mode are left alone, and turning auto-close on works right away.",
			},
		],
	},
	{
		version: '1.9.2',
		features: [
			{
				emoji: '🧹',
				title: 'No more {brackets} in tab names',
				description:
					"A rule that copies text from the page, like a chat's name, used to show its raw {…} code in the tab until that text appeared. Now the tab keeps the site's own name until the text is there, then switches to it.",
			},
		],
	},
	{
		version: '1.9.1',
		features: [
			{
				emoji: '🏷️',
				title: 'Your tab names stick',
				description:
					"Some sites, such as claude.ai, quietly swap their page title back after Tab Automator renames the tab, so the tab showed the site's own name again. Tab Automator now notices every time a site does this and puts your name back. Rules that use text from the page now also update when that text changes.",
			},
		],
	},
	{
		version: '1.9.0',
		features: [
			{
				emoji: '🧰',
				title: 'Updated under the hood',
				description:
					'Tab Automator now runs on the newest versions of the tools it is built with. Everything should look and work just as before. Behind the scenes this keeps the extension safe and easier to improve.',
			},
			{
				emoji: '📏',
				title: 'Tidier Pause all rules switch',
				description: 'On the Rules page, the Pause all rules switch no longer crowds its label.',
			},
		],
	},
	{
		version: '1.8.2',
		features: [
			{
				emoji: '🤝',
				title: 'Plays nicely with AI browser helpers',
				description:
					'AI helpers such as Muse keep the tabs they work in inside a tab group of their own. Tab Automator used to pull those tabs into its own groups, and the helper lost track of them mid-task. Now a tab that is already in a group Tab Automator did not make stays where it is.',
			},
		],
	},
	{
		version: '1.8.1',
		features: [
			{
				emoji: '🧯',
				title: 'Fixed a browser crash while grouping tabs',
				description:
					'Some Microsoft Edge users on Linux saw the whole browser close while Tab Automator was putting a tab into its group, often right after switching windows. Tab Automator now always groups a tab in its own window, leaves installed web app and popup windows alone, and no longer keeps retrying when the browser says no.',
			},
		],
	},
	{
		version: '1.8.0',
		features: [
			{
				emoji: '🔄',
				title: 'Your rules follow you to a new computer',
				description:
					'Sync via browser account is now on by default. Install Tab Automator on another computer signed in to the same Chrome account and your rules show up by themselves, usually within a few minutes. No more being asked to make your first rule.',
			},
			{
				emoji: '🛡️',
				title: 'A new computer can no longer wipe your rules',
				description:
					'Before, turning on sync on a new computer could replace your saved rules with its empty list. Now a new computer always takes the rules already in your account first, adds any it made itself, and never saves an empty list to your account.',
			},
		],
	},
	{
		version: '1.7.0',
		features: [
			{
				emoji: '🩺',
				title: 'Check rules: find rules that other rules hide',
				description:
					'On the Rules page, open Check rules. It finds rules that never apply because a rule above them takes all their pages first, rules that only sometimes apply (with example addresses), duplicate rules, and Regex that is switched off for safety. Regex site lists are checked too, using example addresses made from your rules plus your open tabs and bookmarks.',
			},
			{
				emoji: '🧱',
				title: 'Most specific first, like a firewall',
				description:
					"When a specific rule sits below a general one (say, mail.google.com below google.com), Check rules suggests moving it up and does it with one click. It only moves a rule when no other rule's pages would change hands, and Undo puts everything back.",
			},
		],
	},
	{
		version: '1.6.0',
		features: [
			{
				emoji: '➕',
				title: 'Add a site to an existing rule from the toolbar',
				description:
					"On a page that no rule covers yet, click the Tab Automator icon. Below the new-rule form there is now Or add to an existing rule. Pick the rule, then choose how much of the page to add: the exact site name (mail.google.com), the whole domain (google.com, which also covers docs.google.com), or the full URL (github.com/mikesimone, which covers pages under it but not the rest of github.com). The tab reloads with the rule applied. Rules that don't use Regex yet are switched to Regex and keep matching the same pages.",
			},
			{
				emoji: '🧩',
				title: 'Full rules continue in a new rule',
				description:
					'When adding a site would push a rule past 1,000 characters, Tab Automator starts a new rule right below it, named like "Leaked (2)", with the same tab settings. Later additions go into it until it fills up too.',
			},
			{
				emoji: '📏',
				title: 'Long site-list rules work everywhere',
				description:
					'Regex rules longer than 200 characters were ignored when setting tab titles and icons, and anything over 1,000 characters was ignored completely. Both limits are now 4,000 characters.',
			},
		],
	},
	{
		version: '1.5.0',
		features: [
			{
				emoji: '🪟',
				title: 'Workspaces: move a group of tabs to its own window',
				description:
					"Presenting or doing a demo? Put the tabs you want to show in a tab group, then open Workspaces and choose New window. Your audience sees only those tabs, and all your other tabs stay in your original window, out of sight. You can also move a group to any window you already have open. No clicking around: press Alt+Shift+M on any tab to move its whole group (or just that tab, if it isn't in a group) to a new window.",
			},
			{
				emoji: '💾',
				title: 'Sessions',
				description:
					'Save a window, all your windows, or a single workspace under a name, then bring it back later in a new window or the one you are in. Pinned tabs, groups and their colours come back too. Find it under Sessions.',
			},
			{
				emoji: '🏠',
				title: 'Own window for a rule',
				description:
					'Switch on Own window in a rule and every tab it matches is gathered into one window of its own, so your dashboards, docs or a client project always live together.',
			},
			{
				emoji: '💜',
				title: 'Amethyst theme',
				description:
					'A new default look: pastel purple and pink on a deep amethyst background, with a dusty rose instead of red for warnings. There is a light version too. If you are already using another theme it stays as it is; switch in Settings → Theme.',
			},
			{
				emoji: '↗️',
				title: 'Move to new window from the right-click menu',
				description: 'Right-click any page and choose Move tab or group to new window.',
			},
		],
	},
	{
		version: '1.4.0',
		features: [
			{
				emoji: '🧪',
				title: 'Test a URL',
				description:
					'On the Rules page, open Test a URL and paste an address to see which rule would apply and what it would do. Rules that can never apply, because an earlier rule already catches the same URLs, now show a warning.',
			},
			{
				emoji: '⏸',
				title: 'Pause all rules',
				description:
					'Turn off every rule at once with the Pause all rules switch on the Rules page, or press Alt+Shift+P. The toolbar icon shows ⏸ while paused. It only affects this computer.',
			},
			{
				emoji: '📦',
				title: 'Share rules',
				description:
					'Export rules turns the ones you pick into a file you can send to someone, and Import rules adds a shared file to your list after showing what is inside. Imported rules go after your own, so they never take priority over them.',
			},
			{
				emoji: '🗂️',
				title: 'Dated backup files',
				description:
					'Backups and exports are now named tab_automator_config_{datetime}.json. Auto-backup keeps one file per day, overwrites it as you make changes, and deletes files older than 7 days.',
			},
		],
	},
	{
		version: '1.3.0',
		features: [
			{
				emoji: '🔄',
				title: 'Auto-refresh',
				description:
					"Reload tabs on a timer: every 30 seconds, 1 minute, 5 minutes, 1 hour, 1 day, or a custom interval. Set it in a rule's Auto-refresh section to cover every matching tab, or right-click any page and choose Auto-refresh this tab. It never reloads the tab you're looking at unless you ask it to, and it waits while a tab plays audio, while you've typed something into the page, or while you're offline. Tabs that auto-refresh show ↻ on the toolbar icon.",
			},
			{
				emoji: '⏸',
				title: 'Pause auto-refresh on one tab',
				description:
					'Right-click a page, then Auto-refresh this tab, then Pause on this tab. It stays paused until you resume it or close the tab, even if a rule covers it.',
			},
			{
				emoji: '✨',
				title: "What's new",
				description: 'This page. It lists what changed in each version.',
			},
		],
	},
	{
		version: '1.2.0',
		features: [
			{
				emoji: '💾',
				title: 'Auto-backup',
				description:
					'Settings → Auto-Backup on Every Change saves a copy of your whole configuration to your Downloads folder whenever you change something.',
			},
			{
				emoji: '☁️',
				title: 'Sync across devices',
				description:
					'Settings → Sync Across Devices keeps your rules and groups the same on every computer signed in to your browser account.',
			},
		],
	},
];

const SEEN_VERSION_KEY = 'whats_new_seen_version';

export async function _hasUnseenWhatsNew(): Promise<boolean> {
	try {
		const result = await chrome.storage.local.get(SEEN_VERSION_KEY);
		return result[SEEN_VERSION_KEY] !== RELEASES[0].version;
	} catch {
		return false;
	}
}

export async function _markWhatsNewSeen(): Promise<void> {
	try {
		await chrome.storage.local.set({ [SEEN_VERSION_KEY]: RELEASES[0].version });
	} catch {
		// Not being able to remember this only means the "new!" badge shows again.
	}
}

export const WHATS_NEW_HASH = '#whats-new';

/**
 * After an update, open the Options page on What's new, once per release
 * that has notes. Silent updates with no new notes don't open anything.
 */
export async function _openWhatsNewAfterUpdate(previousVersion: string | undefined): Promise<void> {
	const latest = RELEASES[0].version;

	if (previousVersion === latest || !(await _hasUnseenWhatsNew())) {
		return;
	}

	await chrome.tabs.create({
		url: chrome.runtime.getURL(`src/options.html${WHATS_NEW_HASH}`),
	});
}
