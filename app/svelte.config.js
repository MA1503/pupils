import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// Version aus package.json — sonst liefert $app/environment den Build-Zeitstempel
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({ fallback: 'index.html' }),
    version: { name: pkg.version }
  }
};

export default config;
