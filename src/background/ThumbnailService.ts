import { _clearThumbs, _deleteThumbs, _putThumb, _tabThumbKey } from '../common/thumbStore';

const WIDTH = 400;
const MAX_HEIGHT = 250;
const QUALITY = 0.7;
// Gives a page that was just opened or switched to a moment to draw.
const SETTLE_MS = 1000;
// Chrome allows two captures a second.
const CAPTURE_GAP_MS = 550;
// Closing a tab waits for its picture, so never wait long.
const CAPTURE_TIMEOUT_MS = 2000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Shrinks a full-size screenshot to a small picture of the top of the page. */
async function shrink(dataUrl: string): Promise<Blob> {
	const full = await createImageBitmap(await (await fetch(dataUrl)).blob());
	const scale = WIDTH / full.width;
	const height = Math.min(MAX_HEIGHT, Math.max(1, Math.round(full.height * scale)));
	const canvas = new OffscreenCanvas(WIDTH, height);
	const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
	context.imageSmoothingQuality = 'high';
	context.drawImage(full, 0, 0, full.width, height / scale, 0, 0, WIDTH, height);
	full.close();

	return canvas.convertToBlob({ type: 'image/webp', quality: QUALITY });
}

/**
 * Takes small pictures of pages for Tab Hive.
 *
 * Chrome can only take a picture of the tab showing in a window, and Tab Hive only auto-closes tabs
 * that aren't showing. So the picture has to be taken while the person is on the page and kept until
 * the tab is closed. Only the latest picture of each open tab is kept.
 */
export class ThumbnailService {
	private queue: Promise<unknown> = Promise.resolve();
	private settling = new Map<number, ReturnType<typeof setTimeout>>();

	/** Calls back with the tab showing in a window once its page has settled. */
	whenSettled(windowId: number, callback: (tab: chrome.tabs.Tab) => Promise<void>): void {
		clearTimeout(this.settling.get(windowId));
		this.settling.set(
			windowId,
			setTimeout(async () => {
				this.settling.delete(windowId);
				try {
					const [tab] = await chrome.tabs.query({ active: true, windowId });
					if (tab) await callback(tab);
				} catch (error) {
					console.log('[Tab Automator] Could not take a page picture:', error);
				}
			}, SETTLE_MS)
		);
	}

	/**
	 * Takes a picture of a tab now, if it is the one showing in its window. Does nothing when Chrome
	 * won't allow it (browser pages, minimized windows); a missing picture is never an error.
	 */
	async capture(tab: chrome.tabs.Tab): Promise<void> {
		if (tab.incognito || !tab.active) return;

		const run = this.queue.then(() => this.captureNow(tab));
		this.queue = run.then(() => sleep(CAPTURE_GAP_MS));
		await run;
	}

	private async captureNow(tab: chrome.tabs.Tab): Promise<void> {
		if (!tab.id || !tab.url) return;

		try {
			if (!(await this.isShowing(tab))) return;
			const shot = await Promise.race([
				chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 90 }),
				sleep(CAPTURE_TIMEOUT_MS).then(() => undefined),
			]);
			if (!shot) return;
			// The person may have switched tabs meanwhile, and then this is another page's picture.
			if (!(await this.isShowing(tab))) return;
			await _putThumb(_tabThumbKey(tab.id), { url: tab.url, image: await shrink(shot) });
		} catch (error) {
			console.log('[Tab Automator] Could not take a page picture:', error);
		}
	}

	private async isShowing(tab: chrome.tabs.Tab): Promise<boolean> {
		const now = await chrome.tabs.get(tab.id as number);
		return now.active && now.windowId === tab.windowId && now.url === tab.url;
	}

	/** Forgets the picture of an open tab. */
	async forget(tabId: number): Promise<void> {
		await _deleteThumbs([_tabThumbKey(tabId)]).catch(() => {});
	}

	/** Forgets the pictures of all open tabs. Pictures of tabs already in Tab Hive stay. */
	async forgetAll(): Promise<void> {
		await _clearThumbs('tab').catch(() => {});
	}
}
