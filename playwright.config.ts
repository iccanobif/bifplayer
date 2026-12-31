import { defineConfig, devices } from '@playwright/test';

// Runs inside the e2e container (see dev/docker-compose.yml), where
// localhost:8000 is the app and localhost:8080 the music server.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/artifacts',
  reporter: [['list']],
  fullyParallel: true,
  workers: 2, // more parallel WebKit instances crash in the container
  use: {
    baseURL: 'http://localhost:8000',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'iphone-se', use: { ...devices['iPhone SE'] } },
    { name: 'pixel', use: { ...devices['Pixel 7'] } },
    // Gecko at phone size. Playwright can't emulate mobile Firefox (no
    // isMobile/touch for Firefox, no dynamic toolbar), so this only checks
    // that the layout itself works in Firefox's engine.
    {
      name: 'firefox',
      use: { browserName: 'firefox', viewport: { width: 393, height: 851 }, deviceScaleFactor: 2 },
    },
  ],
});
