import { defineConfig } from 'tsdown';

const shared = {
  format: ['esm'] as const,
  target: 'es2022',
  platform: 'browser' as const,
  dts: true,
  minify: true,
  sourcemap: false,
  external: ['@chenglou/pretext'],
};

export default defineConfig([
  {
    ...shared,
    entry: ['src/index.ts'],
    clean: true,
    copy: [{ from: 'src/style.css', to: 'dist/' }],
  },
  {
    ...shared,
    entry: ['src/timetravel.ts', 'src/webmcp.ts'],
    clean: false,
  },
]);
