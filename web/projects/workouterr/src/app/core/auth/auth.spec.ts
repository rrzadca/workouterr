import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { SessionResponse } from '@workouterr/api-client';
import { OfflineStore } from '../offline/offline-store';
import { AuthService } from './auth';
import { requireLoggedOut, requireLogin } from './auth-guards';
import { loginEndedInterceptor } from './login-ended-interceptor';

@Component({ template: '' })
class EmptyPage {}

const user = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' };

describe('Auth', () => {
  let httpTesting: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([loginEndedInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: EmptyPage, canActivate: [requireLoggedOut] },
          { path: 'unreachable', component: EmptyPage },
          { path: '', component: EmptyPage, canActivate: [requireLogin] },
        ]),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => httpTesting.verify());

  // Navigates, answers /api/auth/me the given way, and resolves with the URL the guards end on.
  async function navigateAnsweringMe(url: string, answer: (request: ReturnType<typeof httpTesting.expectOne>) => void) {
    const navigation = router.navigateByUrl(url);
    // The guard asks once the router has matched the route, a few promises later.
    await new Promise((resolve) => setTimeout(resolve));
    answer(httpTesting.expectOne('/api/auth/me'));
    await navigation;
    return router.url;
  }

  it('lets a logged-in user into the app', async () => {
    expect(await navigateAnsweringMe('/', (me) => me.flush(user))).toBe('/');
    expect(TestBed.inject(AuthService).currentUser()).toEqual(user);
  });

  it('sends everyone else to the login page', async () => {
    expect(await navigateAnsweringMe('/', (me) => me.flush(null, { status: 401, statusText: 'Unauthorized' }))).toBe(
      '/login',
    );
  });

  it('shows the unreachable page when the API is down, without taking the device for logged out', async () => {
    expect(
      await navigateAnsweringMe('/', (me) => me.flush(null, { status: 503, statusText: 'Service Unavailable' })),
    ).toBe('/unreachable');
    expect(TestBed.inject(AuthService).currentUser()).toBeUndefined();
  });

  it('shows the unreachable page without a connection, also from the login page', async () => {
    expect(await navigateAnsweringMe('/login', (me) => me.error(new ProgressEvent('error')))).toBe('/unreachable');
  });

  it('goes in as the user this device remembers when the API is out of reach, and stays them for the load', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));
    // A new page load, without a connection.
    const auth = TestBed.inject(AuthService);
    auth.forgetCurrentUser();

    expect(await navigateAnsweringMe('/login', (me) => me.error(new ProgressEvent('error')))).toBe('/');
    expect(auth.currentUser()).toEqual(user);
    await router.navigateByUrl('/login');
    httpTesting.expectNone('/api/auth/me');
  });

  it('goes in as the remembered user also while the API is down', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));
    TestBed.inject(AuthService).forgetCurrentUser();

    expect(
      await navigateAnsweringMe('/login', (me) => me.flush(null, { status: 502, statusText: 'Bad Gateway' })),
    ).toBe('/');
  });

  it('shows the unreachable page on a server error, even with a remembered user', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));
    TestBed.inject(AuthService).forgetCurrentUser();

    expect(
      await navigateAnsweringMe('/login', (me) => me.flush(null, { status: 500, statusText: 'Internal Server Error' })),
    ).toBe('/unreachable');
  });

  it('forgets the remembered user when the API says nobody is logged in', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));
    TestBed.inject(AuthService).forgetCurrentUser();
    expect(
      await navigateAnsweringMe('/login', (me) => me.flush(null, { status: 401, statusText: 'Unauthorized' })),
    ).toBe('/login');
    TestBed.inject(AuthService).forgetCurrentUser();

    expect(await navigateAnsweringMe('/', (me) => me.error(new ProgressEvent('error')))).toBe('/unreachable');
  });

  it('asks the API again after a failure, and goes in once it answers', async () => {
    await navigateAnsweringMe('/', (me) => me.error(new ProgressEvent('error')));

    expect(await navigateAnsweringMe('/', (me) => me.flush(user))).toBe('/');
  });

  it('shares one /api/auth/me request between overlapping callers', async () => {
    const auth = TestBed.inject(AuthService);

    const first = auth.loadCurrentUser();
    const second = auth.loadCurrentUser();
    httpTesting.expectOne('/api/auth/me').flush(user);

    expect(await first).toEqual(user);
    expect(await second).toEqual(user);
  });

  it('asks again after a shared request fails, rejecting every caller of the failed one', async () => {
    const auth = TestBed.inject(AuthService);

    const first = auth.loadCurrentUser();
    const second = auth.loadCurrentUser();
    httpTesting.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await expect(first).rejects.toBeDefined();
    await expect(second).rejects.toBeDefined();

    const retry = auth.loadCurrentUser();
    httpTesting.expectOne('/api/auth/me').flush(user);

    expect(await retry).toEqual(user);
  });

  it('sends a logged-in user away from the login page', async () => {
    expect(await navigateAnsweringMe('/login', (me) => me.flush(user))).toBe('/');
  });

  it('asks the API only once per load', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));

    await router.navigateByUrl('/login');

    httpTesting.expectNone('/api/auth/me');
    expect(router.url).toBe('/');
  });

  it('goes back to the login page when another call answers 401', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));

    TestBed.inject(HttpClient)
      .get('/api/sessions')
      .subscribe({ error: () => undefined });
    httpTesting.expectOne('/api/sessions').flush(null, { status: 401, statusText: 'Unauthorized' });
    // The interceptor starts the navigation without waiting for it, after IndexedDB says nothing waits to be sent.
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
    expect(router.url).toBe('/login');
  });

  it('logs out through the API, then shows the login page', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));

    const logout = TestBed.inject(AuthService).logout();
    const request = httpTesting.expectOne('/api/auth/logout');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
    await logout;

    expect(router.url).toBe('/login');
    expect(await TestBed.inject(OfflineStore).readRememberedUser()).toBeNull();
  });

  describe('with session data on the device', () => {
    const someoneElse = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e02', email: 'other@example.com' };
    const session: SessionResponse = {
      id: '3b000000-0000-4000-8000-000000000001',
      version: 0,
      startedAt: '2026-11-22T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      finishedAt: null,
      routineId: '7a1c2b3d-0000-4000-8000-000000000001',
      routineName: 'Legs',
      planName: null,
      planEntryId: null,
      exercises: [],
    };
    // IndexedDB answers on real timers.
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

    async function storeUnsentSession() {
      await TestBed.inject(OfflineStore).writeLiveSession({
        userId: user.id,
        session,
        start: null,
        prefills: [],
        unsaved: true,
      });
    }

    function answer401() {
      TestBed.inject(HttpClient)
        .put('/api/sessions/x', {})
        .subscribe({ error: () => undefined });
      httpTesting.expectOne('/api/sessions/x').flush(null, { status: 401, statusText: 'Unauthorized' });
    }

    it('keeps the page and the user when the login ends with unsent data, until the user logs in again', async () => {
      await navigateAnsweringMe('/', (me) => me.flush(user));
      await storeUnsentSession();
      const auth = TestBed.inject(AuthService);

      answer401();
      await settle();

      expect(auth.loginExpired()).toBe(true);
      expect(auth.currentUser()).toEqual(user);
      expect(router.url).toBe('/');

      const login = auth.login({ email: user.email, password: 'correct-horse-battery' });
      httpTesting.expectOne('/api/auth/login').flush(user);
      await login;

      expect(auth.loginExpired()).toBe(false);
      expect(await TestBed.inject(OfflineStore).readLiveSession(user.id)).not.toBeNull();
    });

    it("deletes the previous user's data when someone else logs in", async () => {
      await navigateAnsweringMe('/', (me) => me.flush(user));
      await storeUnsentSession();
      const auth = TestBed.inject(AuthService);
      answer401();
      await settle();

      const login = auth.login({ email: someoneElse.email, password: 'correct-horse-battery' });
      httpTesting.expectOne('/api/auth/login').flush(someoneElse);
      await login;

      expect(auth.currentUser()).toEqual(someoneElse);
      expect(auth.loginExpired()).toBe(false);
      // Read as the previous user: their record would be found if it were still there.
      expect(await TestBed.inject(OfflineStore).readLiveSession(user.id)).toBeNull();
      expect(await TestBed.inject(OfflineStore).hasUnsent(user.id)).toBe(false);
    });
  });
});
