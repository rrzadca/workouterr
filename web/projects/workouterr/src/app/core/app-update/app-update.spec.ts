import { TestBed } from '@angular/core/testing';
import { provideServiceWorker, SwUpdate } from '@angular/service-worker';
import { ClientVersionService } from '../api/client-version';
import { AppUpdate, reloadPage } from './app-update';
import { FakeSwUpdate, provideFakeSwUpdate } from './fake-sw-update';

describe('AppUpdate', () => {
  let reloadPageSpy: ReturnType<typeof vi.fn<() => void>>;

  function setUp(serviceWorker: FakeSwUpdate | null) {
    reloadPageSpy = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        serviceWorker ? provideFakeSwUpdate(serviceWorker) : provideServiceWorker('ngsw-worker.js', { enabled: false }),
        { provide: reloadPage, useValue: reloadPageSpy },
      ],
    });
    return TestBed.inject(AppUpdate);
  }

  it('has nothing to offer until the service worker has downloaded a new build', () => {
    const serviceWorker = new FakeSwUpdate();
    const appUpdate = setUp(serviceWorker);

    expect(appUpdate.updateReady()).toBe(false);
    expect(appUpdate.takeOffer()).toBe(false);

    serviceWorker.announceReady();

    expect(appUpdate.updateReady()).toBe(true);
  });

  it('offers a new build once per page load', () => {
    const serviceWorker = new FakeSwUpdate();
    const appUpdate = setUp(serviceWorker);
    serviceWorker.announceReady();

    expect(appUpdate.takeOffer()).toBe(true);
    expect(appUpdate.takeOffer()).toBe(false);
  });

  it('marks the build outdated when the service worker can no longer serve it', () => {
    const serviceWorker = new FakeSwUpdate();
    setUp(serviceWorker);

    serviceWorker.announceUnrecoverable();

    expect(TestBed.inject(ClientVersionService).isOutdated()).toBe(true);
  });

  it('has the newest build downloaded before reloading, so the reload opens it', async () => {
    const serviceWorker = new FakeSwUpdate();
    const appUpdate = setUp(serviceWorker);
    let checksWhenReloaded = 0;
    reloadPageSpy.mockImplementation(() => (checksWhenReloaded = serviceWorker.updateChecks));

    await appUpdate.reload();

    expect(reloadPageSpy).toHaveBeenCalledOnce();
    expect(checksWhenReloaded).toBe(1);
  });

  it('still reloads when the update check fails, as without a connection', async () => {
    const serviceWorker = new FakeSwUpdate();
    serviceWorker.checkForUpdate = () => Promise.reject(new Error('Failed to fetch'));
    const appUpdate = setUp(serviceWorker);

    await appUpdate.reload();

    expect(reloadPageSpy).toHaveBeenCalledOnce();
  });

  it('only reloads with the service worker off (development)', async () => {
    const appUpdate = setUp(null);

    expect(TestBed.inject(SwUpdate).isEnabled).toBe(false);
    await appUpdate.reload();

    expect(reloadPageSpy).toHaveBeenCalledOnce();
    expect(appUpdate.updateReady()).toBe(false);
  });
});
