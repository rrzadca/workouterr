import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccountSettingsService } from '../../settings/account-settings';
import { RestSound } from './rest-sound';
import { RestTimer } from './rest-timer';

const sessionId = '00000000-0000-4000-8000-000000000001';

describe('RestTimer', () => {
  let visibility: DocumentVisibilityState;
  let restTimerSound: ReturnType<typeof signal<boolean>>;
  let sound: { prepare: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-11-29T10:00:00Z') });
    localStorage.clear();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    restTimerSound = signal(true);
    sound = { prepare: vi.fn(), play: vi.fn() };
    configure();
  });

  function configure() {
    TestBed.configureTestingModule({
      providers: [
        { provide: RestSound, useValue: sound },
        {
          provide: AccountSettingsService,
          useValue: { settings: { hasValue: () => true, value: () => ({ restTimerSound: restTimerSound() }) } },
        },
      ],
    });
  }

  // A new page load: a new timer, which reads what the last one stored.
  function reload() {
    TestBed.resetTestingModule();
    configure();
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const timer = () => TestBed.inject(RestTimer);

  // The tab hidden for a while: timers don't run (Safari holds them back), only the clock moves on. Then it shows.
  function hideFor(milliseconds: number) {
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    vi.setSystemTime(Date.now() + milliseconds);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('counts down from the rest time and ends with the cue and the sound', () => {
    timer().start(sessionId, 90);
    expect(timer().remainingSeconds()).toBe(90);
    expect(sound.prepare).toHaveBeenCalled();

    vi.advanceTimersByTime(30_000);
    expect(timer().remainingSeconds()).toBe(60);
    // Rounded up: 0:00 only once the rest is over.
    vi.advanceTimersByTime(59_500);
    expect(timer().remainingSeconds()).toBe(1);
    expect(timer().cueShown()).toBe(false);

    vi.advanceTimersByTime(500);
    expect(timer().rest()).toBeNull();
    expect(timer().cueShown()).toBe(true);
    expect(sound.play).toHaveBeenCalledTimes(1);

    timer().dismissCue();
    vi.advanceTimersByTime(60_000);
    expect(timer().cueShown()).toBe(false);
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('shows the cue without the sound when the account has it off', () => {
    restTimerSound.set(false);
    timer().start(sessionId, 10);
    vi.advanceTimersByTime(10_000);

    expect(timer().cueShown()).toBe(true);
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('is correct after the tab was hidden, from its end time', () => {
    timer().start(sessionId, 90);

    hideFor(40_000);
    expect(timer().remainingSeconds()).toBe(50);
    expect(timer().cueShown()).toBe(false);

    // The end passed while hidden: the cue shows as soon as the page does.
    hideFor(120_000);
    expect(timer().rest()).toBeNull();
    expect(timer().cueShown()).toBe(true);
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('restarts from the latest set when one is logged during a rest', () => {
    timer().start(sessionId, 90);
    vi.advanceTimersByTime(60_000);

    timer().start(sessionId, 120);
    expect(timer().remainingSeconds()).toBe(120);
    expect(timer().rest()?.totalSeconds).toBe(120);
  });

  it('adds and takes 15 s off this rest only; taken past zero, the rest is over', () => {
    timer().start(sessionId, 60);
    timer().adjust(15);
    expect(timer().remainingSeconds()).toBe(75);
    expect(timer().rest()?.totalSeconds).toBe(75);

    timer().adjust(-15);
    timer().adjust(-15);
    expect(timer().remainingSeconds()).toBe(45);

    vi.advanceTimersByTime(40_000);
    timer().adjust(-15);
    expect(timer().rest()).toBeNull();
    expect(timer().cueShown()).toBe(true);
  });

  it('skips without the cue or the sound', () => {
    timer().start(sessionId, 60);
    timer().skip();
    vi.advanceTimersByTime(120_000);

    expect(timer().rest()).toBeNull();
    expect(timer().cueShown()).toBe(false);
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('starts no rest for a rest time of 0 s, ending the one in progress', () => {
    timer().start(sessionId, 60);
    timer().start(sessionId, 0);

    expect(timer().rest()).toBeNull();
    vi.advanceTimersByTime(120_000);
    expect(timer().cueShown()).toBe(false);
  });

  it('carries on after a reload', () => {
    timer().start(sessionId, 90);
    vi.advanceTimersByTime(30_000);

    reload();
    expect(timer().remainingSeconds()).toBe(60);
    vi.advanceTimersByTime(20_000);
    expect(timer().remainingSeconds()).toBe(40);
  });

  it('ends a rest that ended during a reload with the cue', () => {
    timer().start(sessionId, 90);

    // The page is gone while the rest ends: the next load reads it.
    reload();
    vi.setSystemTime(Date.now() + 120_000);
    expect(timer().rest()).toBeNull();
    expect(timer().cueShown()).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  it('drops a rest that belongs to another session', () => {
    timer().start(sessionId, 90);

    timer().keepOnlyFor(sessionId);
    expect(timer().remainingSeconds()).toBe(90);

    timer().keepOnlyFor(null);
    expect(timer().rest()).toBeNull();
    vi.advanceTimersByTime(120_000);
    expect(timer().cueShown()).toBe(false);
  });
});
