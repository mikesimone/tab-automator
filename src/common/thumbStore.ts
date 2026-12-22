/**
 * Small pictures of pages, for Tab Hive. They are kept in IndexedDB rather than chrome.storage
 * because it stores images as they are and one at a time. They never leave this device: they are
 * not part of the rules config, so sync, backups and exports don't include them.
 *
 * Two kinds of key:
 *   tab:<tab id>    latest picture of an open tab, kept in case Tab Hive closes it later
 *   hive:<entry id> picture of a tab that is in Tab Hive
 */
export type Thumb = { url: string; image: Blob };
type ThumbKind = 'tab' | 'hive';

const DB_NAME = 'tab_automator_thumbs';
const STORE = 'thumbs';

export const _tabThumbKey = (tabId: number) => `tab:${tabId}`;
export const _hiveThumbKey = (entryId: string) => `hive:${entryId}`;

let opening: Promise<IDBDatabase> | undefined;

function _open(): Promise<IDBDatabase> {
	opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => {
			request.result.onclose = () => (opening = undefined);
			resolve(request.result);
		};
		request.onerror = () => {
			opening = undefined;
			reject(request.error);
		};
	});

	return opening;
}

async function _run<T>(
	mode: IDBTransactionMode,
	work: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
	const db = await _open();

	return new Promise((resolve, reject) => {
		const transaction = db.transaction(STORE, mode);
		const request = work(transaction.objectStore(STORE));
		transaction.oncomplete = () => resolve(request ? request.result : undefined);
		transaction.onerror = () => reject(transaction.error);
		transaction.onabort = () => reject(transaction.error);
	});
}

const _rangeOf = (kind: ThumbKind) => IDBKeyRange.bound(`${kind}:`, `${kind}:\uffff`);

export async function _getThumb(key: string): Promise<Thumb | undefined> {
	return _run<Thumb>('readonly', (store) => store.get(key));
}

export async function _putThumb(key: string, thumb: Thumb): Promise<void> {
	await _run('readwrite', (store) => {
		store.put(thumb, key);
	});
}

export async function _deleteThumbs(keys: string[]): Promise<void> {
	await _run('readwrite', (store) => {
		for (const key of keys) store.delete(key);
	});
}

export async function _clearThumbs(kind: ThumbKind): Promise<void> {
	await _run('readwrite', (store) => {
		store.delete(_rangeOf(kind));
	});
}
