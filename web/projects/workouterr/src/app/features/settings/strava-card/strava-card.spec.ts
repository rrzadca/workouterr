import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadCardHarness } from '@rrzadca/radinf-ui/card/testing';
import { RadFormInputSwitchHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-switch/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import type { StravaStatusResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { StravaArchiveSection } from '../strava-archive-section/strava-archive-section';
import { StravaCallback } from '../strava-callback/strava-callback';
import { StravaCard, uploadStatusRefreshMs } from './strava-card';
import { navigateAway } from '../strava-connection';

@Component({ selector: 'app-strava-archive-section', template: '' })
class ArchiveSectionStandIn {}

@Component({ selector: 'app-other-page', template: '' })
class OtherPage {}

describe('Strava connection', () => {
  let httpTesting: HttpTestingController;
  let navigatedTo: string[];
  let scrolledIntoView: Element[];
  const notConnected: StravaStatusResponse = { available: true, connection: null };
  const connected: StravaStatusResponse = {
    available: true,
    connection: {
      athleteName: 'Rad R.',
      autoUpload: true,
      connectedAt: '2026-12-14T09:00:00Z',
      needsReconnect: false,
      lastUpload: null,
    },
  };
  const withLastUpload = (
    status: 'PENDING' | 'PROCESSING' | 'UPLOADED' | 'NOTHING_TO_SEND' | 'FAILED',
    activityId: number | null = null,
  ): StravaStatusResponse => ({
    available: true,
    connection: {
      ...connected.connection!,
      lastUpload: { status, routineName: 'Push day', sessionStartedAt: '2026-12-14T17:00:00Z', activityId },
    },
  });

  beforeEach(() => {
    navigatedTo = [];
    scrolledIntoView = [];
    // jsdom has no layout, so nothing to scroll.
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolledIntoView.push(this);
    };
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en', reRenderOnLangChange: true },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'settings', component: StravaCard },
          { path: 'settings/strava', component: StravaCallback },
          { path: 'other', component: OtherPage },
        ]),
        provideRadIcons(appIcons),
        { provide: navigateAway, useValue: (url: string) => navigatedTo.push(url) },
      ],
    });
    // The archive section has its own spec: a stand-in here, so the card's tests see only the card's requests.
    TestBed.overrideComponent(StravaCard, {
      remove: { imports: [StravaArchiveSection] },
      add: { imports: [ArchiveSectionStandIn] },
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function logIn(isDemo = false) {
    const loading = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com', isDemo });
    await loading;
  }

  // Requests and their answers run over several promises.
  async function settle(fixture: { whenStable(): Promise<unknown> }) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function renderCard(status: StravaStatusResponse, isDemo = false) {
    await logIn(isDemo);
    const fixture = TestBed.createComponent(StravaCard);
    fixture.detectChanges();
    httpTesting.expectOne('/api/strava/connection').flush(status);
    await fixture.whenStable();
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      loader: TestbedHarnessEnvironment.loader(fixture),
    };
  }

  describe('the card', () => {
    it('stays hidden when the server has no Strava', async () => {
      const { element } = await renderCard({ available: false, connection: null });

      expect(element.textContent?.trim()).toBe('');
    });

    it.each([
      { state: 'not connected', status: notConnected },
      { state: 'connected', status: connected },
    ])('holds the activity archive section when $state', async ({ status }) => {
      const { element } = await renderCard(status);

      expect(element.querySelector('app-strava-archive-section')).not.toBeNull();
    });

    // A demo has no archive of its own, and the API refuses it (403).
    it('leaves the activity archive section out for a demo user', async () => {
      const { element } = await renderCard(notConnected, true);

      expect(element.querySelector('app-strava-archive-section')).toBeNull();
    });

    it.each([
      { state: 'not connected', status: notConnected, description: 'Connect Strava' },
      { state: 'connected', status: connected, description: 'Disconnect Strava' },
    ])('says under its title what it is for when $state', async ({ status, description }) => {
      const { element } = await renderCard(status);

      expect(element.querySelector('[data-testid="strava-card-description"]')?.textContent?.trim()).toBe(description);
    });

    it('sends the browser to the authorization page the API answers', async () => {
      const { loader } = await renderCard(notConnected);

      await (await loader.getHarness(RadButtonHarness.with({ text: 'Connect Strava' }))).click();
      httpTesting
        .expectOne({ method: 'POST', url: '/api/strava/authorize' })
        .flush({ url: 'https://www.strava.com/oauth/authorize?state=abc' });
      await new Promise((resolve) => setTimeout(resolve));

      expect(navigatedTo).toEqual(['https://www.strava.com/oauth/authorize?state=abc']);
    });

    it('shows the connected account and saves the auto-upload switch', async () => {
      const { fixture, element, loader } = await renderCard(connected);
      const autoUpload = await loader.getHarness(RadFormInputSwitchHarness.with({ label: 'Upload finished sessions' }));

      expect(element.textContent).toContain('Connected as Rad R.');
      await autoUpload.uncheck();
      const save = httpTesting.expectOne({ method: 'PATCH', url: '/api/strava/connection' });
      expect(save.request.body).toEqual({ autoUpload: false });
      save.flush({ available: true, connection: { ...connected.connection!, autoUpload: false } });
      await settle(fixture);

      expect(await autoUpload.isChecked()).toBe(false);
    });

    // Task 132, AC-20
    it.each([
      {
        language: 'en',
        text: 'Each session is sent to Strava when you finish it, except for routines with "Send to Strava" off.',
        switchLabel: english.routines.sendToStrava,
      },
      {
        language: 'pl',
        text: 'Każdy trening trafia do Stravy, gdy go zakończysz, oprócz treningów z rutyn z wyłączoną opcją „Wysyłaj do Stravy”.',
        switchLabel: polish.routines.sendToStrava,
      },
    ])('names the exception under the auto-upload switch ($language)', async ({ language, text, switchLabel }) => {
      const { fixture, element } = await renderCard(connected);
      TestBed.inject(TranslocoService).setActiveLang(language);
      await settle(fixture);

      expect(element.querySelector('#strava-auto-upload-description')?.textContent?.trim()).toBe(text);
      // It names the routine editor's switch as the editor does.
      expect(text).toContain(switchLabel);
    });

    it('disconnects', async () => {
      const { fixture, loader } = await renderCard(connected);

      await (await loader.getHarness(RadButtonHarness.with({ text: 'Disconnect' }))).click();
      httpTesting
        .expectOne({ method: 'DELETE', url: '/api/strava/connection' })
        .flush(null, { status: 204, statusText: 'No Content' });
      await settle(fixture);

      expect(await loader.getHarness(RadButtonHarness.with({ text: 'Connect Strava' }))).toBeTruthy();
    });

    it('keeps the connection and says so when Strava cannot be reached to disconnect', async () => {
      const { fixture, element } = await renderCard(connected);
      const loader = TestbedHarnessEnvironment.loader(fixture);

      await (await loader.getHarness(RadButtonHarness.with({ text: 'Disconnect' }))).click();
      httpTesting
        .expectOne({ method: 'DELETE', url: '/api/strava/connection' })
        .flush({ status: 502, title: "Strava can't be reached" }, { status: 502, statusText: 'Bad Gateway' });
      await settle(fixture);

      expect(element.textContent).toContain('Connected as Rad R.');
      expect(element.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Strava");
    });
  });

  describe('expanded or collapsed (task 134)', () => {
    const cardOf = (loader: HarnessLoader) => loader.getHarness(RadCardHarness);
    const needsReconnect: StravaStatusResponse = {
      available: true,
      connection: { ...connected.connection!, needsReconnect: true },
    };

    it.each([
      { state: 'not connected', status: notConnected },
      { state: 'connected', status: connected },
      { state: 'a session could not be uploaded', status: withLastUpload('FAILED') },
    ])('is collapsed, where it was, when $state', async ({ status }) => {
      const { loader } = await renderCard(status);

      expect(await (await cardOf(loader)).isExpanded()).toBe(false);
      expect(scrolledIntoView).toEqual([]);
    });

    // AC-9: only the way back from Strava scrolls.
    it('opens by itself when the connection must be renewed', async () => {
      const { element, loader } = await renderCard(needsReconnect);

      expect(await (await cardOf(loader)).isExpanded()).toBe(true);
      expect(element.querySelector('[role="alert"]')?.textContent).toContain('Connect again');
      expect(scrolledIntoView).toEqual([]);
      expect(element.contains(document.activeElement)).toBe(false);
    });

    it('opens when an action fails while it is collapsed, also one that needs to be renewed', async () => {
      const { fixture, element, loader } = await renderCard(needsReconnect);
      const card = await cardOf(loader);
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Disconnect' }))).click();
      await card.collapse();
      expect(await card.isExpanded()).toBe(false);

      httpTesting
        .expectOne({ method: 'DELETE', url: '/api/strava/connection' })
        .flush({ status: 502, title: "Strava can't be reached" }, { status: 502, statusText: 'Bad Gateway' });
      await settle(fixture);

      expect(await card.isExpanded()).toBe(true);
      expect(element.textContent).toContain("Couldn't reach Strava");
    });
  });

  describe('the last upload', () => {
    it('links an uploaded session to its activity on Strava', async () => {
      const { element } = await renderCard(withLastUpload('UPLOADED', 123));

      const line = element.querySelector('[data-testid="strava-last-upload"]');
      expect(line?.textContent).toContain('Push day (Dec 14, 2026) is on Strava.');
      // Task 128, AC-8
      const link = line?.querySelector('a');
      expect(link?.getAttribute('href')).toBe('https://www.strava.com/activities/123');
      expect(link?.textContent?.replace(/\s+/g, ' ').trim()).toBe('View on Strava (opens in a new tab)');
      expect(link?.target).toBe('_blank');
      expect(link?.rel).toBe('noopener');
    });

    it('says why a session was not uploaded', async () => {
      const { element } = await renderCard(withLastUpload('NOTHING_TO_SEND'));

      expect(element.textContent).toContain('none of its exercises is linked to a Strava exercise');
    });

    it('asks again while the upload is on its way, until it is done', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { element } = await renderCard(withLastUpload('PROCESSING'));
        expect(element.textContent).toContain('Uploading Push day (Dec 14, 2026)…');

        // Fake timers hold whenStable's own timeout: change detection runs by hand.
        vi.advanceTimersByTime(uploadStatusRefreshMs);
        TestBed.tick();
        httpTesting.expectOne('/api/strava/connection').flush(withLastUpload('UPLOADED', 123));
        await vi.advanceTimersByTimeAsync(0);
        TestBed.tick();
        expect(element.textContent).toContain('is on Strava.');

        vi.advanceTimersByTime(uploadStatusRefreshMs);
        TestBed.tick();
        httpTesting.expectNone('/api/strava/connection');
      } finally {
        vi.useRealTimers();
      }
    });

    it('asks to connect again when Strava revoked the app', async () => {
      const { element, loader } = await renderCard({
        available: true,
        connection: { ...withLastUpload('PENDING').connection!, needsReconnect: true },
      });

      expect(element.querySelector('[role="alert"]')?.textContent).toContain('Connect again to send your sessions');
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Connect again' }))).click();
      httpTesting
        .expectOne({ method: 'POST', url: '/api/strava/authorize' })
        .flush({ url: 'https://www.strava.com/oauth/authorize?state=abc' });
      await new Promise((resolve) => setTimeout(resolve));

      expect(navigatedTo).toEqual(['https://www.strava.com/oauth/authorize?state=abc']);
      // Waiting for the reconnect, it doesn't ask again.
      httpTesting.expectNone('/api/strava/connection');
    });
  });

  describe('the callback', () => {
    // Arrives from strava.com at the callback, as the browser would: the page posts the query string, then goes on to
    // Settings (the card, here). The status loads alongside.
    async function arriveFromStrava(query: string) {
      await logIn();
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(`/settings/strava?${query}`);
      httpTesting.expectOne({ method: 'GET', url: '/api/strava/connection' }).flush(notConnected);
      return harness;
    }

    async function settleOnSettings(harness: RouterTestingHarness) {
      await new Promise((resolve) => setTimeout(resolve));
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/settings');
      return harness.routeNativeElement!;
    }

    // Task 134, AC-10: expanded, in view, its title focused.
    async function expectOpenedInView(harness: RouterTestingHarness) {
      const page = harness.routeNativeElement!;
      const card = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(RadCardHarness);
      expect(await card.isExpanded()).toBe(true);
      expect(scrolledIntoView).toEqual([page.querySelector('rad-card')]);
      expect(document.activeElement).toBe(page.querySelector('h2'));
    }

    // Task 134, AC-11
    it('shows the outcome on one visit only', async () => {
      const harness = await arriveFromStrava('state=abc&error=access_denied');
      await settleOnSettings(harness);

      await harness.navigateByUrl('/other');
      await harness.navigateByUrl('/settings');

      const card = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(RadCardHarness);
      expect(await card.isExpanded()).toBe(false);
      expect(harness.routeNativeElement!.querySelector('[role="alert"]')).toBeNull();
      expect(scrolledIntoView).toHaveLength(1);
    });

    it('posts what Strava sent, then shows Settings with the connection', async () => {
      const harness = await arriveFromStrava('state=abc&code=xyz&scope=read,activity:write');
      const connect = httpTesting.expectOne({ method: 'POST', url: '/api/strava/connection' });
      expect(connect.request.body).toEqual({ code: 'xyz', state: 'abc', scope: 'read,activity:write' });
      connect.flush(connected);

      const page = await settleOnSettings(harness);
      expect(page.textContent).toContain('Connected as Rad R.');
      expect(page.querySelector('[role="status"]')?.textContent).toContain('Strava is connected.');
      await expectOpenedInView(harness);
    });

    it('sends nothing when the athlete declined', async () => {
      const harness = await arriveFromStrava('state=abc&error=access_denied');

      const page = await settleOnSettings(harness);
      expect(page.querySelector('[role="alert"]')?.textContent).toContain("access wasn't allowed");
      await expectOpenedInView(harness);
    });

    it('shows why the API refused the connection', async () => {
      const harness = await arriveFromStrava('state=abc&code=xyz&scope=read');
      httpTesting
        .expectOne({ method: 'POST', url: '/api/strava/connection' })
        .flush(
          { status: 400, title: "Uploading activities wasn't allowed.", reason: 'MISSING_SCOPE' },
          { status: 400, statusText: 'Bad Request' },
        );

      const page = await settleOnSettings(harness);
      expect(page.querySelector('[role="alert"]')?.textContent).toContain("uploading activities wasn't allowed");
      await expectOpenedInView(harness);
    });
  });
});
