import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
export default {
  distDir: process.env.WATCHTUBE_NEXT_DIST_DIR || '.next',
  output: 'standalone',
  poweredByHeader: false,
  outputFileTracingRoot: path.resolve(root, '../..'),
  serverExternalPackages: ['@watchtube/api', '@watchtube/database', '@watchtube/ai', 'serverless-http'],
  experimental: { cpus: 1, webpackBuildWorker: false },
  webpack(config, { webpack, isServer }) {
    config.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'], '.mjs': ['.mts', '.mjs'] };
    if (isServer) config.externals.push(({ request }, callback) => {
      if (request === '@watchtube/api/application') return callback(null, `commonjs ${request}`);
      callback();
    });
    config.resolve.alias['react-router-dom'] = path.join(root, 'lib/navigation.tsx');
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(/(?:^|[\\/])config[\\/]adminRoutes$/, (resource) => {
      resource.request = path.join(root, 'lib/portal-links.ts');
    }));
    // Legacy components run within the unified app. Only these public constants
    // are supplied; server environment variables are never serialized.
    config.plugins.push(new webpack.DefinePlugin({ 'import.meta.env': JSON.stringify({ DEV: false, PROD: false, MODE: 'production', VITE_ENABLE_AI_ASSISTANT: '1' }) }));
    return config;
  },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] }];
  },
};
