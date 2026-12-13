// Screenshots of every page, panel and dialog of the extension, in several themes, for comparing
// the UI before and after a dependency upgrade (Tailwind, DaisyUI and the like). Run it once on the
// old build and once on the new one with different SHOT_OUT folders, then compare the folders with
// scripts/docs-images/ui-diff.py. Needs a display (xvfb-run) but no internet: the sample sites are
// served locally on port 80.
//
//   npm run build && SHOT_OUT=/tmp/ui-before xvfb-run -a node scripts/docs-images/ui-compare.mjs
//
// THEMES (comma list) picks the themes; the default covers Mike's two Amethyst themes, Honey and
// one built-in DaisyUI theme.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const EXT = process.env.TA_DIST || new URL('../../dist', import.meta.url).pathname;
const OUT = process.env.SHOT_OUT || '/tmp/ta-ui-compare';
const CHROME = process.env.TA_CHROME || undefined;
const TMP = process.env.TA_TMP || '/tmp/ta-docs-images';
const THEMES = (process.env.THEMES || 'amethyst,amethyst-light,tabee,dim').split(',');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TITLES = {
	'app.example.net/overview': 'Acme Dashboard · Overview',
	'mail.example.com/inbox': 'Inbox (3) · Acme Mail',
	'news.example.org/world': 'World news · Example News',
	'recipes.example.com/soup': 'Tomato soup · Recipes',
};
const server = http.createServer((req, res) => {
	const key = `${(req.headers.host || '').split(':')[0]}${req.url}`;
	res.setHeader('content-type', 'text/html');
	res.end(
		`<!doctype html><title>${TITLES[key] ?? key}</title><body style="font:16px sans-serif;padding:2em">${TITLES[key] ?? key}</body>`
	);
});
await new Promise((r) => server.listen(80, '127.0.0.1', r));
const site = (hostPath) => `http://${hostPath}`;

const mkRule = (id, name, detection, fragment, tab = {}, enabled = true) => ({
	id,
	name,
	detection,
	url_fragment: fragment,
	is_enabled: enabled,
	tab: {
		title: '',
		icon: null,
		muted: false,
		pinned: false,
		protected: false,
		unique: false,
		group_id: null,
		title_matcher: null,
		url_matcher: null,
		dedicated_window: false,
		...tab,
	},
});
const rules = [
	mkRule('r1', 'Acme Mail', 'CONTAINS', 'mail.example.com', {
		title: '📬 {title}',
		pinned: true,
		unique: true,
	}),
	mkRule('r2', 'Acme Dashboard', 'CONTAINS', 'app.example.net', {
		title: '[WORK] {title}',
		group_id: 'g1',
		auto_refresh: {
			enabled: true,
			interval_seconds: 300,
			only_when_tab_inactive: true,
			only_when_window_unfocused: false,
			skip_if_playing_audio: true,
			skip_if_editing: true,
			bypass_cache: false,
		},
	}),
	mkRule('r3', 'News sites', 'REGEX', 'news\\.example\\.org|bbc\\.com|cnn\\.com', {
		title: '📰 {title}',
		group_id: 'g2',
		muted: true,
	}),
	mkRule('r4', 'All example.com', 'CONTAINS', 'example.com', { title: '[EX] {title}' }, false),
	mkRule('r5', 'News again', 'CONTAINS', 'news.example.org', { title: 'News' }),
];
const configFor = (theme, withRules = true) => ({
	rules: withRules ? rules : [],
	groups: withRules
		? [
				{ id: 'g1', title: 'Work', color: 'purple', collapsed: false },
				{ id: 'g2', title: 'Reading', color: 'cyan', collapsed: false },
			]
		: [],
	settings: {
		enable_new_version_notification: false,
		theme,
		lightweight_mode_enabled: true,
		lightweight_mode_patterns: [{ id: 'l1', pattern: 'maps.google.com', type: 'domain', enabled: true }],
		lightweight_mode_apply_to_rules: true,
		lightweight_mode_apply_to_tab_hive: true,
		auto_close_enabled: true,
		auto_close_timeout: 120,
		tab_hive_reject_list: ['mail.example.com'],
		debug_mode: false,
		auto_backup_enabled: true,
		sync_enabled: false,
	},
});
const closedTabs = [
	['Tomato soup · Recipes', 'https://recipes.example.com/soup', 12],
	['Quarterly Reports · Acme', 'https://app.example.net/reports', 130],
].map(([title, url, minutesAgo], i) => ({
	id: `c${i}`,
	title,
	url,
	urlHash: `h${i}`,
	closedAt: Date.now() - minutesAgo * 60000,
}));
const sessions = [
	{
		id: 's1',
		name: 'Monday research',
		createdAt: 1765584000000,
		windows: [
			{
				tabs: [
					{ title: 'Inbox (3) · Acme Mail', url: 'http://mail.example.com/inbox', pinned: true },
					{ title: 'World news', url: 'http://news.example.org/world' },
				],
			},
		],
	},
];

// With DUMP_STYLES=1, each screenshot also gets a .styles.json with the computed style of every
// visible element, keyed by its DOM path, so ui-diff.py can name the CSS properties that changed.
function dumpStyles() {
	const PROPS = [
		'display', 'width', 'height', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
		'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'font-size', 'line-height',
		'font-weight', 'color', 'background-color', 'border-top-width', 'border-bottom-width',
		'border-left-width', 'border-top-color', 'border-radius', 'gap', 'white-space', 'opacity',
		'box-shadow', 'outline-style', 'text-decoration-line', 'cursor', 'background-image',
		'font-family', 'letter-spacing', 'font-variation-settings', 'font-feature-settings',
		'-webkit-font-smoothing', 'text-rendering', 'font-synthesis-weight', 'vertical-align', 'flex-shrink',
		'flex-wrap', 'text-wrap-mode', 'min-height', 'min-width', 'max-width', 'align-items', 'justify-content',
		'position', 'top', 'left', 'overflow-x', 'overflow-y', 'text-align', 'flex-direction', 'flex-grow',
		'align-self', 'justify-self', 'transform', 'translate', 'z-index', 'visibility', 'order', 'aspect-ratio',
		'grid-template-columns', 'text-transform', 'text-decoration-color', 'outline-width', 'outline-offset',
	];
	// Colors come back as rgb(), oklch() or color-mix() depending on the CSS that set them; paint
	// each one to a pixel so the same color always reads the same.
	const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	const norm = (c) => {
		if (!c || c === 'none' || c.includes('gradient') || c.includes('url(')) return c;
		cv.clearRect(0, 0, 1, 1);
		cv.fillStyle = '#000';
		cv.fillStyle = c;
		cv.fillRect(0, 0, 1, 1);
		return cv.getImageData(0, 0, 1, 1).data.join(',');
	};
	const COLORS = new Set(['color', 'background-color', 'border-top-color']);
	const out = {};
	const walk = (el, key) => {
		const r = el.getBoundingClientRect();
		if (r.width && r.height) {
			const cs = getComputedStyle(el);
			const o = { cls: el.getAttribute('class') || '' };
			for (const p of PROPS) o[p] = COLORS.has(p) ? norm(cs.getPropertyValue(p)) : cs.getPropertyValue(p);
			out[key] = o;
		}
		[...el.children].forEach((c, i) => walk(c, `${key}>${c.tagName.toLowerCase()}:${i}`));
	};
	walk(document.body, 'body');
	return out;
}

async function run(theme) {
	const dir = path.join(OUT, theme);
	fs.mkdirSync(dir, { recursive: true });
	const userDataDir = fs.mkdtempSync(path.join(TMP, 'profileC-'));
	const ctx = await chromium.launchPersistentContext(userDataDir, {
		executablePath: CHROME,
		headless: false,
		args: [
			`--disable-extensions-except=${EXT}`,
			`--load-extension=${EXT}`,
			'--host-resolver-rules=MAP *.example.com 127.0.0.1, MAP *.example.net 127.0.0.1, MAP *.example.org 127.0.0.1',
			'--force-device-scale-factor=1',
			'--no-first-run',
			'--lang=en-US',
			'--disable-features=OverlayScrollbar',
		],
		viewport: { width: 1280, height: 800 },
	});
	const save = async (page, name, opts = {}) => {
		await page.mouse.move(1, 1);
		await sleep(400);
		await page.screenshot({ path: path.join(dir, `${name}.png`), animations: 'disabled', ...opts });
		if (process.env.DUMP_STYLES) {
			const styles = await page.evaluate(dumpStyles);
			fs.writeFileSync(path.join(dir, `${name}.styles.json`), JSON.stringify(styles));
		}
		console.log(theme, name);
	};
	// The options page scrolls inside .drawer-content; grow the window so the whole pane is shown.
	const saveFull = async (page, name, width = 1280) => {
		const h = await page.evaluate(() => {
			const c = document.querySelector('.drawer-content');
			const inner = c ? c.scrollHeight : 0;
			const modal = document.querySelector('dialog[open] .modal-box');
			return Math.max(800, inner, modal ? modal.scrollHeight + 120 : 0);
		});
		await page.setViewportSize({ width, height: Math.min(h, 6000) });
		await sleep(600);
		await save(page, name);
		await page.setViewportSize({ width, height: 800 });
		await sleep(300);
	};
	try {
		let [sw] = ctx.serviceWorkers();
		if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
		const extId = sw.url().split('/')[2];
		const seed = (cfg) =>
			sw.evaluate(
				async ([c, closed, sess]) => {
					await chrome.storage.local.remove('tab_modifier_compressed');
					await chrome.storage.local.set({ tab_modifier: c, closed_tabs: closed, sessions: sess });
				},
				[cfg, closedTabs, sessions]
			);
		await seed(configFor(theme));
		await sleep(800);

		// ---------- Side panel ----------
		const target = await ctx.newPage();
		await target.goto(site('recipes.example.com/soup'));
		await target.bringToFront();
		await sleep(500);
		await sw.evaluate(async (url) => {
			await chrome.windows.create({ url, focused: false, width: 420, height: 900 });
		}, `chrome-extension://${extId}/src/sidepanel.html`);
		let panel;
		for (let i = 0; i < 40 && !panel; i++) {
			panel = ctx.pages().find((p) => p.url().includes('sidepanel.html'));
			await sleep(250);
		}
		await panel.setViewportSize({ width: 400, height: 1100 });
		await sleep(1200);
		await panel.reload();
		await sleep(1500);
		await save(panel, 'panel-new-rule');
		await panel.fill('input[placeholder="e.g. Pinned GMail"]', 'Recipes');
		await panel.fill('input[placeholder="e.g mail.google.com"]', 'recipes.example.com');
		await panel.fill('input[placeholder="e.g. Hey {title}"]', '🍲 {title}');
		await sleep(400);
		await save(panel, 'panel-new-rule-filled');
		await panel.reload();
		await sleep(1500);
		await panel.locator('select').last().selectOption('r3');
		await panel.getByLabel('Whole domain').check();
		await sleep(300);
		await save(panel, 'panel-add-to-existing');

		await target.goto(site('mail.example.com/inbox'));
		await target.bringToFront();
		await sleep(2000);
		await save(panel, 'panel-edit-rule');
		await panel.getByText('Tab Hive').first().click();
		await sleep(1000);
		await save(panel, 'panel-tab-hive');
		await panel.close();

		// ---------- Options page ----------
		const page = await ctx.newPage();
		await page.goto(`chrome-extension://${extId}/src/options.html`);
		await page.waitForSelector('text=Acme Dashboard');
		const nav = async (label) => {
			await page.locator('.drawer-side').locator(`text=${label}`).first().click();
			await sleep(700);
		};
		await nav('Rules');
		await save(page, 'options-rules');
		const check = page.locator('.collapse:has(.collapse-title:has-text("Check rules"))');
		await check.locator('input[type=checkbox]').first().check();
		await sleep(800);
		await saveFull(page, 'options-rules-check');
		await check.locator('input[type=checkbox]').first().uncheck();
		const tester = page.locator('.collapse:has(.collapse-title:has-text("Test"))');
		if (await tester.count()) {
			await tester.locator('input[type=checkbox]').first().check();
			await page
				.fill('input[placeholder="https://example.com/some/page"]', 'http://news.example.org/world')
				.catch(() => {});
			await sleep(800);
			await saveFull(page, 'options-rules-tester');
			await tester.locator('input[type=checkbox]').first().uncheck();
		}
		await page.locator('tr:has-text("Acme Dashboard") td').nth(2).click();
		await page.waitForSelector('dialog[open]');
		await page
			.locator('dialog[open] summary:has-text("Advanced")')
			.click()
			.catch(() => {});
		await sleep(800);
		await saveFull(page, 'rule-editor-edit');
		await page.keyboard.press('Escape');
		await sleep(500);
		await page.locator('.navbar-end a.btn-primary').first().click();
		await page.waitForSelector('dialog[open]');
		await sleep(800);
		await saveFull(page, 'rule-editor-new');
		await page.keyboard.press('Escape');
		await sleep(500);
		await page.getByRole('button', { name: 'Export rules' }).click();
		await sleep(800);
		await saveFull(page, 'rule-pack-export');
		await page.keyboard.press('Escape');
		await sleep(500);
		await page.getByRole('button', { name: 'Import rules' }).click();
		await sleep(800);
		await saveFull(page, 'rule-pack-import');
		await page.keyboard.press('Escape');
		await sleep(500);

		await nav('Groups');
		await save(page, 'options-groups');
		await page.locator('tr:has-text("Work") td').first().click();
		await sleep(800);
		await save(page, 'group-editor');
		await page.keyboard.press('Escape');
		await sleep(500);

		for (const [label, name] of [
			['Workspaces', 'options-workspaces'],
			['Sessions', 'options-sessions'],
			['Tab Hive', 'options-tab-hive'],
			['Settings', 'options-settings'],
			['Help', 'options-help'],
			["What's new", 'options-whats-new'],
		]) {
			await nav(label);
			await saveFull(page, name);
		}
		await nav('Tab Hive');
		await page
			.getByText('Settings & Reject List')
			.first()
			.click()
			.catch(() => {});
		await sleep(600);
		await saveFull(page, 'options-tab-hive-settings');

		// Narrow window: the menu turns into a drawer.
		await nav('Rules');
		await page.setViewportSize({ width: 800, height: 700 });
		await sleep(600);
		await save(page, 'options-rules-narrow');
		await page.locator('label.drawer-button').click();
		await sleep(700);
		await save(page, 'options-drawer-open');
		await page.setViewportSize({ width: 1280, height: 800 });

		// Empty states.
		await seed(configFor(theme, false));
		await page.reload();
		await sleep(1500);
		await nav('Rules');
		await saveFull(page, 'options-rules-empty');
		await nav('Groups');
		await saveFull(page, 'options-groups-empty');
	} finally {
		await ctx.close();
	}
}

try {
	for (const theme of THEMES) await run(theme);
} finally {
	server.close();
}
