import {defineConfig, devices} from '@playwright/test';

// Menguji hasil build di workerd, runtime yang sama dengan Cloudflare.
const baseURL = 'http://localhost:4173';
// Untuk lingkungan terbatas yang membuat Chromium crash, misalnya CHROMIUM_ARGS="--no-zygote --disable-dev-shm-usage --in-process-gpu".
const args = process.env.CHROMIUM_ARGS?.split(' ').filter(Boolean) ?? [];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  use: {baseURL, trace: 'retain-on-failure', launchOptions: {args}},
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
  webServer: {command: 'npm run preview -- --port 4173 --strictPort', url: baseURL, reuseExistingServer: false, timeout: 120_000}
});
