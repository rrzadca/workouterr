import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, computed, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { GarminEarlierRecordingsFailure, GarminEarlierRecordingsResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { GarminService } from '../garmin';
import { EarlierRecordingsSection } from './earlier-recordings-section';

// The card's part in it: the section gets what the service holds.
@Component({
  imports: [EarlierRecordingsSection],
  template: `@if (recordings(); as recordings) {
    <app-earlier-recordings-section [recordings]="recordings" />
  }`,
})
class Host {
  private readonly garmin = inject(GarminService);
  protected readonly recordings = computed(() =>
    this.garmin.status.hasValue() ? this.garmin.status.value().connection?.earlierRecordings : null,
  );
}

describe('EarlierRecordingsSection', () => {
  const startRequest = { method: 'POST', url: '/api/garmin/earlier-recordings' };
  const statusRequest = { method: 'GET', url: '/api/garmin/connection' };
  const minute = 60_000;
  const notStarted: GarminEarlierRecordingsResponse = {
    archiveActivities: 1157,
    inGarmin: 0,
    stored: 0,
    waiting: 0,
    givenUp: 0,
    pausedUntil: null,
  };
  const halfway = { ...notStarted, inGarmin: 431, stored: 128, waiting: 300, givenUp: 3 };
  const finished = { ...halfway, stored: 428, waiting: 0 };
  let httpTesting: HttpTestingController;
  let isHidden: boolean;

  beforeEach(() => {
    isHidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => isHidden);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const answer = (earlierRecordings: GarminEarlierRecordingsResponse) => ({
    connection: { lastSyncedAt: null, lastSyncFailed: false, needsNewKey: false, earlierRecordings },
  });

  async function render(recordings: GarminEarlierRecordingsResponse) {
    const loading = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;
    const fixture = TestBed.createComponent(Host);
    // The focus is only on what the document holds.
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    httpTesting.expectOne(statusRequest).flush(answer(recordings));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    return {
      text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      alert: () => element.querySelector('[role="alert"]')?.textContent?.trim(),
      bar: () => element.querySelector('progress'),
      heading: () => element.querySelector('h3'),
      buttons: () => loader.getAllHarnesses(RadButtonHarness.with({ text: 'Get from Garmin' })),
      settle,
      passMinutes: async (minutes: number) => {
        vi.advanceTimersByTime(minutes * minute);
        await settle();
      },
      setHidden: async (hidden: boolean) => {
        isHidden = hidden;
        document.dispatchEvent(new Event('visibilitychange'));
        await settle();
      },
      answerRefresh: async (next: GarminEarlierRecordingsResponse) => {
        httpTesting.expectOne(statusRequest).flush(answer(next));
        await settle();
      },
      leave: () => fixture.destroy(),
    };
  }

  it('offers only the button before anything was started', async () => {
    const { text, bar, buttons } = await render(notStarted);

    expect(await buttons()).toHaveLength(1);
    expect(bar()).toBeNull();
    expect(text()).not.toMatch(/\d/);
  });

  it('shows how far it is, without the button, while something waits', async () => {
    const { text, bar, heading, buttons } = await render(halfway);

    expect(text()).toContain('128 of 431 activities have their map and charts.');
    expect(text()).toContain('Garmin has 431 of your 1,157 activities from the Strava archive.');
    expect(text()).not.toContain('asked for a pause');
    expect(await buttons()).toEqual([]);
    expect([bar()?.value, bar()?.max]).toEqual([128, 431]);
    expect(bar()?.getAttribute('aria-labelledby')).toBe(heading()?.id);
  });

  it('says when the downloads go on after a pause', async () => {
    const pausedUntil = new Date(2027, 0, 2, 16, 10).toISOString();
    const { text } = await render({ ...halfway, pausedUntil });

    expect(text()).toContain('Garmin asked for a pause. The rest goes on after Jan 2, 2027, 4:10 PM.');
  });

  it('has the button again at the end, with the count and the files given up', async () => {
    const { text, bar, buttons } = await render(finished);

    expect(await buttons()).toHaveLength(1);
    expect(bar()).toBeNull();
    expect(text()).toContain('428 of 431 activities have their map and charts.');
    expect(text()).toContain('Garmin has no usable file for 3 of them.');
  });

  it('names no given up files when there are none', async () => {
    const { text } = await render({ ...finished, stored: 431, givenUp: 0 });

    expect(text()).not.toContain('no usable file');
  });

  it('starts, and the progress takes the place of the button, with the focus on the title', async () => {
    const { bar, heading, buttons, settle } = await render(notStarted);
    const [button] = await buttons();

    await button.click();
    expect(await button.isLoading()).toBe(true);
    httpTesting.expectOne(startRequest).flush(answer({ ...halfway, stored: 0, waiting: 431, givenUp: 0 }));
    await settle();

    expect(await buttons()).toEqual([]);
    expect(bar()?.value).toBe(0);
    expect(document.activeElement).toBe(heading());
  });

  it('says when Garmin has none of them', async () => {
    const { text, buttons, settle } = await render(notStarted);

    await (await buttons())[0].click();
    httpTesting.expectOne(startRequest).flush(answer(notStarted));
    await settle();

    expect(text()).toContain('Garmin has none of your activities from the Strava archive.');
    expect(await buttons()).toHaveLength(1);
  });

  it.each<[GarminEarlierRecordingsFailure, string]>([
    ['KEY_REFUSED', 'Garmin no longer accepts the API key'],
    ['PAUSED', 'Garmin asked for a pause'],
    ['GARMIN_UNREACHABLE', "Garmin can't be reached"],
    ['UNREADABLE', "Garmin's answer can't be read"],
  ])('says why it could not start: %s', async (reason, message) => {
    const { alert, buttons, settle } = await render(notStarted);

    await (await buttons())[0].click();
    httpTesting.expectOne(startRequest).flush({ status: 409, reason }, { status: 409, statusText: 'Conflict' });
    await settle();

    expect(alert()).toContain(message);
    expect(alert()).toContain('Nothing was changed.');
  });

  it('says when a start could not reach Workouterr, and drops the message at the next one', async () => {
    const { alert, buttons, settle } = await render(notStarted);

    await (await buttons())[0].click();
    httpTesting.expectOne(startRequest).error(new ProgressEvent('error'));
    await settle();
    expect(alert()).toBe(english.settings.unreachable);

    await (await buttons())[0].click();
    expect(alert()).toBeUndefined();
    httpTesting.expectOne(startRequest).flush(answer(halfway));
    await settle();
    expect(alert()).toBeUndefined();
  });

  it('reads the count again each minute, until nothing waits', async () => {
    const { text, passMinutes, answerRefresh } = await render(halfway);

    await passMinutes(0.9);
    httpTesting.expectNone(statusRequest);
    await passMinutes(0.1);
    await answerRefresh({ ...halfway, stored: 131, waiting: 297 });
    expect(text()).toContain('131 of 431');

    // A new count doesn't start the minute again.
    await passMinutes(1);
    await answerRefresh(finished);
    await passMinutes(5);
    httpTesting.expectNone(statusRequest);
  });

  it('reads nothing while nothing waits, or after the page was left', async () => {
    const { passMinutes, setHidden, answerRefresh, leave } = await render(finished);
    await passMinutes(5);
    await setHidden(true);
    await setHidden(false);
    httpTesting.expectNone(statusRequest);

    TestBed.inject(GarminService).status.set(answer(halfway));
    await passMinutes(0);
    await passMinutes(1);
    await answerRefresh(halfway);
    leave();
    vi.advanceTimersByTime(5 * minute);
    httpTesting.expectNone(statusRequest);
  });

  it('reads nothing in a hidden tab, and at once when it is seen again', async () => {
    const { text, passMinutes, setHidden, answerRefresh } = await render(halfway);

    await setHidden(true);
    await passMinutes(60);
    httpTesting.expectNone(statusRequest);

    await setHidden(false);
    await answerRefresh({ ...halfway, stored: 146, waiting: 282 });
    expect(text()).toContain('146 of 431');
    await passMinutes(1);
    await answerRefresh(halfway);
  });

  it('keeps what it shows when a reading fails, and reads again a minute later', async () => {
    const { text, alert, settle, passMinutes, answerRefresh } = await render(halfway);

    await passMinutes(1);
    httpTesting.expectOne(statusRequest).error(new ProgressEvent('error'));
    await settle();
    expect(text()).toContain('128 of 431');
    expect(alert()).toBeUndefined();

    await passMinutes(1);
    await answerRefresh({ ...halfway, stored: 131, waiting: 297 });
    expect(text()).toContain('131 of 431');
  });

  it('drops a reading that a sync has overtaken', async () => {
    const { text, settle, passMinutes } = await render(halfway);

    await passMinutes(1);
    const reading = httpTesting.expectOne(statusRequest);
    const syncing = TestBed.inject(GarminService).sync();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/garmin/sync' })
      .flush(answer({ ...halfway, stored: 131, waiting: 297 }));
    await syncing;
    reading.flush(answer(halfway));
    await settle();

    expect(text()).toContain('131 of 431');
  });
});
