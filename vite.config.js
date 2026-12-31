import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Facebook link previews need full addresses. Render sets RENDER_EXTERNAL_URL itself.
const site = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '';
// VITE_WS=json swaps colyseus.js for a small JSON websocket client, for hosts
// that cannot run a Colyseus server. The default build is unchanged.
const jsonNet = process.env.VITE_WS === 'json';

export default defineConfig({
  // es2017 keeps async/await native and downlevels optional chaining, so older
  // Android WebViews and older iOS Safari can still parse the bundle.
  build: { target: 'es2017' },
  resolve: jsonNet ? { alias: { 'colyseus.js': fileURLToPath(new URL('./src/net-json.ts', import.meta.url)) } } : {},
  plugins: [{ name: 'site-url', transformIndexHtml: html => html.replaceAll('%SITE_URL%', site) }],
});
