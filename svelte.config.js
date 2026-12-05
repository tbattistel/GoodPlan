import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/vite-plugin-svelte').SvelteConfig} */
export default {
  preprocess: vitePreprocess(),
  // Runes syntax only: legacy syntax (`export let`, `$:`, `on:click`) is a compile error,
  // which svelte-check and eslint's svelte/valid-compile rule both report.
  compilerOptions: { runes: true },
};
