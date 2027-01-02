import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslocoConfig, TranslocoService } from '@jsverse/transloco';
import type { ActivityRecordingResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { FakeRecordingLineChart } from '../../charts/charts.testing';
import { ActivityRecording } from './activity-recording';
import {
  FakeActivityMap,
  recordedPoint,
  recordingOf,
  recordingWithoutValues,
  rideRecording,
  useFakeDrawings,
} from './activity-recording.testing';

const activityId = '9e9e9e9e-0000-4000-8000-000000000001';

// Tasks 124, 125 and 126
describe('ActivityRecording', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configurePageTests();
    TestBed.configureTestingModule({
      providers: [
        // The language can change while the activity is open, as in the app.
        provideTranslocoConfig({ availableLangs: ['en', 'pl'], defaultLang: 'en', reRenderOnLangChange: true }),
      ],
    });
    await useFakeDrawings();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  const request = () => httpTesting.expectOne(`/api/activities/${activityId}/recording`);

  // With its request still open.
  async function open(sportType: string | null = 'Ride') {
    const fixture = TestBed.createComponent(ActivityRecording);
    fixture.componentRef.setInput('activityId', activityId);
    fixture.componentRef.setInput('sportType', sportType);
    const screen = screenOf(fixture);
    await screen.untilAsked();
    const element = fixture.nativeElement as HTMLElement;
    const wordsOf = (part: Element | null) => part?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    const wordsOfAll = (selector: string) => [...element.querySelectorAll(selector)].map(wordsOf);
    return {
      ...screen,
      fixture,
      element,
      titles: () => wordsOfAll('h3'),
      readings: () => wordsOfAll('[data-testid="recording-reading"]'),
      sentences: () => wordsOfAll('.sr-only'),
      message: () => wordsOf(element.querySelector('[role="alert"]')),
      spinners: () => element.querySelectorAll('rad-spinner').length,
      // The buttons that collapse the charts, by their names, each with whether its chart is expanded.
      arrows: () =>
        Object.fromEntries(
          [...element.querySelectorAll('[data-testid="recorded-value"] button')].map((button) => [
            button.getAttribute('aria-label'),
            button.getAttribute('aria-expanded'),
          ]),
        ),
      async tapArrow(name: string) {
        element.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click();
        await fixture.whenStable();
      },
      // The switches of the average lines, by their names, each with whether it is on.
      toggles: () =>
        Object.fromEntries(
          [...element.querySelectorAll<HTMLInputElement>('input[role="switch"]')].map((toggle) => [
            toggle.getAttribute('aria-label'),
            toggle.checked,
          ]),
        ),
      async tapToggle(name: string) {
        element.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!.click();
        await fixture.whenStable();
      },
      drawings: () =>
        fixture.debugElement
          .queryAll(By.directive(FakeRecordingLineChart))
          .map(({ componentInstance }) => componentInstance as FakeRecordingLineChart),
      map: () =>
        (fixture.debugElement.query(By.directive(FakeActivityMap))?.componentInstance as FakeActivityMap) ?? null,
      async tryAgain() {
        const buttons = [...element.querySelectorAll('button')].filter((button) => wordsOf(button) === 'Try again');
        expect(buttons).toHaveLength(1);
        buttons[0].click();
        await screen.untilAsked();
      },
    };
  }

  async function openWith(recording: ActivityRecordingResponse, sportType?: string) {
    const screen = await open(sportType);
    request().flush(recording);
    await screen.settle();
    // The map's deferred block opens after that, and has its inputs a render later.
    await screen.settle();
    return screen;
  }

  // Task 125, AC-1 and AC-13
  it('keeps one place with a spinner and no name of a value, then draws the four values of a ride', async () => {
    const { element, titles, spinners, drawings, settle } = await open();
    expect(titles()).toEqual([]);
    expect(element.textContent!.trim()).toBe('Loading the chart…');
    expect(spinners()).toBe(1);
    expect(drawings()).toEqual([]);

    request().flush(rideRecording);
    await settle();

    expect(titles()).toEqual(['Heart rate', 'Power', 'Cadence', 'Speed']);
    expect(spinners()).toBe(0);
    expect(drawings().map((drawing) => drawing.colourToken())).toEqual([
      '--chart-red',
      '--chart-square',
      '--chart-diamond',
      '--chart-triangle',
    ]);
    const [heartRate, power] = drawings();
    expect(heartRate.line().moments.map(({ value }) => value)).toEqual([100, 92, 142, 171, 120]);
    expect(heartRate.valueAxis()).toEqual({ min: 80, max: 180, interval: 20 });
    expect(heartRate.formatValue()(80)).toBe('80 bpm');
    expect(power.line().moments.map(({ value }) => value)).toEqual([150, 0, 200, 187, 612, 140]);
    // The same time along the bottom.
    expect(drawings().map((drawing) => drawing.line().lastSeconds)).toEqual([7500, 7500, 7500, 7500]);
  });

  // Task 125, AC-11
  it('tells every drawing the side labels of all of them', async () => {
    const { drawings } = await openWith(rideRecording);

    for (const drawing of drawings()) {
      expect(drawing.sideLabels()).toEqual(expect.arrayContaining(['180 bpm', '800 W', '100 rpm', '50 km/h']));
    }
  });

  // Task 125, AC-2
  it('draws only what was recorded', async () => {
    const walk = await openWith(
      recordingOf(recordedPoint(0, { heartRate: 100, cadence: 54, speed: 1.3 }), recordedPoint(10)),
      'Walk',
    );
    expect(walk.titles()).toEqual(['Heart rate', 'Cadence', 'Speed']);
    expect(walk.drawings()).toHaveLength(3);
  });

  it('draws the others without a heart rate', async () => {
    const ride = await openWith(recordingOf(recordedPoint(0, { power: 150, speed: 6 })));

    expect(ride.titles()).toEqual(['Power', 'Speed']);
    expect(ride.element.classList).not.toContain('hidden');
  });

  // Task 125, AC-3: hidden whole, so it takes no room between its neighbours either.
  it.each(['without any value', 'that is gone by then'])('shows nothing for a recording %s', async (kind) => {
    const { element, settle, message, spinners } = await open();
    expect(element.classList).not.toContain('hidden');
    if (kind === 'without any value') {
      request().flush(recordingWithoutValues);
    } else {
      request().flush(null, { status: 404, statusText: 'Not Found' });
    }
    await settle();

    expect(element.classList).toContain('hidden');
    expect(element.textContent!.trim()).toBe('');
    expect(message()).toBeNull();
    expect(spinners()).toBe(0);
  });

  // Task 125, AC-13. A second request would fail `expectOne`.
  it('says once that the recording failed, and asks for it again once for every chart', async () => {
    const { settle, message, titles, tryAgain, spinners, drawings } = await open();
    request().flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(titles()).toEqual([]);
    expect(message()).toBe("Couldn't load the chart.");
    expect(spinners()).toBe(0);

    await tryAgain();
    expect(message()).toBeNull();
    expect(spinners()).toBe(1);
    request().flush(rideRecording);
    await settle();
    expect(message()).toBeNull();
    expect(drawings()).toHaveLength(4);
  });

  // Task 125, AC-9 and AC-10: the cadence is missing at 1:02:15.
  it.each([
    { language: 'en', readings: ['142 bpm', '187 W', '–', '27.4 km/h'] },
    { language: 'pl', readings: ['142 ud./min', '187 W', '–', '27,4 km/h'] },
  ] as const)('shares the moment marked on any chart ($language)', async ({ language, readings: texts }) => {
    TestBed.inject(TranslocoService).setActiveLang(language);
    await TestBed.inject(LanguageService).use(language);
    const { fixture, readings, drawings } = await openWith(rideRecording);
    expect(readings()).toEqual([]);

    for (const [index, marked] of drawings().entries()) {
      marked.markedSeconds.set(3735);
      await fixture.whenStable();
      expect(drawings().map((drawing) => drawing.markedSeconds())).toEqual([3735, 3735, 3735, 3735]);
      expect(readings()).toEqual(texts.map((text) => `1:02:15 · ${text}`));

      drawings()[(index + 1) % 4].markedSeconds.set(null);
      await fixture.whenStable();
      expect(drawings().map((drawing) => drawing.markedSeconds())).toEqual([null, null, null, null]);
      expect(readings()).toEqual([]);
    }
  });

  // Task 125, AC-10
  it('reads no pace where a run stood still', async () => {
    const { fixture, titles, readings, drawings } = await openWith(
      recordingOf(recordedPoint(0, { speed: 3.21 }), recordedPoint(10, { speed: 0 })),
      'Run',
    );
    expect(titles()).toEqual(['Pace']);

    drawings()[0].markedSeconds.set(10);
    await fixture.whenStable();
    expect(readings()).toEqual(['0:00:10 · –']);
  });

  // Task 125, AC-17
  it.each([
    { language: 'en', titles: ['Heart rate', 'Power', 'Cadence', 'Speed'], start: 'Power up to 612 W' },
    { language: 'pl', titles: ['Tętno', 'Moc', 'Kadencja', 'Prędkość'], start: 'Moc do 612 W' },
  ] as const)('gives a screen reader each title and sentence, not the readings ($language)', async (texts) => {
    TestBed.inject(TranslocoService).setActiveLang(texts.language);
    await TestBed.inject(LanguageService).use(texts.language);
    const { fixture, element, titles, sentences, drawings } = await openWith(rideRecording);
    expect(titles()).toEqual(texts.titles);
    expect(sentences()).toHaveLength(4);
    expect(sentences()[1]).toContain(texts.start);

    drawings()[0].markedSeconds.set(3735);
    await fixture.whenStable();
    const readings = [...element.querySelectorAll('[data-testid="recording-reading"]')];
    expect(readings.map((reading) => reading.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true', 'true']);
  });

  // Task 135
  describe('collapses and expands each chart', () => {
    const averages = { averageHeartRate: 124, averagePower: 258, averageCadence: 88, averageSpeed: 7.5 };
    const track = [
      { latitude: 50.06, longitude: 19.94 },
      { latitude: 49.99, longitude: 20.06 },
    ];
    const rideWithTrack: ActivityRecordingResponse = {
      stretches: rideRecording.stretches.map(({ points }, index) => ({
        points: points.map((point) => ({ ...point, ...track[index] })),
      })),
      ...averages,
    };
    const colours = {
      heartRate: '--chart-red',
      power: '--chart-square',
      cadence: '--chart-diamond',
      speed: '--chart-triangle',
    };
    const coloursOf = (drawings: FakeRecordingLineChart[]) => drawings.map((drawing) => drawing.colourToken());

    // AC-13
    it('has only the first one open under a map', async () => {
      const { arrows, drawings } = await openWith(rideWithTrack);

      expect(arrows()).toEqual({
        'Chart: Heart rate': 'true',
        'Chart: Power': 'false',
        'Chart: Cadence': 'false',
        'Chart: Speed': 'false',
      });
      expect(coloursOf(drawings())).toEqual([colours.heartRate]);
    });

    // AC-13
    it('has the next one open when there is no heart rate', async () => {
      const { arrows } = await openWith(
        recordingOf(
          recordedPoint(0, { ...track[0], power: 150, speed: 6 }),
          recordedPoint(10, { ...track[1], power: 160, speed: 6 }),
        ),
      );

      expect(arrows()).toEqual({ 'Chart: Power': 'true', 'Chart: Speed': 'false' });
    });

    // AC-13
    it.each([
      { name: 'without a track', recording: rideRecording, sport: 'Ride' },
      { name: 'of a virtual ride', recording: rideWithTrack, sport: 'VirtualRide' },
    ])('has all of them open $name', async ({ recording, sport }) => {
      const { arrows, drawings } = await openWith(recording, sport);

      expect(Object.values(arrows())).toEqual(['true', 'true', 'true', 'true']);
      expect(drawings()).toHaveLength(4);
    });

    // AC-14
    it('takes away the drawing alone, and brings it back', async () => {
      const { titles, sentences, drawings, arrows, tapArrow } = await openWith({ ...rideRecording, ...averages });
      const headers = ['Heart rate: avg 124 bpm', 'Power: avg 258 W', 'Cadence: avg 88 rpm', 'Speed: avg 27 km/h'];
      expect(titles()).toEqual(headers);
      const [heartRate, , cadence, speed] = drawings();

      await tapArrow('Chart: Power');
      expect(arrows()['Chart: Power']).toBe('false');
      // The others are the same ones, not new.
      expect(drawings()).toEqual([heartRate, cadence, speed]);
      expect(titles()).toEqual(headers);
      expect(sentences()).toHaveLength(4);
      // Opening it can't move the others: they have its labels already.
      expect(heartRate.sideLabels()).toContain('800 W');

      await tapArrow('Chart: Power');
      expect(arrows()['Chart: Power']).toBe('true');
      expect(coloursOf(drawings())).toEqual(Object.values(colours));
    });

    // AC-15
    it('reads the marked moment in every header, and marks a chart opened later', async () => {
      const { fixture, readings, drawings, tapArrow } = await openWith(rideWithTrack);
      drawings()[0].markedSeconds.set(3735);
      await fixture.whenStable();
      const texts = ['142 bpm', '187 W', '–', '27.4 km/h'].map((text) => `1:02:15 · ${text}`);
      expect(readings()).toEqual(texts);

      await tapArrow('Chart: Power');
      expect(drawings().map((drawing) => drawing.markedSeconds())).toEqual([3735, 3735]);

      // The one it was marked on.
      await tapArrow('Chart: Heart rate');
      expect(readings()).toEqual(texts);
      expect(drawings().map((drawing) => drawing.markedSeconds())).toEqual([3735]);
    });

    // AC-16 and AC-17
    it('keeps what the user opened in another language, which the buttons are named in', async () => {
      const { settle, arrows, tapArrow } = await openWith(rideWithTrack);
      await tapArrow('Chart: Heart rate');
      await tapArrow('Chart: Cadence');

      TestBed.inject(TranslocoService).setActiveLang('pl');
      await TestBed.inject(LanguageService).use('pl');
      await settle();

      expect(arrows()).toEqual({
        'Wykres: Tętno': 'false',
        'Wykres: Moc': 'false',
        'Wykres: Kadencja': 'true',
        'Wykres: Prędkość': 'false',
      });
    });
  });

  // Task 136
  describe('has a toggle for the average line of each chart', () => {
    const averages = { averageHeartRate: 124, averagePower: 258, averageCadence: 88, averageSpeed: 7.5 };
    const ride = { ...rideRecording, ...averages };
    const allOn = {
      'Show average value: Heart rate': true,
      'Show average value: Power': true,
      'Show average value: Cadence': true,
      'Show average value: Speed': true,
    };
    const heightsOf = (drawings: FakeRecordingLineChart[]) => drawings.map((drawing) => drawing.averageHeight());

    // AC-7
    it('on at first, with its line', async () => {
      const { toggles, drawings } = await openWith(ride);

      expect(toggles()).toEqual(allOn);
      expect(heightsOf(drawings())).toEqual([124, 258, 88, 27]);
    });

    // AC-8
    it('that hides and shows its own line alone', async () => {
      const { toggles, drawings, titles, tapToggle } = await openWith(ride);
      const headers = titles();
      const before = drawings();

      await tapToggle('Show average value: Power');
      expect(toggles()).toEqual({ ...allOn, 'Show average value: Power': false });
      expect(heightsOf(drawings())).toEqual([124, null, 88, 27]);
      expect(titles()).toEqual(headers);
      expect(titles()[1]).toBe('Power: avg 258 W');
      expect(drawings()).toEqual(before);

      await tapToggle('Show average value: Power');
      expect(toggles()).toEqual(allOn);
      expect(heightsOf(drawings())).toEqual([124, 258, 88, 27]);
    });

    // AC-9
    it('only while it is expanded, and as it was left', async () => {
      const { toggles, drawings, tapArrow, tapToggle } = await openWith(ride);
      await tapToggle('Show average value: Power');

      await tapArrow('Chart: Power');
      expect(Object.keys(toggles())).toEqual(Object.keys(allOn).filter((name) => !name.endsWith('Power')));

      await tapArrow('Chart: Power');
      expect(toggles()['Show average value: Power']).toBe(false);
      expect(heightsOf(drawings())).toEqual([124, null, 88, 27]);
    });

    // AC-10
    it('but not for a chart without an average', async () => {
      const old = await openWith(rideRecording);
      expect(old.toggles()).toEqual({});
      expect(old.element.textContent).not.toContain('Show average value');
      expect(heightsOf(old.drawings())).toEqual([null, null, null, null]);

      const some = await openWith({ ...ride, averagePower: null });
      expect(Object.keys(some.toggles())).toEqual(Object.keys(allOn).filter((name) => !name.endsWith('Power')));
      expect(heightsOf(some.drawings())).toEqual([124, null, 88, 27]);
    });

    // AC-11 and AC-12
    it('that stays off in another language, which it is named in', async () => {
      const { settle, element, toggles, tapToggle } = await openWith(ride);
      const textOnScreen = () => element.querySelector('rad-form-input-switch')!.textContent!.trim();
      expect(textOnScreen()).toBe('Show average value');
      await tapToggle('Show average value: Cadence');

      TestBed.inject(TranslocoService).setActiveLang('pl');
      await TestBed.inject(LanguageService).use('pl');
      await settle();

      expect(textOnScreen()).toBe('Pokaż średnią');
      expect(toggles()).toEqual({
        'Pokaż średnią: Tętno': true,
        'Pokaż średnią: Moc': true,
        'Pokaż średnią: Kadencja': false,
        'Pokaż średnią: Prędkość': true,
      });
    });
  });

  // Task 126
  describe('with positions', () => {
    const krakow = { latitude: 50.06, longitude: 19.94 };
    const wieliczka = { latitude: 49.99, longitude: 20.06 };
    const rideWithTrack = recordingOf(
      recordedPoint(0, { ...krakow, heartRate: 100 }),
      recordedPoint(10, { heartRate: 110 }),
      recordedPoint(20, { ...wieliczka, heartRate: 120 }),
    );

    // AC-1
    it('has a map of the track above the charts', async () => {
      const { element, map, drawings } = await openWith(rideWithTrack);

      expect(map()!.track().start).toEqual(krakow);
      expect(map()!.track().finish).toEqual(wieliczka);
      expect(drawings()).toHaveLength(1);
      const chart = element.querySelector('app-recording-line-chart')!;
      const position = element.querySelector('app-activity-map')!.compareDocumentPosition(chart);
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    // AC-1
    it('has the map alone without any value to draw', async () => {
      const { element, map, drawings, spinners } = await openWith(
        recordingOf(recordedPoint(0, krakow), recordedPoint(10, wieliczka)),
      );

      expect(map()).not.toBeNull();
      expect(element.classList).not.toContain('hidden');
      expect(drawings()).toEqual([]);
      expect(spinners()).toBe(0);
      expect(element.textContent!.trim()).toBe('');
    });

    // AC-2 and AC-3
    it.each([
      { name: 'one position', recording: recordingOf(recordedPoint(0, { ...krakow, power: 90 })), sport: 'Ride' },
      { name: 'a virtual ride', recording: rideWithTrack, sport: 'VirtualRide' },
      { name: 'a virtual run', recording: rideWithTrack, sport: 'VirtualRun' },
    ])('has the charts alone with $name', async ({ recording, sport }) => {
      const { element, map, drawings } = await openWith(recording, sport);

      expect(map()).toBeNull();
      expect(element.querySelector('[data-testid="map-place"]')).toBeNull();
      expect(drawings().length).toBeGreaterThan(0);
    });

    // AC-10
    it('tells the map the position of the moment marked on a chart', async () => {
      const { fixture, map, drawings } = await openWith(rideWithTrack);
      expect(map()!.markedPosition()).toBeNull();

      for (const [seconds, position] of [
        [20, wieliczka],
        [10, null],
        [0, krakow],
        [null, null],
      ] as const) {
        drawings()[0].markedSeconds.set(seconds);
        await fixture.whenStable();
        expect(map()!.markedPosition()).toEqual(position);
      }
    });
  });
});

// Task 126: the charts don't need the map's file.
it('still draws the charts when the map can not be loaded', async () => {
  configurePageTests();
  TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
  await useFakeDrawings();
  const fixture = TestBed.createComponent(ActivityRecording);
  fixture.componentRef.setInput('activityId', activityId);
  fixture.componentRef.setInput('sportType', 'Ride');
  const screen = screenOf(fixture);
  await screen.untilAsked();
  const element = fixture.nativeElement as HTMLElement;
  // Two values. Task 135, AC-13: the first alone is open, as with the map.
  TestBed.inject(HttpTestingController)
    .expectOne(`/api/activities/${activityId}/recording`)
    .flush(
      recordingOf(
        recordedPoint(0, { latitude: 50, longitude: 19, heartRate: 100, power: 150 }),
        recordedPoint(10, { latitude: 51, longitude: 19, heartRate: 100, power: 150 }),
      ),
    );
  await screen.settle();
  const [map, charts] = await fixture.getDeferBlocks();
  // Its place is kept while it loads.
  expect(element.querySelector('[data-testid="map-place"]')).not.toBeNull();
  await map.render(DeferBlockState.Error);
  await charts.render(DeferBlockState.Complete);

  expect(element.querySelector('[data-testid="map-place"]')).toBeNull();
  expect(screen.alert()).toBeUndefined();
  expect(element.querySelectorAll('[data-testid="recorded-value"]')).toHaveLength(2);
  expect(element.querySelectorAll('app-recording-line-chart')).toHaveLength(1);
  vi.useRealTimers();
});

// A deploy took away the drawing's file.
it('offers a reload when the drawing can not be loaded', async () => {
  configurePageTests();
  const reload = vi.fn();
  TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Manual,
    providers: [{ provide: reloadPage, useValue: reload }],
  });
  await useFakeDrawings();
  const fixture = TestBed.createComponent(ActivityRecording);
  fixture.componentRef.setInput('activityId', activityId);
  fixture.componentRef.setInput('sportType', 'Ride');
  const screen = screenOf(fixture);
  await screen.untilAsked();
  TestBed.inject(HttpTestingController).expectOne(`/api/activities/${activityId}/recording`).flush(rideRecording);
  await screen.settle();
  await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Error);

  expect(screen.alert()).toBe("Couldn't draw the chart.");
  // A screen reader doesn't need the drawing.
  expect((fixture.nativeElement as HTMLElement).textContent).toContain('Power up to 612 W');
  await screen.clickButton('Reload the page');
  expect(reload).toHaveBeenCalledOnce();
  vi.useRealTimers();
});
