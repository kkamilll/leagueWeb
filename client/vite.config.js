import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Static hosting cannot send headers, so the policy goes into the page. The Node.js server sends its own.
function staticCsp(apiUrl) {
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${apiUrl}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ');
  return {
    name: 'static-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }
    ]
  };
}

// SQLite for the browser is only needed in the demo.
const withoutDemoAssets = {
  name: 'without-demo-assets',
  generateBundle(_options, bundle) {
    for (const file of Object.keys(bundle)) if (file.endsWith('.wasm')) delete bundle[file];
  }
};

export default defineConfig(({ mode }) => {
  const apiUrl = loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_URL || '';
  const isStatic = mode === 'demo' || Boolean(apiUrl);
  return {
    // Relative paths work under https://user.github.io/repository/
    base: isStatic ? './' : '/',
    plugins: [react(), isStatic && staticCsp(apiUrl), mode !== 'demo' && withoutDemoAssets],
    server: {
      port: 5173,
      fs: { allow: ['..'] },
      proxy: { '/api': 'http://127.0.0.1:3001' }
    }
  };
});
