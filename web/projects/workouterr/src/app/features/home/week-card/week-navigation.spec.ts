import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WeekNavigation } from './week-navigation';

// Days as `localDay` gives them: midnight UTC of the date.
const date = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

describe('WeekNavigation', () => {
  let navigation: WeekNavigation;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    // Midday on Sunday 20 December 2026, the same date in every time zone the tests may run in.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 20, 12) });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), WeekNavigation],
    });
    navigation = TestBed.inject(WeekNavigation);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  // Answers the week's request (it must be the one asked for) with no sessions.
  function answerWeek(from: string, to: string) {
    TestBed.tick();
    httpTesting.expectOne(`/api/sessions?from=${from}&to=${to}`).flush([]);
    TestBed.tick();
  }

  // The date changes with the page open: midday on Monday 21 December, seen when the page is shown again.
  function dateChangesToMonday() {
    vi.setSystemTime(new Date(2026, 11, 21, 12));
    navigation.updateNow();
  }

  it('on the current week, follows the date into the new week and reads it', () => {
    answerWeek('2026-12-14', '2026-12-20');

    dateChangesToMonday();

    answerWeek('2026-12-21', '2026-12-27');
    expect(navigation.monday()).toBe(date(2026, 12, 21));
    expect(navigation.isCurrent()).toBe(true);
  });

  it('on an earlier week, stays there while the next button and the current week follow the date', () => {
    answerWeek('2026-12-14', '2026-12-20');
    navigation.previous();
    answerWeek('2026-12-07', '2026-12-13');

    dateChangesToMonday();
    TestBed.tick();

    httpTesting.expectNone((request) => request.url === '/api/sessions');
    expect(navigation.monday()).toBe(date(2026, 12, 7));
    expect(navigation.isCurrent()).toBe(false);
    // The week that was current is now an earlier one: next goes there, and on from it to the current week.
    navigation.next();
    answerWeek('2026-12-14', '2026-12-20');
    expect(navigation.isCurrent()).toBe(false);
    navigation.next();
    answerWeek('2026-12-21', '2026-12-27');
    expect(navigation.isCurrent()).toBe(true);
  });

  it('reads the date again on every move', () => {
    answerWeek('2026-12-14', '2026-12-20');
    vi.setSystemTime(new Date(2026, 11, 21, 12));

    navigation.previous();

    // One week back from the new current week, not from the one the page opened on.
    answerWeek('2026-12-14', '2026-12-20');
    expect(navigation.monday()).toBe(date(2026, 12, 14));
  });

  it('never moves past the current week', () => {
    answerWeek('2026-12-14', '2026-12-20');

    navigation.next();
    TestBed.tick();

    httpTesting.expectNone((request) => request.url === '/api/sessions');
    expect(navigation.isCurrent()).toBe(true);
  });

  it('is first loaded once the first week answers or fails, and stays so while another week loads', async () => {
    expect(navigation.firstLoadDone()).toBe(false);
    TestBed.tick();
    httpTesting
      .expectOne('/api/sessions?from=2026-12-14&to=2026-12-20')
      .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    // The resource takes in an error a task later than an answer.
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    expect(navigation.firstLoadDone()).toBe(true);
    expect(navigation.sessions()).toEqual([]);

    navigation.previous();
    TestBed.tick();

    expect(navigation.loading()).toBe(true);
    expect(navigation.firstLoadDone()).toBe(true);
    httpTesting.expectOne('/api/sessions?from=2026-12-07&to=2026-12-13').flush([]);
  });
});
