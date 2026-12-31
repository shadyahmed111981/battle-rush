import { defineConfig } from 'vite';

// Facebook link previews need full addresses. Render sets RENDER_EXTERNAL_URL itself.
const site = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '';

export default defineConfig({
  plugins: [{ name: 'site-url', transformIndexHtml: html => html.replaceAll('%SITE_URL%', site) }],
});
