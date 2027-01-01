import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import type { ActivityRecordingResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { FakeRecordingLineChart } from '../../charts/charts.testing';
import { ActivityRecording } from './activity-recording';
import { recordingWithoutHeartRate, rideRecording, useFakeRecordingLineChart } from './activity-recording.testing';

const activityId = '9e9e9e9e-0000-4000-8000-000000000001';

// Task 124
describe('ActivityRecording', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configurePageTests();
    await useFakeRecordingLineChart();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  const request = () => httpTesting.expectOne(`/api/activities/${activityId}/recording`);

  // With its request still open.
  async function open() {
    const fixture = TestBed.createComponent(ActivityRecording);
    fixture.componentRef.setInput('activityId', activityId);
    const screen = screenOf(fixture);
    await screen.untilAsked();
    const element = fixture.nativeElement as HTMLElement;
    const wordsOf = (part: Element | null) => part?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    return {
      ...screen,
      fixture,
      element,
      title: () => wordsOf(element.querySelector('h3')),
      reading: () => wordsOf(element.querySelector('[data-testid="recording-reading"]')),
      sentence: () => wordsOf(element.querySelector('.sr-only')),
      message: () => wordsOf(element.querySelector('[role="alert"]')),
      spinner: () => element.querySelector('rad-spinner'),
      drawing: () =>
        fixture.debugElement.query(By.directive(FakeRecordingLineChart))?.componentInstance as
          FakeRecordingLineChart | undefined,
      async tryAgain() {
        [...element.querySelectorAll('button')].find((button) => wordsOf(button) === 'Try again')!.click();
        await screen.untilAsked();
      },
    };
  }

  async function openWith(recording: ActivityRecordingResponse) {
    const screen = await open();
    request().flush(recording);
    await screen.settle();
    return screen;
  }

  // AC-1
  it('keeps the place with a spinner under the title, then draws the heart rate', async () => {
    const { title, spinner, drawing, settle } = await open();
    expect(title()).toBe('Heart rate');
    expect(spinner()).not.toBeNull();
    expect(drawing()).toBeUndefined();

    request().flush(rideRecording);
    await settle();

    expect(title()).toBe('Heart rate');
    expect(spinner()).toBeNull();
    expect(
      drawing()!
        .line()
        .moments.map(({ value }) => value),
    ).toEqual([100, 92, 142, 171, 120]);
    expect(drawing()!.line().lastSeconds).toBe(7500);
    expect(drawing()!.valueAxis()).toEqual({ min: 80, max: 180, interval: 20 });
    expect(drawing()!.colourToken()).toBe('--chart-red');
    expect(drawing()!.formatValue()(80)).toBe('80 bpm');
  });

  // AC-3: hidden whole, so it takes no room between its neighbours either.
  it.each(['without any heart rate', 'that is gone by then'])('shows nothing for a recording %s', async (kind) => {
    const { element, settle, title, message, sentence } = await open();
    expect(element.classList).not.toContain('hidden');
    if (kind === 'without any heart rate') {
      request().flush(recordingWithoutHeartRate);
    } else {
      request().flush(null, { status: 404, statusText: 'Not Found' });
    }
    await settle();

    expect(element.classList).toContain('hidden');
    expect(title()).toBeNull();
    expect(message()).toBeNull();
    expect(sentence()).toBeNull();
  });

  // AC-4
  it('says so when the recording fails, and asks for it again', async () => {
    const { settle, message, title, tryAgain, spinner, drawing } = await open();
    request().flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(title()).toBe('Heart rate');
    expect(message()).toBe("Couldn't load the chart.");
    expect(spinner()).toBeNull();

    await tryAgain();
    expect(message()).toBeNull();
    expect(spinner()).not.toBeNull();
    request().flush(rideRecording);
    await settle();
    expect(message()).toBeNull();
    expect(drawing()).toBeDefined();
  });

  // AC-9 and AC-16
  it.each([
    {
      language: 'en',
      title: 'Heart rate',
      reading: '1:02:15 · 142 bpm',
      sentence: 'Heart rate from 92 to 171 bpm, over 2 h 5 min. Lowest at 0:01:10, highest at 1:24:30.',
    },
    {
      language: 'pl',
      title: 'Tętno',
      reading: '1:02:15 · 142 ud./min',
      sentence: 'Tętno od 92 do 171 ud./min w ciągu 2 godz. 5 min. Najniższe po 0:01:10, najwyższe po 1:24:30.',
    },
  ] as const)('writes the marked moment and the sentence ($language)', async ({ language, ...texts }) => {
    TestBed.inject(TranslocoService).setActiveLang(language);
    await TestBed.inject(LanguageService).use(language);
    const { fixture, element, title, reading, sentence, drawing } = await openWith(rideRecording);
    expect(title()).toBe(texts.title);
    expect(sentence()).toBe(texts.sentence);
    expect(reading()).toBeNull();

    drawing()!.markedSeconds.set(3735);
    await fixture.whenStable();
    expect(reading()).toBe(texts.reading);
    expect(element.querySelector('[data-testid="recording-reading"]')!.getAttribute('aria-hidden')).toBe('true');

    drawing()!.markedSeconds.set(null);
    await fixture.whenStable();
    expect(reading()).toBeNull();
  });
});

// A deploy took away the drawing's file.
it('offers a reload when the drawing can not be loaded', async () => {
  configurePageTests();
  const reload = vi.fn();
  TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Manual,
    providers: [{ provide: reloadPage, useValue: reload }],
  });
  await useFakeRecordingLineChart();
  const fixture = TestBed.createComponent(ActivityRecording);
  fixture.componentRef.setInput('activityId', activityId);
  const screen = screenOf(fixture);
  await screen.untilAsked();
  TestBed.inject(HttpTestingController).expectOne(`/api/activities/${activityId}/recording`).flush(rideRecording);
  await screen.settle();
  await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Error);

  expect(screen.alert()).toBe("Couldn't draw the chart.");
  await screen.clickButton('Reload the page');
  expect(reload).toHaveBeenCalledOnce();
  vi.useRealTimers();
});
