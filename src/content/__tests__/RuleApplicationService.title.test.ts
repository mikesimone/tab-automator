import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RuleApplicationService } from '../RuleApplicationService';
import { TitleService } from '../TitleService';
import { RegexService } from '../RegexService';
import { IconService } from '../IconService';
import type { Rule } from '../../common/types';

const flush = () => new Promise((r) => setTimeout(r, 0));

function makeRule(title: string): Rule {
	return {
		name: 't',
		is_enabled: true,
		detection: 'CONTAINS',
		url_fragment: '',
		tab: { title },
	} as unknown as Rule;
}

describe('RuleApplicationService title rules', () => {
	let service: RuleApplicationService;

	beforeEach(() => {
		document.head.innerHTML = '<title>Claude Code</title>';
		document.body.innerHTML = '<h1>Fix the export button</h1>';
		service = new RuleApplicationService(new TitleService(new RegexService()), new IconService());
	});

	afterEach(() => {
		(service as any).stopTitleObservers();
		vi.useRealTimers();
	});

	it('applies the rule title', async () => {
		await service.applyRule(makeRule('Work: {title}'));
		expect(document.title).toBe('Work: Claude Code');
	});

	it('keeps the rule when the page swaps in a new <title> element', async () => {
		await service.applyRule(makeRule('Work: {title}'));
		document.querySelector('title')!.remove();
		const t = document.createElement('title');
		t.textContent = 'Claude Code';
		document.head.appendChild(t);
		await flush();
		expect(document.title).toBe('Work: Claude Code');
	});

	it('keeps the rule when the page sets document.title', async () => {
		await service.applyRule(makeRule('Work: {title}'));
		document.title = 'New chat';
		await flush();
		expect(document.title).toBe('Work: New chat');
	});

	it('follows page text used by a {selector} title', async () => {
		vi.useFakeTimers();
		await service.applyRule(makeRule('{h1}'));
		expect(document.title).toBe('Fix the export button');
		document.querySelector('h1')!.textContent = 'Upgrade build tools';
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(400);
		expect(document.title).toBe('Upgrade build tools');
	});

	it('does not loop forever against a page that keeps resetting its title', async () => {
		vi.useFakeTimers();
		await service.applyRule(makeRule('Mine'));
		let resets = 0;
		const fighter = new MutationObserver(() => {
			if (document.title !== 'Theirs' && resets < 1000) {
				resets++;
				document.title = 'Theirs';
			}
		});
		fighter.observe(document.head, { childList: true, characterData: true, subtree: true });
		document.title = 'Theirs';
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(0);
		for (let i = 0; i < 50; i++) await Promise.resolve();
		expect(resets).toBeLessThanOrEqual(25);
		fighter.disconnect();
	});
});
