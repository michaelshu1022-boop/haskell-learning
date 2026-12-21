import { defineConfig, type ProxyOptions } from 'vite';
import vue from '@vitejs/plugin-vue';

function createGhciProxy(): ProxyOptions {
  return {
    target: 'http://127.0.0.1:4177',
    changeOrigin: true,
    configure(proxy) {
      proxy.on('error', (_err, req, res) => {
        if (!res || 'writableEnded' in res && res.writableEnded) return;
        const url = req.url ?? '';
        // When local ghci-proxy.mjs is not running, respond cleanly with HTTP 200
        // on /health so the browser never logs a spurious 500 console error.
        if (url.includes('/health')) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              ok: false,
              bridgeOnline: false,
              mode: 'builtin-offline',
              localGhciAvailable: false,
            }),
          );
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: false,
            networkError: true,
            stdout: '',
            stderr: '本地 GHCi 桥接服务未启动',
            engine: 'builtin-offline',
            elapsedMs: 0,
          }),
        );
      });
    },
  };
}

export default defineConfig({
  plugins: [vue()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');

          if (normalized.includes('/node_modules/')) {
            if (
              normalized.includes('/node_modules/vue/') ||
              normalized.includes('/node_modules/@vue/')
            ) {
              return 'vendor-vue';
            }
            if (normalized.includes('/node_modules/gsap/')) {
              return 'vendor-gsap';
            }
            if (normalized.includes('/node_modules/lucide-vue-next/')) {
              return 'vendor-icons';
            }
          }

          if (
            normalized.includes('/src/engine/studioEvaluator.ts') ||
            normalized.includes('/src/engine/composableTracer.ts') ||
            normalized.includes('/src/engine/haskellHighlighter.ts') ||
            normalized.includes('/src/data/studioWorkspace.ts')
          ) {
            return 'studio-engine';
          }

          if (normalized.includes('/src/services/ghciEngine.ts')) {
            return 'ghci-engine';
          }

          if (normalized.includes('/src/data/chapters/')) {
            return 'chapters-data';
          }

          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api/ghci': createGhciProxy(),
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api/ghci': createGhciProxy(),
    },
  },
});
