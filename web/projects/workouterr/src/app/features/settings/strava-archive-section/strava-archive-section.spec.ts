import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { StravaArchiveImportFailure, StravaArchiveResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { maxArchiveFileBytes } from '../strava-archive';
import { StravaArchiveSection } from './strava-archive-section';

describe('StravaArchiveSection', () => {
  const archivePath = '/api/activities/strava-archive';
  let httpTesting: HttpTestingController;
  const none: StravaArchiveResponse = { lastImport: null, activityCount: 0 };
  const imported: StravaArchiveResponse = {
    lastImport: { importedAt: '2026-12-21T10:00:00Z', added: 1030, updated: 2, removed: 1 },
    activityCount: 1031,
  };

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

  // Answers over several promises.
  async function settle(fixture: { whenStable(): Promise<unknown> }) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function render(archive: StravaArchiveResponse) {
    const loading = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;
    const fixture = TestBed.createComponent(StravaArchiveSection);
    fixture.detectChanges();
    httpTesting.expectOne(archivePath).flush(archive);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    return {
      fixture,
      element,
      loader,
      // Dialogs open in an overlay outside the section.
      documentLoader: TestbedHarnessEnvironment.documentRootLoader(fixture),
      importButton: () => loader.getHarness(RadButtonHarness.with({ text: 'Import activities.csv' })),
      lastImport: () => element.querySelector('[data-testid="strava-archive-last-import"]')?.textContent?.trim(),
      alert: () => element.querySelector('[role="alert"]')?.textContent?.trim(),
      // What the file picker does once a file is chosen.
      pick: async (file: File) => {
        const input = element.querySelector<HTMLInputElement>('input[type="file"]')!;
        Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change'));
        await fixture.whenStable();
      },
    };
  }

  const csv = () => new File(['Activity ID\n1\n'], 'activities.csv', { type: 'text/csv' });

  it('shows the help and the import button, and no last import before the first', async () => {
    const { element, importButton, lastImport, loader } = await render(none);

    expect(element.textContent).toContain('request your archive on Strava');
    expect(await (await importButton()).isDisabled()).toBe(false);
    expect(lastImport()).toBeUndefined();
    expect(await loader.getAllHarnesses(RadButtonHarness.with({ text: 'Delete imported activities' }))).toEqual([]);
  });

  it('accepts only CSV files in the picker', async () => {
    const { element } = await render(none);

    expect(element.querySelector('input[type="file"]')?.getAttribute('accept')).toBe('.csv,text/csv');
  });

  it('shows the last import with its date and counts', async () => {
    const { lastImport, loader } = await render(imported);

    expect(lastImport()).toBe('Last import Dec 21, 2026: 1,030 new, 2 updated, 1 removed.');
    expect(await loader.getAllHarnesses(RadButtonHarness.with({ text: 'Delete imported activities' }))).toHaveLength(1);
  });

  it('posts the picked file with the device time zone, and shows the answer', async () => {
    const { fixture, pick, importButton, lastImport } = await render(none);
    const file = csv();

    await pick(file);

    const request = httpTesting.expectOne({ method: 'POST', url: archivePath });
    const body = request.request.body as FormData;
    expect(body.get('file')).toBe(file);
    expect(body.get('timeZone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(await (await importButton()).isLoading()).toBe(true);
    request.flush(imported);
    await settle(fixture);

    expect(await (await importButton()).isLoading()).toBe(false);
    expect(lastImport()).toBe('Last import Dec 21, 2026: 1,030 new, 2 updated, 1 removed.');
  });

  it.each<[StravaArchiveImportFailure, number | null, string]>([
    ['UNKNOWN_LANGUAGE', null, 'Set Strava to English or Polish and request the archive again.'],
    ['EMPTY', null, 'The file has no activities.'],
    ['BAD_ROW', 412, 'Row 412 of the file'],
    ['TOO_LARGE', null, 'larger than 5 MB'],
  ])('shows why the API refused the file: %s', async (reason, row, message) => {
    const { fixture, pick, alert, lastImport } = await render(imported);

    await pick(csv());
    httpTesting
      .expectOne({ method: 'POST', url: archivePath })
      .flush({ status: 400, reason, row }, { status: 400, statusText: 'Bad Request' });
    await settle(fixture);

    expect(alert()).toContain(message);
    // Nothing changed: the last import is still the one before.
    expect(lastImport()).toContain('1,030 new');
  });

  it('refuses a file over 5 MB without sending it', async () => {
    const { fixture, pick, alert } = await render(none);

    await pick(new File([new Uint8Array(maxArchiveFileBytes + 1)], 'export.zip'));
    await settle(fixture);

    httpTesting.expectNone(archivePath);
    expect(alert()).toContain('larger than 5 MB');
  });

  it('says when Workouterr could not be reached', async () => {
    const { fixture, pick, alert } = await render(none);

    await pick(csv());
    httpTesting.expectOne({ method: 'POST', url: archivePath }).error(new ProgressEvent('error'));
    await settle(fixture);

    expect(alert()).toContain("Couldn't reach Workouterr");
  });

  it('asks before deleting, with the count, and Cancel sends nothing', async () => {
    const { loader, documentLoader, lastImport } = await render(imported);

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Delete imported activities' }))).click();
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    expect(await dialog.getTitleText()).toBe('Delete imported activities?');
    expect(await (await dialog.host()).text()).toContain('1,031 activities');
    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Cancel' }))).click();

    httpTesting.expectNone({ method: 'DELETE', url: archivePath });
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);
    expect(lastImport()).toContain('1,030 new');
  });

  it('deletes every imported activity once confirmed', async () => {
    const { fixture, loader, documentLoader, lastImport } = await render(imported);

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Delete imported activities' }))).click();
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Delete' }))).click();
    httpTesting
      .expectOne({ method: 'DELETE', url: archivePath })
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle(fixture);

    expect(lastImport()).toBeUndefined();
    expect(await loader.getAllHarnesses(RadButtonHarness.with({ text: 'Delete imported activities' }))).toEqual([]);
  });
});
