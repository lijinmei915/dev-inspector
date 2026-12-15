import { defineConfig } from 'tsup';
import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  noExternal: ['@omnidesk/model-connection-ui'],
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  onSuccess: async () => {
    // Publish the bundled CSS so source @imports never escape the package.
    copyFileSync(
      resolve('dist/index.css'),
      resolve('dist/dev-inspector.css'),
    );
  },
});
