import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';
import robotsTxt from 'astro-robots-txt';
import vue from '@astrojs/vue';
import mdx from '@astrojs/mdx';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { templateCompilerOptions } from '@tresjs/core';

export default defineConfig({
  site: 'https://example.com/',
  trailingSlash: 'always',
  integrations: [
    react(),
    tailwind({}),
    sitemap(),
    robotsTxt(),
    vue({
      ...templateCompilerOptions,
    }),
    mdx({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex],
    }),
  ],
  markdown: {
    shikiConfig: {
      theme: 'monokai',
    },
    remarkPlugins: [remarkMath],
    rehypePlugins: [rehypeKatex],
  },
});