import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../core/icons';
import { Unreachable } from './unreachable';

@Component({ template: '' })
class EmptyPage {}

describe('Unreachable', () => {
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
          { path: '', component: EmptyPage },
          { path: 'unreachable', component: Unreachable },
        ]),
        provideRadIcons(appIcons),
      ],
    });
  });

  it('says the API is out of reach and starts over from home on "Try again"', async () => {
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(Unreachable);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('h1')?.textContent).toContain("Can't reach Workouterr");
    // The icon comes from the app's registered set: an unknown name would render no paths.
    expect(page.querySelectorAll('rad-icon[data-rad-icon="wifi-off"] path').length).toBe(
      appIcons['wifi-off'].paths.length,
    );

    const tryAgain = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      RadButtonHarness.with({ text: 'Try again' }),
    );
    expect(await tryAgain.getIcon()).toBe('refresh-cw');
    await tryAgain.click();

    expect(router.url).toBe('/');
  });

  // Task 89, AC-5
  it('has the footer', async () => {
    const fixture = TestBed.createComponent(Unreachable);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-page-footer')).toHaveLength(1);
  });
});
