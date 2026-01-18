import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';
import robotsTxt from 'astro-robots-txt';
import vue from '@astrojs/vue';
import mdx from '@astrojs/mdx';
import { templateCompilerOptions } from '@tresjs/core'; 

// https://astro.build/config 
export default defineConfig({
  site: 'https://example.com/',
  trailingSlash: 'always',
  markdown: {
    shikiConfig: {
      theme: 'monokai',
    },
  },
  integrations: [
    react(),
    tailwind({}),
    sitemap(),
    robotsTxt(),
    vue({
      ...templateCompilerOptions
    }),
    mdx(),
  ],
});
