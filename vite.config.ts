import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/**
 * Offline app: writes sw.js with the list of every built file (paths relative to the page, so it works
 * under any base path, e.g. GitHub Pages /forma-3d/). Fonts for other scripts are cached best effort.
 */
function formaOffline(): Plugin {
  return {
    name: 'forma-offline',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const pub = readdirSync('public');
      const all = ['./', ...built.filter((f) => f !== 'index.html'), ...pub].sort();
      const optional = (f: string) => /(cyrillic|greek|vietnamese|latin-ext)/.test(f);
      const files = { core: all.filter((f) => !optional(f)), rest: all.filter(optional) };
      const version = createHash('sha256').update(all.join('\n')).digest('hex').slice(0, 12);
      const source = readFileSync('sw-template.js', 'utf8').replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), formaOffline()],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
