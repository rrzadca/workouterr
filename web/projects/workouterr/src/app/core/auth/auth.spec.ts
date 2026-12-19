import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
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

  it('shows the unreachable page while the API is being deployed, also after a load that went in', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));
    // A new page load, with Caddy answering for an API that is down.
    TestBed.inject(AuthService).forgetCurrentUser();

    expect(
      await navigateAnsweringMe('/login', (me) => me.flush(null, { status: 502, statusText: 'Bad Gateway' })),
    ).toBe('/unreachable');
    expect(TestBed.inject(AuthService).currentUser()).toBeUndefined();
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
    // The interceptor starts the navigation without waiting for it.
    await new Promise((resolve) => setTimeout(resolve));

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
    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
  });

  it('shows the login page when a session save answers 401, and lets the user back in', async () => {
    await navigateAnsweringMe('/', (me) => me.flush(user));
    const auth = TestBed.inject(AuthService);

    TestBed.inject(HttpClient)
      .put('/api/sessions/3b000000-0000-4000-8000-000000000001', {})
      .subscribe({ error: () => undefined });
    httpTesting
      .expectOne('/api/sessions/3b000000-0000-4000-8000-000000000001')
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    await new Promise((resolve) => setTimeout(resolve));

    expect(auth.currentUser()).toBeNull();
    expect(router.url).toBe('/login');

    const login = auth.login({ email: user.email, password: 'correct-horse-battery' });
    httpTesting.expectOne('/api/auth/login').flush(user);
    await login;

    expect(auth.currentUser()).toEqual(user);
  });
});
