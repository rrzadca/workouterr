import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { SettingsResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { Settings } from './settings';

describe('Settings', () => {
  let httpTesting: HttpTestingController;
  const savedSettings: SettingsResponse = { displayName: 'Rad', theme: null, restTimerSound: true, language: 'en' };

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService (which the settings feed the account's theme) reads the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // Logged in the way the guard would have, then the page, its settings answered with `savedSettings`.
  async function render(currentUser: object = {}) {
    const auth = TestBed.inject(AuthService);
    const loading = auth.loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com', ...currentUser });
    await loading;

    const fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();
    httpTesting.expectOne('/api/settings').flush(savedSettings);
    // Not `whenStable()`: the card's request, still open, keeps the app from being stable.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    // The Strava card has its own spec; here the server has no Strava, so it stays hidden.
    httpTesting.expectOne('/api/strava/connection').flush({ available: false, connection: null });
    // So does the Garmin card, for an account that isn't connected.
    httpTesting.expectOne('/api/garmin/connection').flush({ connection: null });
    await fixture.whenStable();

    return { element: fixture.nativeElement as HTMLElement };
  }

  // The cards' titles, in the page's order.
  function cardTitles(element: HTMLElement) {
    return [...element.querySelectorAll('h2')].map((title) => title.textContent?.trim());
  }

  it('shows every card to a regular user, the preferences first', async () => {
    const { element } = await render();

    expect(cardTitles(element)).toEqual([
      'Preferences',
      'Body details',
      'Password',
      english.settings.export.title,
      'Delete account',
    ]);
  });

  it('shows the email among the preferences', async () => {
    const { element } = await render();

    expect(element.querySelector('app-preferences-card [data-testid="current-email"]')?.textContent).toContain(
      'me@example.com',
    );
  });

  // For everyone, a demo too: with the login page, the one place a logged-in user reaches them.
  it.each([
    ['a regular user', {}],
    ['a demo user', { email: 'demo-1@demo.invalid', isDemo: true }],
  ])('links the privacy policy and the terms for %s', async (_, currentUser) => {
    const { element } = await render(currentUser);

    const links = [...element.querySelectorAll('app-legal-links a')].map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/privacy', '/terms']);
  });

  it('hides the email and the password and delete cards from a demo user', async () => {
    const { element } = await render({ email: 'demo-1@demo.invalid', isDemo: true });

    const titles = cardTitles(element);
    // Task 88, AC-23
    expect(titles.slice(0, 2)).toEqual(['Preferences', 'Body details']);
    expect(element.querySelector('[data-testid="current-email"]')).toBeNull();
    expect(titles).not.toContain('Password');
    expect(titles).not.toContain('Delete account');
  });
});
