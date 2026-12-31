import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PageDate } from '../../../core/utils/page-date';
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
      providers: [provideHttpClient(), provideHttpClientTesting(), PageDate, WeekNavigation],
    });
    navigation = TestBed.inject(WeekNavigation);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  // The week's two requests (they must be the ones asked for).
  function requestsOf(from: string, to: string) {
    TestBed.tick();
    return {
      sessions: httpTesting.expectOne(`/api/sessions?from=${from}&to=${to}`),
      activities: httpTesting.expectOne(`/api/activities?from=${from}&to=${to}`),
    };
  }

  // Answers the week's requests with no sessions and no activities.
  function answerWeek(from: string, to: string) {
    const requests = requestsOf(from, to);
    requests.sessions.flush([]);
    requests.activities.flush([]);
    TestBed.tick();
  }

  const expectNoWeekRequest = () => {
    httpTesting.expectNone((request) => request.url === '/api/sessions' || request.url === '/api/activities');
  };

  // The resources take an answer or an error in a task later.
  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  async function fail(request: TestRequest) {
    request.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await settle();
  }

  const session = {
    id: '9e3f1a2b-0000-4000-8000-000000000001',
    version: 1,
    startedAt: '2026-12-16T11:00:00Z',
    timeZone: 'Europe/Warsaw',
    finishedAt: '2026-12-16T12:00:00Z',
    routineName: 'Push day',
    planName: null,
    loggedSets: 3,
    weightLifted: 960,
  };
  const activity = {
    id: '9e3f1a2b-0000-4000-8000-0000000000a1',
    name: 'Morning loop',
    sport: 'Ride',
    sportType: 'Ride',
    startedAt: '2026-12-19T09:02:03Z',
    localDate: '2026-12-19',
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
  };

  // The date changes with the page open: midday on Monday 21 December, seen when the page is shown again.
  function dateChangesToMonday() {
    vi.setSystemTime(new Date(2026, 11, 21, 12));
    TestBed.inject(PageDate).readAgain();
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

    expectNoWeekRequest();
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

    expectNoWeekRequest();
    expect(navigation.isCurrent()).toBe(true);
  });

  it('shows neither list until both have answered', async () => {
    const { sessions, activities } = requestsOf('2026-12-14', '2026-12-20');

    sessions.flush([session]);
    await settle();
    expect(navigation.loading()).toBe(true);
    expect(navigation.firstLoadDone()).toBe(false);
    expect(navigation.sessions()).toEqual([]);

    activities.flush([activity]);
    await settle();
    expect(navigation.loading()).toBe(false);
    expect(navigation.firstLoadDone()).toBe(true);
    expect(navigation.sessions()).toEqual([session]);
    expect(navigation.activities()).toEqual([activity]);
  });

  it('shows the one that answered when the other failed', async () => {
    const first = requestsOf('2026-12-14', '2026-12-20');
    first.sessions.flush([session]);
    await fail(first.activities);
    expect(navigation.loading()).toBe(false);
    expect(navigation.sessions()).toEqual([session]);
    expect(navigation.activities()).toEqual([]);

    navigation.previous();
    const second = requestsOf('2026-12-07', '2026-12-13');
    second.activities.flush([activity]);
    await fail(second.sessions);
    expect(navigation.loading()).toBe(false);
    expect(navigation.sessions()).toEqual([]);
    expect(navigation.activities()).toEqual([activity]);
  });

  it('drops both requests for a week already left', () => {
    const left = requestsOf('2026-12-14', '2026-12-20');

    navigation.previous();
    answerWeek('2026-12-07', '2026-12-13');

    expect(left.sessions.cancelled).toBe(true);
    expect(left.activities.cancelled).toBe(true);
  });

  it('asks again only for what failed', async () => {
    const { sessions, activities } = requestsOf('2026-12-14', '2026-12-20');
    sessions.flush([session]);
    await fail(activities);

    navigation.reloadIfFailed();
    TestBed.tick();

    httpTesting.expectNone((request) => request.url === '/api/sessions');
    httpTesting.expectOne('/api/activities?from=2026-12-14&to=2026-12-20').flush([activity]);
    await settle();
    expect(navigation.activities()).toEqual([activity]);
  });

  it('is first loaded once the first week answers or fails, and stays so while another week loads', async () => {
    expect(navigation.firstLoadDone()).toBe(false);
    const { sessions, activities } = requestsOf('2026-12-14', '2026-12-20');
    await fail(sessions);
    expect(navigation.firstLoadDone()).toBe(false);
    await fail(activities);
    expect(navigation.firstLoadDone()).toBe(true);
    expect(navigation.sessions()).toEqual([]);

    navigation.previous();
    TestBed.tick();

    expect(navigation.loading()).toBe(true);
    expect(navigation.firstLoadDone()).toBe(true);
    answerWeek('2026-12-07', '2026-12-13');
  });
});
