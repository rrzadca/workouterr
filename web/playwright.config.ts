import { defineConfig, devices } from '@playwright/test';
import { appUrl, e2eEmailSettings } from './e2e/email';

// End-to-end tests: run them with `npm run e2e` (scripts/e2e.sh), which starts their database first and passes its
// connection string down. Playwright then starts the API and the app below, on ports of their own, so a dev server
// already running on 5080 / 4200 is neither used nor disturbed.
const database = process.env['WORKOUTERR_E2E_DATABASE'];
if (!database) {
  throw new Error('Run the end-to-end tests with `npm run e2e`: it starts their database.');
}

const apiUrl = 'http://localhost:5081'; // e2e/proxy.conf.json sends /api here

export default defineConfig({
  testDir: 'e2e',
  // Every test has a user of its own, so the tests of one file run at the same time too, and CI can split them evenly
  // over its jobs (`--shard`).
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  // A test that fails now and then is a bug to fix, not to retry.
  retries: 0,
  // Twice the default: the longest tests walk through many screens and take up to 30 s on the CI runner. A missing
  // element still fails its own `expect` after 5 s.
  timeout: 60_000,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: appUrl,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    // No animations: a card that is still opening moves its buttons, and a test clicks so soon that one can move away between
    // the press and the release, which is then no click on it.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    // The gym's device, Safari's engine on an iPad, held both ways: the session screen lays out by orientation.
    {
      // Landscape: the exercise list is a sidebar beside the card.
      name: 'ipad-landscape',
      use: { ...devices['iPad (gen 11) landscape'] },
    },
    {
      // Portrait: the exercise list is a select above the card.
      name: 'ipad-portrait',
      use: { ...devices['iPad (gen 11)'] },
    },
  ],
  webServer: [
    {
      command: 'dotnet run --project ../api/src/Workouterr.Api --no-build --no-launch-profile',
      url: `${apiUrl}/api/health`,
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        ASPNETCORE_URLS: apiUrl,
        ConnectionStrings__Workouterr: database,
        ...e2eEmailSettings,
        // Settings shows the Strava card, with the archive import, only when Strava is configured. Nothing calls Strava:
        // that takes a connected account, and no test connects one.
        Strava__ClientId: 'e2e',
        Strava__ClientSecret: 'e2e-not-a-secret',
      },
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // No hot reload: with it Angular loads every `@defer` block's code at once, unlike the app that ships.
      command: 'npx ng serve workouterr --no-hmr --port 4201 --ssl --proxy-config e2e/proxy.conf.json',
      url: appUrl,
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
      timeout: 180_000, // the first build of the app
    },
  ],
});
