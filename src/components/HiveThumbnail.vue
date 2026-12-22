<template>
	<button
		v-if="imageUrl"
		type="button"
		class="flex-shrink-0 w-24 h-15 rounded overflow-hidden border border-base-300 cursor-zoom-in"
		title="Show a bigger picture"
		@click="preview?.showModal()"
	>
		<img :src="imageUrl" alt="Picture of the page" class="w-full h-full object-cover object-top" />
	</button>
	<!-- Holds the picture's place, and tells the observer when this card scrolls into view. -->
	<div
		v-else
		ref="placeholder"
		class="flex-shrink-0 w-24 h-15 rounded bg-base-300 flex items-center justify-center text-xs opacity-50"
	>
		{{ missing ? 'No picture' : '' }}
	</div>

	<dialog v-if="imageUrl" ref="preview" class="modal">
		<div class="modal-box p-2">
			<img :src="imageUrl" alt="Picture of the page" class="w-full rounded" />
		</div>
		<form method="dialog" class="modal-backdrop">
			<button>close</button>
		</form>
	</dialog>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { _getThumb, _hiveThumbKey } from '../common/thumbStore';

const props = defineProps<{ tabId: string; closedAt: number }>();

const placeholder = ref<HTMLElement | null>(null);
const preview = ref<HTMLDialogElement | null>(null);
const imageUrl = ref('');
const missing = ref(false);

let observer: IntersectionObserver | undefined;
let mounted = true;

async function load() {
	const thumb = await _getThumb(_hiveThumbKey(props.tabId)).catch(() => undefined);
	if (!mounted) return;

	const old = imageUrl.value;
	imageUrl.value = thumb ? URL.createObjectURL(thumb.image) : '';
	missing.value = !thumb;
	if (old) URL.revokeObjectURL(old);
}

onMounted(() => {
	observer = new IntersectionObserver(
		(entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return;
			observer?.disconnect();
			void load();
		},
		{ rootMargin: '300px' }
	);
	if (placeholder.value) observer.observe(placeholder.value);
});

// The same page was put in the hive again, with a newer picture.
watch(
	() => props.closedAt,
	() => void load()
);

onUnmounted(() => {
	mounted = false;
	observer?.disconnect();
	if (imageUrl.value) URL.revokeObjectURL(imageUrl.value);
});
</script>
