import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { LanguageService } from '../../core/i18n/language';
import { PageFooter } from './page-footer';

const legalLinksInNewTab = signal(false);

@Component({ imports: [PageFooter], template: '<app-page-footer [legalLinksInNewTab]="legalLinksInNewTab()" />' })
class HostPage {
  protected readonly legalLinksInNewTab = legalLinksInNewTab;
}

// The real LegalPage loads its texts over HTTP; here only the navigation matters.
@Component({ template: '' })
class StandInLegalPage {}

describe('PageFooter', () => {
  beforeEach(() => {
    localStorage.clear();
    legalLinksInNewTab.set(false);
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([
          { path: '', component: HostPage },
          { path: 'privacy', component: StandInLegalPage },
          { path: 'terms', component: StandInLegalPage },
        ]),
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  async function open() {
    const harness = await RouterTestingHarness.create('/');
    await harness.fixture.whenStable();
    const links = () => [...harness.routeNativeElement!.querySelectorAll('a')];
    return { harness, links, linkTo: (href: string) => links().find((link) => link.getAttribute('href') === href) };
  }

  // Task 89, AC-1
  it.each([
    { language: 'en', privacy: 'Privacy policy', terms: 'Terms of service' },
    { language: 'pl', privacy: 'Polityka prywatności', terms: 'Regulamin' },
  ] as const)('links the privacy policy and the terms by their titles in $language', async (titles) => {
    await TestBed.inject(LanguageService).use(titles.language);
    const { links } = await open();

    expect(links().map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([
      [titles.privacy, '/privacy'],
      [titles.terms, '/terms'],
      ['radinf.pl', 'https://radinf.pl'],
    ]);
  });

  // Task 89, AC-1
  it.each(['/privacy', '/terms'])('opens %s in the same tab', async (path) => {
    const { harness, linkTo } = await open();

    expect(linkTo(path)?.target).toBe('');
    linkTo(path)!.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe(path);
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(StandInLegalPage);
  });

  // Task 89, AC-1
  it.each(['/privacy', '/terms'])('opens %s in a new tab where the page asks for it', async (path) => {
    legalLinksInNewTab.set(true);
    const { harness, linkTo } = await open();
    const link = linkTo(path)!;
    expect(link.target).toBe('_blank');

    // jsdom opens no tab: this page's router leaves the tap to the browser.
    link.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/');
  });

  // Task 89, AC-2
  it.each([2026, 2031])('names the owner and the year %i, with a link to the site in a new tab', async (year) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(year, 5, 15) });
    const { harness, linkTo } = await open();

    expect(harness.routeNativeElement!.querySelector('p')?.textContent?.trim()).toBe(`© ${year} radinf.pl`);
    expect(linkTo('https://radinf.pl')?.target).toBe('_blank');
  });
});
