import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // GitHub runners are much slower (software WebGL, 2 cores): more time, one worker, one retry
  ...(process.env.CI ? { timeout: 180_000, expect: { timeout: 20_000 }, workers: 1, retries: 1 } : {}),
  use: {
    screenshot: 'only-on-failure',
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
    ...(process.env.PW_CHROME ? { launchOptions: { executablePath: process.env.PW_CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } : {}),
  },
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true, timeout: 120000 },
});
