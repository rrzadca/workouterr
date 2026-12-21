import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../../public/i18n/en.json';
import { LegalLinks } from './legal-links';

@Component({ imports: [LegalLinks], template: '<app-legal-links />' })
class HostPage {}

// The real LegalPage loads its texts over HTTP; here only the navigation matters.
@Component({ template: '' })
class StandInLegalPage {}

describe('LegalLinks', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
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

  it('links the privacy policy and the terms, by their titles', async () => {
    const harness = await RouterTestingHarness.create('/');

    const links = [...harness.routeNativeElement!.querySelectorAll('a')].map((link) => [
      link.textContent?.trim(),
      link.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Privacy policy', '/privacy'],
      ['Terms of service', '/terms'],
    ]);
  });

  it.each(['/privacy', '/terms'])('opens %s in the same tab', async (path) => {
    const harness = await RouterTestingHarness.create('/');

    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>(`a[href="${path}"]`)!;
    expect(link.target).toBe('');
    link.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe(path);
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(StandInLegalPage);
  });
});
