import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { GarminConnectionResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { GarminCard } from './garmin-card';

describe('GarminCard', () => {
  const syncRequest = { method: 'POST', url: '/api/garmin/sync' };
  // Written without a zone in the expectations' own clock, so the tests pass in any time zone.
  const syncedAt = new Date(2026, 11, 22, 16, 10).toISOString();
  const laterAt = new Date(2026, 11, 22, 16, 25).toISOString();
  const synced: GarminConnectionResponse = { lastSyncedAt: syncedAt, lastSyncFailed: false, needsNewKey: false };
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function render(connection: GarminConnectionResponse | null) {
    const loading = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;
    const fixture = TestBed.createComponent(GarminCard);
    fixture.detectChanges();
    httpTesting.expectOne('/api/garmin/connection').flush({ connection });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    return {
      element,
      // Narrow no-break spaces (before PM) read as plain ones.
      text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      alert: () => element.querySelector('[role="alert"]')?.textContent?.trim(),
      syncButtons: () => loader.getAllHarnesses(RadButtonHarness.with({ text: 'Sync now' })),
      settle: async () => {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
      },
    };
  }

  it('shows nothing without a connection', async () => {
    const { text } = await render(null);

    expect(text()).toBe('');
  });

  it('shows when the last sync was', async () => {
    const { text, alert } = await render(synced);

    expect(text()).toContain('Last synced Dec 22, 2026, 4:10 PM.');
    expect(alert()).toBeUndefined();
  });

  it('says so before the first sync', async () => {
    const { text } = await render({ ...synced, lastSyncedAt: null });

    expect(text()).toContain('Not synced yet.');
  });

  it('syncs now, and shows the new time', async () => {
    const { text, syncButtons, settle } = await render(synced);
    const [button] = await syncButtons();

    await button.click();
    expect(await button.isLoading()).toBe(true);
    httpTesting.expectOne(syncRequest).flush({ connection: { ...synced, lastSyncedAt: laterAt } });
    await settle();

    expect(await button.isLoading()).toBe(false);
    expect(text()).toContain('Last synced Dec 22, 2026, 4:25 PM.');
  });

  it('shows a failed sync beside the last good one', async () => {
    const { text, alert } = await render({ ...synced, lastSyncFailed: true });

    expect(alert()).toContain("The last sync with Garmin didn't work.");
    expect(text()).toContain('4:10 PM');
  });

  it('asks for a new key once Garmin refuses it, without offering a sync that would not run', async () => {
    const { alert, syncButtons } = await render({ ...synced, lastSyncFailed: true, needsNewKey: true });

    expect(alert()).toContain('garmin connect');
    expect(await syncButtons()).toEqual([]);
  });

  it('says when Workouterr could not be reached, and keeps the state it had', async () => {
    const { text, alert, syncButtons, settle } = await render(synced);

    await (await syncButtons())[0].click();
    httpTesting.expectOne(syncRequest).error(new ProgressEvent('error'));
    await settle();

    expect(alert()).toBe(english.settings.unreachable);
    expect(text()).toContain('4:10 PM');
  });
});
