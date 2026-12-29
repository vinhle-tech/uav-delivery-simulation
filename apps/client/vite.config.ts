import { defineConfig, searchForWorkspaceRoot, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import cesium from 'vite-plugin-cesium';
import { fileURLToPath, URL } from 'node:url';

// Tải đúng mã TypeScript của Ngày 2, không nhân đôi Simulation Core.
const coreRoot = fileURLToPath(new URL('../../packages/simulation-core', import.meta.url));

export default defineConfig(({ mode, command }) => {
  const native = mode === 'desktop' || mode === 'mobile';
  const nativeOrigin = mode === 'desktop' ? process.env.UAV_DESKTOP_BACKEND_URL : process.env.UAV_MOBILE_BACKEND_URL;
  const cloudNative = native && command === 'build' && nativeOrigin?.startsWith('https://');
  const production = command === 'build' && mode !== 'local-demo' && !native;
  const configured = native ? undefined : loadEnv(mode, process.cwd(), 'VITE_API_ORIGIN').VITE_API_ORIGIN;
  if (production && !configured) throw new Error('Set VITE_API_ORIGIN for the Web production build');
  let origin: string | undefined;
  if (configured) {
    const url = new URL(configured);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((production && local) || (url.protocol !== 'https:' && !(local && !production && url.protocol === 'http:')) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('VITE_API_ORIGIN must be a valid HTTPS origin for production');
    }
    origin = url.origin;
  }
  return {
    define: { __UAV_WEB_BACKEND__: origin ? JSON.stringify(origin) : 'undefined' },
    plugins: [
      react(),
      cesium({ rebuildCesium: native }),
      cloudNative && {
        name: 'omit-default-cesium-ion-token',
        enforce: 'pre' as const,
        transform(source: string, id: string) {
          if (!id.endsWith('/@cesium/engine/Source/Core/Ion.js')) return;
          // The native maps use OpenStreetMap and do not need the default Ion token.
          const assignment = /(const defaultAccessToken\s*=\s*)"[^"\r\n]+"/;
          const sanitized = source.replace(assignment, '$1""');
          if (sanitized === source) this.error('Could not remove the default Cesium Ion token from the native Cloud bundle');
          return sanitized;
        },
      },
    ],
    resolve: {
      alias: [
        ...(native ? [{ find: /^cesium$/, replacement: '@cesium/engine' }] : []),
        { find: '@uav/simulation-core', replacement: fileURLToPath(new URL('../../packages/simulation-core/src/index.ts', import.meta.url)) },
      ],
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/auth/browser/': 'http://127.0.0.1:3000',
      },
      fs: { allow: [searchForWorkspaceRoot(process.cwd()), coreRoot] },
    },
  };
});
