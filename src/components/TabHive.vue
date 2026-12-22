<template>
	<div>
		<div v-if="closedTabs.length > 0" class="flex flex-wrap items-center justify-end gap-2 mb-2">
			<div class="flex-1 basis-60 relative">
				<input
					v-model="searchQuery"
					type="text"
					placeholder="🔍 Search tabs..."
					class="input input-sm w-full pr-8"
				/>
				<button
					v-if="searchQuery"
					class="btn btn-xs btn-ghost btn-circle absolute right-1 top-1/2 -translate-y-1/2"
					title="Clear search"
					@click="searchQuery = ''"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-4 w-4"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M6 18L18 6M6 6l12 12"
						/>
					</svg>
				</button>
			</div>
			<select
				v-model="sortBy"
				class="select select-sm w-auto flex-shrink-0"
				aria-label="Sort tabs by"
				title="Sort tabs by"
			>
				<option value="group">By tab group</option>
				<option value="website">By website</option>
			</select>
			<button class="btn btn-xs btn-ghost flex-shrink-0" title="Clear all" @click="clearAllTabs">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
					/>
				</svg>
				Clear All
			</button>
		</div>

		<div v-if="loading" class="flex justify-center items-center h-full">
			<span class="loading loading-spinner loading-lg"></span>
		</div>

		<div
			v-else-if="closedTabs.length === 0"
			class="flex flex-col items-center justify-center h-full text-center opacity-60"
		>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				class="h-16 w-16 mb-4"
				fill="none"
				viewBox="0 0 24 24"
				stroke="currentColor"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
				/>
			</svg>
			<p class="text-lg font-semibold">The Hive is empty</p>
			<p class="text-sm mt-2">Tabs closed automatically will appear here</p>
		</div>

		<p v-else-if="sections.length === 0" class="text-sm text-center opacity-60 py-8">
			No tabs match your search
		</p>

		<div v-else class="space-y-4">
			<div v-for="section in sections" :key="section.key" class="space-y-2">
				<div class="sticky top-0 bg-base-100 z-10 py-2">
					<h3 class="font-semibold text-sm flex items-center gap-2">
						<span
							v-if="section.color"
							class="h-3 w-3 rounded-full flex-shrink-0"
							:style="{ backgroundColor: _chromeGroupColor(section.color) }"
						/>
						<span class="truncate opacity-70" :title="section.title">{{ section.title }}</span>
						<span class="badge badge-accent badge-sm">{{ section.tabs.length }}</span>
					</h3>
				</div>

				<div
					v-for="tab in section.tabs"
					:key="tab.id"
					class="hive-card card bg-base-200 shadow-xs hover:shadow-md transition-shadow"
				>
					<div class="card-body p-3">
						<div class="flex items-start gap-3">
							<HiveThumbnail :tab-id="tab.id" :closed-at="tab.closedAt" />

							<div class="flex-1 min-w-0">
								<div class="flex items-center gap-1.5">
									<img
										v-if="tab.favIconUrl"
										:src="tab.favIconUrl"
										alt=""
										class="h-4 w-4 flex-shrink-0 object-contain"
										@error="onImageError"
									/>
									<h3 class="flex-1 font-semibold text-sm truncate" :title="tab.title">
										{{ tab.title }}
									</h3>
									<button
										class="btn btn-xs btn-ghost btn-square flex-shrink-0"
										title="Remove from list"
										@click="deleteTab(tab.id)"
									>
										<svg
											xmlns="http://www.w3.org/2000/svg"
											class="h-4 w-4"
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												stroke-width="2"
												d="M6 18L18 6M6 6l12 12"
											/>
										</svg>
									</button>
								</div>
								<p class="text-xs opacity-70 truncate" :title="tab.url">
									{{ tab.url }}
								</p>
								<div class="flex items-center justify-between gap-2 mt-1">
									<p class="text-xs opacity-50 truncate">
										{{ formatTime(tab.closedAt) }}
									</p>
									<button
										class="btn btn-xs btn-neutral flex items-center flex-shrink-0"
										title="Restore tab"
										@click="restoreTab(tab.id)"
									>
										<svg
											xmlns="http://www.w3.org/2000/svg"
											fill="none"
											viewBox="0 0 24 24"
											stroke-width="1.5"
											stroke="currentColor"
											class="size-4"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m6.75 12-3-3m0 0-3 3m3-3v6m-1.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
											/>
										</svg>
										Restore
									</button>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { _chromeGroupColor } from '../common/helpers';
import {
	_clearClosedTabs,
	_loadClosedTabs,
	_removeClosedTab,
	_searchClosedTabs,
	_sectionsByGroup,
	_sectionsByWebsite,
	CLOSED_TABS_KEY,
	type HiveSort,
} from '../common/tabHive';
import type { ClosedTab } from '../common/types';
import HiveThumbnail from './HiveThumbnail.vue';

const SORT_KEY = 'tab_hive_sort';

const closedTabs = shallowRef<ClosedTab[]>([]);
const loading = ref(true);
const searchQuery = ref('');
const sortBy = ref<HiveSort>(localStorage.getItem(SORT_KEY) === 'website' ? 'website' : 'group');

watch(sortBy, (value) => localStorage.setItem(SORT_KEY, value));

const sections = computed(() => {
	const tabs = _searchClosedTabs(closedTabs.value, searchQuery.value);
	return sortBy.value === 'website' ? _sectionsByWebsite(tabs) : _sectionsByGroup(tabs);
});

async function loadClosedTabs() {
	try {
		closedTabs.value = await _loadClosedTabs();
	} catch (error) {
		console.error('Failed to load closed tabs:', error);
	} finally {
		loading.value = false;
	}
}

// The list reloads by itself after each of these, through the storage listener below.
async function restoreTab(tabId: string) {
	try {
		await chrome.runtime.sendMessage({ action: 'restoreClosedTab', tabId });
	} catch (error) {
		console.error('Failed to restore tab:', error);
	}
}

async function deleteTab(tabId: string) {
	try {
		await _removeClosedTab(tabId);
	} catch (error) {
		console.error('Failed to delete tab:', error);
	}
}

async function clearAllTabs() {
	if (!confirm('Are you sure you want to clear all closed tabs?')) {
		return;
	}

	try {
		await _clearClosedTabs();
	} catch (error) {
		console.error('Failed to clear tabs:', error);
	}
}

function formatTime(timestamp: number): string {
	const now = Date.now();
	const diff = now - timestamp;

	const seconds = Math.floor(diff / 1000);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);

	if (days > 0) {
		return `${days} day${days > 1 ? 's' : ''} ago`;
	} else if (hours > 0) {
		return `${hours} hour${hours > 1 ? 's' : ''} ago`;
	} else if (minutes > 0) {
		return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
	} else {
		return 'Just now';
	}
}

function onImageError(event: Event) {
	const img = event.target as HTMLImageElement;
	img.style.display = 'none';
}

const onStorageChanged = (changes: { [key: string]: chrome.storage.StorageChange }) => {
	if (changes[CLOSED_TABS_KEY]) void loadClosedTabs();
};

onMounted(() => {
	chrome.storage.local.onChanged.addListener(onStorageChanged);
	void loadClosedTabs();
});

onUnmounted(() => chrome.storage.local.onChanged.removeListener(onStorageChanged));
</script>

<style scoped>
/* The list has no length limit, so the browser skips drawing cards that are off screen. */
.hive-card {
	content-visibility: auto;
	contain-intrinsic-size: auto 90px;
}
</style>
