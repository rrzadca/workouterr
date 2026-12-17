import { TestBed } from '@angular/core/testing';
import { ScreenWakeLock } from './screen-wake-lock';

// The browser's lock: released by the page, or by the browser itself when the page is hidden.
class FakeSentinel extends EventTarget {
  released = false;

  release() {
    this.released = true;
    this.dispatchEvent(new Event('release'));
    return Promise.resolve();
  }
}

describe('ScreenWakeLock', () => {
  let visibility: DocumentVisibilityState;
  let sentinels: FakeSentinel[];
  let request: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    sentinels = [];
    request = vi.fn(() => {
      const sentinel = new FakeSentinel();
      sentinels.push(sentinel);
      return Promise.resolve(sentinel);
    });
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'wakeLock');
  });

  // Lets the awaited request settle.
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const lock = () => TestBed.inject(ScreenWakeLock);

  it('keeps the screen on while wanted and lets it go after', async () => {
    lock().keepAwake(true);
    await settle();
    expect(request).toHaveBeenCalledWith('screen');
    expect(lock().held()).toBe(true);

    lock().keepAwake(false);
    expect(lock().held()).toBe(false);
    expect(sentinels[0].released).toBe(true);
  });

  it('asks again when the page shows after the browser let the lock go', async () => {
    lock().keepAwake(true);
    await settle();

    visibility = 'hidden';
    void sentinels[0].release();
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(lock().held()).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(lock().held()).toBe(true);
  });

  it('asks again on the next tap after a refusal', async () => {
    request.mockRejectedValueOnce(new DOMException('Not allowed', 'NotAllowedError'));
    lock().keepAwake(true);
    await settle();
    expect(lock().held()).toBe(false);

    document.dispatchEvent(new Event('pointerdown'));
    await settle();
    expect(lock().held()).toBe(true);
  });

  it("lets a lock go that arrives after it's no longer wanted", async () => {
    lock().keepAwake(true);
    lock().keepAwake(false);
    await settle();

    expect(lock().held()).toBe(false);
    expect(sentinels[0].released).toBe(true);
  });

  it('does nothing where the browser has no wake lock', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    lock().keepAwake(true);
    await settle();

    expect(lock().held()).toBe(false);
  });
});
