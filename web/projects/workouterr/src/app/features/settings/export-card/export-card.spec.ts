import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { RadToastHarness } from '@rrzadca/radinf-ui/toast/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../../public/i18n/en.json';
import { appIcons } from '../../../core/icons';
import { ExportCard, exportFileName, saveFile } from './export-card';

describe('ExportCard', () => {
  let httpTesting: HttpTestingController;
  let saved: { file: Blob; fileName: string }[];

  beforeEach(() => {
    saved = [];
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRadIcons(appIcons),
        { provide: saveFile, useValue: (file: Blob, fileName: string) => saved.push({ file, fileName }) },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function setUp() {
    const fixture = TestBed.createComponent(ExportCard);
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const button = await loader.getHarness(RadButtonHarness.with({ text: 'Export data (ZIP)' }));
    // Toasts open in an overlay outside the card.
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    return { fixture, button, documentLoader };
  }

  // The answer arrives over several promises.
  async function settle(fixture: { whenStable(): Promise<unknown> }) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  it('downloads the export, saves it as a ZIP and says so', async () => {
    const { fixture, button, documentLoader } = await setUp();

    await button.click();
    const request = httpTesting.expectOne('/api/export');
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    expect(await button.isLoading()).toBe(true);
    const zip = new Blob(['PK'], { type: 'application/zip' });
    request.flush(zip);
    await settle(fixture);

    expect(saved).toEqual([{ file: zip, fileName: exportFileName }]);
    expect(await button.isLoading()).toBe(false);
    const toast = await documentLoader.getHarness(RadToastHarness);
    expect(await toast.getMessage()).toBe('Export ready: downloading workouterr-export.zip');
  });

  it('says why an export failed and saves nothing', async () => {
    const { fixture, button, documentLoader } = await setUp();

    await button.click();
    httpTesting.expectOne('/api/export').error(new ProgressEvent('error'));
    await settle(fixture);

    expect(saved).toEqual([]);
    expect(await documentLoader.getAllHarnesses(RadToastHarness)).toEqual([]);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      english.settings.export.unreachable,
    );
  });
});
