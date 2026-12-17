import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SessionPreloadResponse } from '@workouterr/api-client';
import { AuthService } from '../../../core/auth/auth';
import { SessionPreload } from './session-preload';

// One request at a time, and a history edit made while one is on its way gets the next one (its answer may predate
// the edit). IndexedDB answers on real timers, so the spec waits for requests in a short polling loop.
describe('SessionPreload.refresh', () => {
  const userId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';
  const preloadNamed = (name: string): SessionPreloadResponse => ({
    routines: [{ id: '6a0f9d1c-1b2e-4c3d-8e4f-5a6b7c8d9e01', name, description: null, isArchived: false, entries: [] }],
    exercises: [],
    activePlan: null,
    history: [],
  });

  let preload: SessionPreload;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: signal({ id: userId }), loginExpired: signal(false) } },
      ],
    });
    preload = TestBed.inject(SessionPreload);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const isPreload = (request: HttpRequest<unknown>) => request.url === '/api/sessions/preload';

  // The preload requests not answered yet, once IndexedDB has had time to move on.
  async function openRequests() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return http.match(isPreload);
  }

  it('shares the request on its way with a plain call', async () => {
    const first = preload.refresh();
    const second = preload.refresh();

    const requests = await openRequests();
    expect(requests).toHaveLength(1);
    requests[0].flush(preloadNamed('Push day'));

    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(await openRequests()).toHaveLength(0);
  });

  it('asks again after the request on its way for a call after a change, sharing that one', async () => {
    const first = preload.refresh();
    const afterEdit = preload.refresh({ afterChange: true });
    const afterAnotherEdit = preload.refresh({ afterChange: true });

    const before = await openRequests();
    expect(before).toHaveLength(1);
    before[0].flush(preloadNamed('Before the edit'));
    expect(await first).toBe(true);

    const after = await openRequests();
    expect(after).toHaveLength(1);
    after[0].flush(preloadNamed('After the edit'));

    expect(await afterEdit).toBe(true);
    expect(await afterAnotherEdit).toBe(true);
    expect(preload.preload()?.routines[0].name).toBe('After the edit');
    expect(await openRequests()).toHaveLength(0);
  });

  it('asks at once for a call after a change when nothing is on its way', async () => {
    const afterEdit = preload.refresh({ afterChange: true });

    const requests = await openRequests();
    expect(requests).toHaveLength(1);
    requests[0].flush(preloadNamed('Push day'));

    expect(await afterEdit).toBe(true);
    expect(await openRequests()).toHaveLength(0);
  });
});
