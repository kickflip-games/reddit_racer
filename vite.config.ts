import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [devvit()],
  resolve: {
    alias: {
      // Pinned 0.15.4 public entry constructs an unused Express router on import.
      // Keep the SDK telemetry singleton and its native progress headers intact.
      '@devvit/analytics/server/reddit': fileURLToPath(
        new URL(
          './server/reddit/telemetry.js',
          import.meta.resolve('@devvit/analytics/package.json')
        )
      ),
    },
  },
});
