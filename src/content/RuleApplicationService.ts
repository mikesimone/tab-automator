import type { Rule } from '../common/types';
import { TitleService } from './TitleService';
import { IconService } from './IconService';

/**
 * Service responsible for applying rules to the current tab
 * Orchestrates title, icon, and other rule modifications
 */
export class RuleApplicationService {
	private titleService: TitleService;
	private iconService: IconService;
	private titleObservers: MutationObserver[] = [];
	private titleCleanups: Array<() => void> = [];
	private iconObserver: MutationObserver | null = null;

	constructor(titleService: TitleService, iconService: IconService) {
		this.titleService = titleService;
		this.iconService = iconService;
	}

	/**
	 * Applies a rule to the current page
	 * @param rule - The rule to apply
	 * @param updateTitle - Whether to update the title (default: true)
	 */
	async applyRule(rule: Rule, updateTitle: boolean = true): Promise<void> {
		if (!rule) {
			return;
		}

		if (rule.is_enabled === undefined) {
			rule.is_enabled = true;
		}

		if (rule.is_enabled === false) {
			return;
		}

		// Handle title modification with MutationObserver
		if (rule.tab.title && updateTitle) {
			this.applyTitleRule(rule);
		}

		// Pinning, muting handled through Chrome Runtime messages
		if (rule.tab.pinned) {
			await chrome.runtime.sendMessage({ action: 'setPinned' });
		}

		if (rule.tab.muted) {
			await chrome.runtime.sendMessage({ action: 'setMuted' });
		}

		// Favicon handling with MutationObserver
		if (rule.tab.icon && updateTitle) {
			this.applyIconRule(rule);
		}

		// Protection handling
		if (rule.tab.protected) {
			await chrome.runtime.sendMessage({
				action: 'setProtected',
			});
		}

		// Note: unique tab handling is now done in background.ts for faster duplicate closing
		// No need to send message here as it's already handled during tab.onUpdated

		// Tab grouping is now handled directly in background.ts to avoid race conditions
		// No need to send a message here anymore
	}

	/**
	 * Applies a title rule and keeps it applied while the page changes its own title.
	 *
	 * Watches all of <head>, not just the <title> element that exists right now: single-page
	 * apps (claude.ai, for one) swap in a brand-new <title> element, and an observer on the old
	 * one never fires again, so the page's title would win. When the rule reads text from the
	 * page ({selector}), the page body is watched too, so the tab follows that text as it changes.
	 * @param rule - The rule containing title configuration
	 */
	private applyTitleRule(rule: Rule): void {
		let originalTitleElement = document.querySelector('meta[name="original-tab-modifier-title"]');

		if (!originalTitleElement) {
			originalTitleElement = document.createElement('meta');
			originalTitleElement.setAttribute('name', 'original-tab-modifier-title');
			originalTitleElement.setAttribute('content', document.title);
			(document.head || document.documentElement).appendChild(originalTitleElement);
		}
		const originalMeta = originalTitleElement;

		// CRITICAL FIX: Disconnect old observers before creating new ones
		// This prevents memory leaks and infinite loops on SPAs
		this.stopTitleObservers();

		const normalize = (t: string) => t.replace(/\s+/g, ' ').trim();
		let lastApplied = '';
		const apply = () => {
			const originalTitle = originalMeta.getAttribute('content') || document.title;
			const next = this.titleService.processTitle(location.href, originalTitle, rule);
			if (document.title !== normalize(next)) document.title = next;
			// Read it back: the browser collapses whitespace, and that is what later checks see.
			lastApplied = document.title;
		};
		apply();

		// A page that resets its title every time we change it would ping-pong forever.
		// After 20 rewrites in one second, wait a second before the next one.
		let windowStart = 0;
		let rewrites = 0;
		let deferred: ReturnType<typeof setTimeout> | null = null;
		const reapply = () => {
			const now = Date.now();
			if (now - windowStart > 1000) {
				windowStart = now;
				rewrites = 0;
			}
			if (++rewrites <= 20) {
				apply();
			} else if (!deferred) {
				deferred = setTimeout(() => {
					deferred = null;
					apply();
				}, 1000);
			}
		};

		const onHeadChange = () => {
			const current = document.title;
			if (current === lastApplied) return; // our own write, or nothing changed
			// The page set a new title of its own: remember it as the original, then re-apply.
			originalMeta.setAttribute('content', current);
			reapply();
		};

		const headObserver = new MutationObserver(onHeadChange);
		headObserver.observe(document.head || document.documentElement, {
			childList: true,
			characterData: true,
			subtree: true,
		});
		this.titleObservers.push(headObserver);
		this.titleCleanups.push(() => deferred && clearTimeout(deferred));

		if (this.usesPageText(rule.tab.title) && document.body) {
			let pending: ReturnType<typeof setTimeout> | null = null;
			const bodyObserver = new MutationObserver(() => {
				if (pending) return;
				pending = setTimeout(() => {
					pending = null;
					const originalTitle = originalMeta.getAttribute('content') || document.title;
					if (
						normalize(this.titleService.processTitle(location.href, originalTitle, rule)) !==
						document.title
					) {
						reapply();
					}
				}, 300);
			});
			bodyObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
			this.titleObservers.push(bodyObserver);
			this.titleCleanups.push(() => pending && clearTimeout(pending));
		}
	}

	/** True when a title template reads text from the page, e.g. {h1} or {.chat-name}. */
	private usesPageText(template: string): boolean {
		return (template.match(/\{([^}]+)}/g) || []).some((m) => m !== '{title}');
	}

	private stopTitleObservers(): void {
		this.titleObservers.forEach((o) => o.disconnect());
		this.titleObservers = [];
		this.titleCleanups.forEach((c) => c());
		this.titleCleanups = [];
	}

	/**
	 * Applies icon rule with MutationObserver for dynamic icon changes
	 * @param rule - The rule containing icon configuration
	 */
	private applyIconRule(rule: Rule): void {
		if (!rule.tab.icon) return;

		const iconUrl = rule.tab.icon;
		this.iconService.processIcon(iconUrl);

		// CRITICAL FIX: Disconnect old observer before creating a new one
		// This prevents memory leaks and infinite loops on SPAs
		if (this.iconObserver) {
			this.iconObserver.disconnect();
			this.iconObserver = null;
		}

		let iconChangedByMe = false;

		// Store the observer as an instance variable to reuse/disconnect later
		this.iconObserver = new MutationObserver((mutations) => {
			if (!iconChangedByMe) {
				mutations.forEach((mutation) => {
					if ((mutation.target as any).type === 'image/x-icon') {
						this.iconService.processIcon(iconUrl);
						iconChangedByMe = true;
					} else if (mutation.addedNodes.length) {
						mutation.addedNodes.forEach((node) => {
							if ((node as any).type === 'image/x-icon') {
								this.iconService.processIcon(iconUrl);
								iconChangedByMe = true;
							}
						});
					} else if (mutation.removedNodes.length) {
						mutation.removedNodes.forEach((node) => {
							if ((node as any).type === 'image/x-icon') {
								this.iconService.processIcon(iconUrl);
								iconChangedByMe = true;
							}
						});
					}
				});
			} else {
				iconChangedByMe = false;
			}
		});

		this.iconObserver.observe(document.head, {
			attributes: true,
			childList: true,
			characterData: true,
			subtree: true,
			attributeOldValue: true,
			characterDataOldValue: true,
		});
	}
}
