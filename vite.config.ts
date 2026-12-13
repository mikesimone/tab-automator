import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { crx, ManifestV3Export } from '@crxjs/vite-plugin';
import manifest from './manifest.json' with { type: 'json' };

export default defineConfig({
	server: {
		strictPort: true,
		port: 5173,
		hmr: {
			clientPort: 5173,
		},
	},
	plugins: [vue(), tailwindcss(), crx({ manifest: manifest as unknown as ManifestV3Export })],
});
