import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadCardHarness } from '@rrzadca/radinf-ui/card/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { RadToastHarness } from '@rrzadca/radinf-ui/toast/testing';
import type { GarminConnectionResponse, GarminWeightImportFailure } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { GarminService } from '../garmin';
import { GarminCard } from './garmin-card';

describe('GarminCard', () => {
  const syncRequest = { method: 'POST', url: '/api/garmin/sync' };
  const importRequest = { method: 'POST', url: '/api/garmin/weights/import' };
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
    // Dialogs open in an overlay outside the card.
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const importButtons = () => loader.getAllHarnesses(RadButtonHarness.with({ text: 'Import weights' }));
    return {
      card: () => loader.getHarness(RadCardHarness),
      documentLoader,
      importButtons,
      // Opens the dialog and answers it with the button of that name.
      answerDialog: async (button: string) => {
        await (await importButtons())[0].click();
        const dialog = await documentLoader.getHarness(RadDialogHarness);
        await (await dialog.getHarness(RadButtonHarness.with({ text: button }))).click();
      },
      // Toasts open in an overlay too: each one's text.
      toasts: async () =>
        Promise.all((await documentLoader.getAllHarnesses(RadToastHarness)).map((toast) => toast.getMessage())),
      leave: () => fixture.destroy(),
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

  it('warns before importing the weights, and Cancel sends nothing', async () => {
    const { documentLoader, importButtons, answerDialog } = await render(synced);

    await (await importButtons())[0].click();
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    expect(await dialog.getTitleText()).toBe('Import weights from Garmin?');
    const text = await (await dialog.host()).text();
    expect(text).toContain('Your weights on other days stay');
    expect(text).toContain("can't be undone");
    expect(text).toContain('export your data first');
    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Cancel' }))).click();
    await answerDialog('Cancel');

    httpTesting.expectNone(importRequest);
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);
  });

  it.each([
    [{ imported: 113, leftOut: 0 }, '113 weights imported from Garmin.'],
    [{ imported: 1, leftOut: 0 }, '1 weight imported from Garmin.'],
    [
      { imported: 5, leftOut: 1 },
      '5 weights imported from Garmin. 1 weighing outside the limits for a weight was left out.',
    ],
    [
      { imported: 1113, leftOut: 2 },
      '1,113 weights imported from Garmin. 2 weighings outside the limits for a weight were left out.',
    ],
  ])('imports the weights once confirmed, and a toast says how many: %o', async (answer, message) => {
    const { importButtons, answerDialog, toasts, alert, settle } = await render(synced);

    await answerDialog('Import');
    const [button] = await importButtons();
    expect(await button.isLoading()).toBe(true);
    expect(await toasts()).toEqual([]);
    httpTesting.expectOne(importRequest).flush(answer);
    await settle();

    expect(await button.isLoading()).toBe(false);
    expect(await toasts()).toEqual([message]);
    expect(alert()).toBeUndefined();
  });

  it.each<[GarminWeightImportFailure, string]>([
    ['KEY_REFUSED', 'Garmin no longer accepts the API key'],
    ['PAUSED', 'Garmin asked for a pause'],
    ['GARMIN_UNREACHABLE', "Garmin can't be reached"],
    ['UNREADABLE', "Garmin's answer can't be read"],
    ['NO_WEIGHTS', 'Garmin has no weights to import'],
  ])('says why the weights were not imported: %s', async (reason, message) => {
    const { answerDialog, alert, toasts, settle } = await render(synced);

    await answerDialog('Import');
    httpTesting.expectOne(importRequest).flush({ status: 409, reason }, { status: 409, statusText: 'Conflict' });
    await settle();

    expect(alert()).toContain(message);
    expect(alert()).toContain('No weight was changed.');
    expect(await toasts()).toEqual([]);
  });

  it('says when an import could not reach Workouterr, and drops the message at the next one', async () => {
    const { answerDialog, alert, toasts, settle } = await render(synced);

    await answerDialog('Import');
    httpTesting.expectOne(importRequest).error(new ProgressEvent('error'));
    await settle();
    expect(alert()).toBe(english.settings.unreachable);

    await answerDialog('Import');
    httpTesting.expectOne(importRequest).flush({ imported: 113, leftOut: 0 });
    await settle();
    expect(alert()).toBeUndefined();
    expect(await toasts()).toEqual(['113 weights imported from Garmin.']);
  });

  it('says why an import failed also after the page was left', async () => {
    const { answerDialog, leave } = await render(synced);

    await answerDialog('Import');
    const request = httpTesting.expectOne(importRequest);
    leave();
    request.flush({ status: 409, reason: 'PAUSED' }, { status: 409, statusText: 'Conflict' });
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();

    // Not through a harness, which needs the card that is gone.
    expect(document.body.textContent).toContain(english.settings.garmin.weights.failures.PAUSED);
  });

  it('offers no import while the key must be replaced', async () => {
    const { importButtons } = await render({ ...synced, needsNewKey: true });

    expect(await importButtons()).toEqual([]);
  });

  describe('expanded or collapsed (task 134)', () => {
    const syncFailed: GarminConnectionResponse = { ...synced, lastSyncFailed: true };
    const needsNewKey: GarminConnectionResponse = { ...synced, needsNewKey: true };

    async function refreshWith(connection: GarminConnectionResponse) {
      const refreshed = TestBed.inject(GarminService).refresh();
      httpTesting.expectOne('/api/garmin/connection').flush({ connection });
      await refreshed;
    }

    it('is collapsed when nothing is wrong, and its button expands it', async () => {
      const card = await (await render(synced)).card();
      expect(await card.isExpanded()).toBe(false);

      await card.toggle();

      expect(await card.isExpanded()).toBe(true);
    });

    // AC-5
    it.each([
      ['the key must be replaced', needsNewKey, 'garmin connect'],
      ['the last sync failed', syncFailed, "The last sync with Garmin didn't work."],
    ])('opens by itself when %s', async (_, connection, message) => {
      const { card, alert } = await render(connection);

      expect(await (await card()).isExpanded()).toBe(true);
      expect(alert()).toContain(message);
    });

    // AC-6, also after an earlier failure, which the API keeps until a sync succeeds.
    it.each([
      ['a first', synced],
      ['another', syncFailed],
    ])('opens when %s sync fails while it is collapsed', async (_, connection) => {
      const { card, alert, syncButtons, settle } = await render(connection);
      await (await card()).expand();
      await (await syncButtons())[0].click();
      await (await card()).collapse();
      expect(await (await card()).isExpanded()).toBe(false);

      httpTesting.expectOne(syncRequest).flush({ connection: syncFailed });
      await settle();

      expect(await (await card()).isExpanded()).toBe(true);
      expect(alert()).toContain("The last sync with Garmin didn't work.");
    });

    // AC-6
    it('opens when a sync cannot reach Workouterr while it is collapsed', async () => {
      const { card, alert, syncButtons, settle } = await render(synced);
      await (await card()).expand();
      await (await syncButtons())[0].click();
      await (await card()).collapse();

      httpTesting.expectOne(syncRequest).error(new ProgressEvent('error'));
      await settle();

      expect(await (await card()).isExpanded()).toBe(true);
      expect(alert()).toBe(english.settings.unreachable);
    });

    // AC-6
    it('opens when an import fails while it is collapsed, and stays collapsed when one succeeds', async () => {
      const { card, alert, answerDialog, settle } = await render(synced);
      await (await card()).expand();
      await answerDialog('Import');
      await (await card()).collapse();
      httpTesting.expectOne(importRequest).flush({ imported: 113, leftOut: 0 });
      await settle();
      expect(await (await card()).isExpanded()).toBe(false);

      await (await card()).expand();
      await answerDialog('Import');
      await (await card()).collapse();
      httpTesting
        .expectOne(importRequest)
        .flush({ status: 409, reason: 'PAUSED' }, { status: 409, statusText: 'Conflict' });
      await settle();

      expect(await (await card()).isExpanded()).toBe(true);
      expect(alert()).toContain('Garmin asked for a pause');
    });

    // AC-7
    it('stays collapsed while the problem is the same, and opens for another', async () => {
      const { card, settle } = await render(syncFailed);
      await (await card()).collapse();

      await refreshWith({ ...syncFailed });
      await settle();
      expect(await (await card()).isExpanded()).toBe(false);

      await refreshWith({ ...syncFailed, needsNewKey: true });
      await settle();
      expect(await (await card()).isExpanded()).toBe(true);
    });

    // AC-8
    it('stays expanded once a new sync succeeds', async () => {
      const { card, alert, syncButtons, settle } = await render(syncFailed);

      await (await syncButtons())[0].click();
      httpTesting.expectOne(syncRequest).flush({ connection: synced });
      await settle();

      expect(alert()).toBeUndefined();
      expect(await (await card()).isExpanded()).toBe(true);
    });
  });

  describe('the recordings of earlier activities', () => {
    const title = 'Maps and charts of earlier activities';
    const earlierRecordings = {
      archiveActivities: 9,
      inGarmin: 0,
      stored: 0,
      waiting: 0,
      givenUp: 0,
      pausedUntil: null,
    };

    it('are offered with activities from the Strava archive', async () => {
      const { text } = await render({ ...synced, earlierRecordings });

      expect(text()).toContain(title);
    });

    // The last one is an older API's answer.
    it.each<[string, GarminConnectionResponse]>([
      ['without any', { ...synced, earlierRecordings: null }],
      ['while the key must be replaced', { ...synced, needsNewKey: true, earlierRecordings }],
      ['when the answer does not know them', synced],
    ])('are left out %s', async (_, connection) => {
      const { text } = await render(connection);

      expect(text()).toContain('Garmin');
      expect(text()).not.toContain(title);
    });

    it('stay after a sync', async () => {
      const { text, syncButtons, settle } = await render({ ...synced, earlierRecordings });

      await (await syncButtons())[0].click();
      httpTesting.expectOne(syncRequest).flush({ connection: { ...synced, earlierRecordings } });
      await settle();

      expect(text()).toContain(title);
    });
  });
});
