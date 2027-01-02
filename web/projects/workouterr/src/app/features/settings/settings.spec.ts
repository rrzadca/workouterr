import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { RadCardHarness } from '@rrzadca/radinf-ui/card/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { GarminStatusResponse, SettingsResponse, StravaStatusResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { Settings } from './settings';

describe('Settings', () => {
  let httpTesting: HttpTestingController;
  let addressFragment: string | null;
  const savedSettings: SettingsResponse = { displayName: 'Rad', theme: null, restTimerSound: true, language: 'en' };

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService (which the settings feed the account's theme) reads the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    localStorage.clear();
    addressFragment = null;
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
        provideRouter([]),
        provideRadIcons(appIcons),
        { provide: ActivatedRoute, useFactory: () => ({ snapshot: { fragment: addressFragment } }) },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // Logged in the way the guard would have, then the page, its settings answered with `savedSettings`. Without `connections`
  // the server has no Strava and the account no Garmin, so those cards, which have specs of their own, stay hidden.
  async function render(
    currentUser: object = {},
    connections: { strava: StravaStatusResponse; garmin: GarminStatusResponse } = {
      strava: { available: false, connection: null },
      garmin: { connection: null },
    },
  ) {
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
    httpTesting.expectOne('/api/strava/connection').flush(connections.strava);
    httpTesting.expectOne('/api/garmin/connection').flush(connections.garmin);
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    // The Strava card's archive section asks for itself.
    for (const request of httpTesting.match('/api/activities/strava-archive')) {
      request.flush({ activityCount: 0, lastImport: null });
    }
    await fixture.whenStable();

    return {
      element: fixture.nativeElement as HTMLElement,
      cards: () => TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(RadCardHarness),
    };
  }

  const workingConnections: { strava: StravaStatusResponse; garmin: GarminStatusResponse } = {
    strava: {
      available: true,
      connection: {
        athleteName: 'Rad R.',
        autoUpload: true,
        connectedAt: '2026-12-14T09:00:00Z',
        needsReconnect: false,
        lastUpload: null,
      },
    },
    garmin: { connection: { lastSyncedAt: '2026-12-22T15:10:00Z', lastSyncFailed: false, needsNewKey: false } },
  };

  // Each card's state, in the page's order: null for one without the button.
  async function cardStates(cards: RadCardHarness[]) {
    return Promise.all(cards.map(async (card) => ((await card.isExpandable()) ? card.isExpanded() : null)));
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

  // Task 134, AC-1 and AC-2
  it('opens with only the preferences expanded, and the deletion without a button to collapse it', async () => {
    const { element, cards } = await render({}, workingConnections);

    expect(cardTitles(element)).toEqual([
      'Preferences',
      'Body details',
      'Password',
      'Strava',
      'Garmin',
      english.settings.export.title,
      'Delete account',
    ]);
    expect(await cardStates(await cards())).toEqual([true, false, false, false, false, false, null]);
    const deleteButton = element.querySelector('app-delete-account-card button');
    expect(deleteButton?.textContent?.trim()).toBe(english.settings.deleteAccount.open);
    expect(deleteButton?.closest('[inert]')).toBeNull();
  });

  // Task 134, AC-3
  it('opens the same way for a demo user', async () => {
    const { element, cards } = await render({ email: 'demo-1@demo.invalid', isDemo: true });

    expect(cardTitles(element)).toEqual(['Preferences', 'Body details', english.settings.export.title]);
    expect(await cardStates(await cards())).toEqual([true, false, false]);
  });

  // Task 134, AC-12: as the links for a missing height or heart rate lead here.
  it('opens the body details, in view and with their title focused, when the address names them', async () => {
    const scrolledIntoView: Element[] = [];
    // jsdom has no layout, so nothing to scroll.
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolledIntoView.push(this);
    };
    addressFragment = 'body-details';

    const { element, cards } = await render({}, workingConnections);

    expect(await cardStates(await cards())).toEqual([true, true, false, false, false, false, null]);
    expect(scrolledIntoView).toEqual([element.querySelector('app-body-details-card rad-card')]);
    expect(document.activeElement).toBe(element.querySelector('app-body-details-card h2'));
  });

  it('shows the email among the preferences', async () => {
    const { element } = await render();

    expect(element.querySelector('app-preferences-card [data-testid="current-email"]')?.textContent).toContain(
      'me@example.com',
    );
  });

  // For everyone, a demo too: with the login page, the one place a logged-in user reaches them.
  // Task 89, AC-6: the shell's footer has them.
  it('links neither the privacy policy nor the terms itself', async () => {
    const { element } = await render();

    expect(element.querySelectorAll('a[href="/privacy"], a[href="/terms"]')).toHaveLength(0);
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
