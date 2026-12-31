import { defineConfig } from 'vite';

// Facebook link previews need full addresses. Render sets RENDER_EXTERNAL_URL itself.
const site = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '';

export default defineConfig({
  // es2017 keeps async/await native and downlevels optional chaining, so older
  // Android WebViews and older iOS Safari can still parse the bundle.
  build: { target: 'es2017' },
  plugins: [{ name: 'site-url', transformIndexHtml: html => html.replaceAll('%SITE_URL%', site) }],
});
