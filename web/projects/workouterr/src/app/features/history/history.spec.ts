import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoService } from '@jsverse/transloco';
import type { ActivitySummaryResponse, SessionResponse, SessionSummaryResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { LanguageService } from '../../core/i18n/language';
import { configurePageTests, screenOf } from '../../core/testing/page.testing';
import { dayMs, isoDate } from '../../core/utils/week';
import { ActivePlanService } from '../plans/active-plan';
import { History } from './history';
import { legs, markedLegs, oldPlank, rideDetails, squat, summaryOf } from './past-session.testing';

// jsdom has no layout, so it has no such observer either: this one says what the test tells it to. The real heights and
// scrolling are `e2e/history.spec.ts`'s.
class FakeIntersectionObserver {
  static live: FakeIntersectionObserver[] = [];

  constructor(private readonly report: (entries: { isIntersecting: boolean }[]) => void) {}

  observe() {
    FakeIntersectionObserver.live.push(this);
  }

  disconnect() {
    FakeIntersectionObserver.live = FakeIntersectionObserver.live.filter((observer) => observer !== this);
  }

  comesNear() {
    this.report([{ isIntersecting: true }]);
  }
}

const legsSummary = summaryOf(legs);

// An activity on this date, whose name is its date unless given.
function activityOn(localDate: string, name = localDate): ActivitySummaryResponse {
  return {
    id: `9e9e9e9e-0000-4000-8000-0000${localDate.replaceAll('-', '')}`,
    name,
    sport: 'Ride',
    sportType: 'Ride',
    startedAt: `${localDate}T10:00:00Z`,
    localDate,
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
  };
}

const ride: ActivitySummaryResponse = { ...activityOn('2026-12-16', 'Morning loop'), id: rideDetails.id };

// A session like `legs` on another day, at noon in Warsaw.
function sessionOn(date: string, name: string, lastDigit: number): SessionResponse {
  return {
    ...legs,
    id: `5e5e5e5e-0000-4000-8000-00000000000${lastDigit}`,
    routineName: name,
    startedAt: `${date}T11:00:00Z`,
    finishedAt: `${date}T12:00:00Z`,
  };
}

// The Tuesdays of the last weeks, this one's first.
const lastTuesdays = (count: number) =>
  Array.from({ length: count }, (_, index) => isoDate(Date.UTC(2026, 11, 15) - index * 7 * dayMs));

const serverError = { status: 500, statusText: 'Server Error' };
const notFound = { status: 404, statusText: 'Not Found' };
const wordsOf = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

// The page the history is opened from.
@Component({ template: '' })
class PageBefore {}

// Today is Thursday 17 December 2026.
describe('History', () => {
  let httpTesting: HttpTestingController;
  let reloadActivePlan: ReturnType<typeof vi.fn>;
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    configurePageTests();
    reloadActivePlan = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: PageBefore },
          { path: 'history', component: History },
        ]),
        { provide: ActivePlanService, useValue: { reload: reloadActivePlan } },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    FakeIntersectionObserver.live = [];
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    // Nothing has a place in jsdom: here every button is on screen, so the first of an entry's two counts.
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
    // jsdom has none; a call's `this` is the element scrolled to.
    scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  type Answer<T> = T[] | 'fails';
  interface Lists {
    sessions?: Answer<SessionSummaryResponse>;
    activities?: Answer<ActivitySummaryResponse>;
  }

  function answer(url: string, body: Answer<object>) {
    const request = httpTesting.expectOne(url);
    if (body === 'fails') {
      request.flush(null, serverError);
    } else {
      request.flush(body);
    }
  }
  const answerSessions = (sessions: Answer<SessionSummaryResponse>) => answer('/api/sessions', sessions);
  const answerActivities = (activities: Answer<ActivitySummaryResponse>) => answer('/api/activities', activities);

  // The page as the sidebar opens it, or at the entry its address names, before any answer.
  async function start(entry?: string) {
    const harness = await RouterTestingHarness.create('/');
    await harness.navigateByUrl(entry === undefined ? '/history' : `/history?entry=${entry}`);
    const element = harness.routeNativeElement!;
    const screen = screenOf(harness.fixture);
    const { settle, untilAsked } = screen;
    const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
    // An entry's button under its day (it has another in the phone's list).
    const entryButton = (name: string) =>
      all('app-week-row ul:first-of-type button').find((button) => wordsOf(button).includes(name));
    const dialog = () => document.querySelector('app-entry-details-dialog');
    // The element itself: a harness would wait for the request the tap sends.
    const press = async (container: ParentNode, text: string) => {
      [...container.querySelectorAll('button')].find((button) => wordsOf(button) === text)!.click();
      await untilAsked();
    };
    return {
      ...screen,
      harness,
      element,
      dialog,
      entryButton,
      press,
      months: () => all('h2').map(wordsOf),
      // English puts thin spaces round the dash.
      weeks: () => all('h3').map(wordsOf),
      entries: () => all('app-week-row ul:first-of-type button').map((button) => wordsOf(button)),
      messages: () => all('[role="alert"]').map(wordsOf),
      hasFilter: () => element.querySelector('rad-form-input-radio-group') !== null,
      address: () => TestBed.inject(Location).path(),
      async scrollToEnd() {
        FakeIntersectionObserver.live.at(-1)?.comesNear();
        await settle();
      },
      async filterBy(label: string) {
        const radio = all('rad-form-input-radio').find((option) => wordsOf(option) === label);
        radio!.querySelector('input')!.click();
        await untilAsked();
      },
      async tap(name: string) {
        entryButton(name)!.click();
        await untilAsked();
      },
      async closeDialog() {
        await press(dialog()!, 'Close');
      },
    };
  }

  async function open({ sessions = [], activities = [] }: Lists = {}, entry?: string) {
    const page = await start(entry);
    answerSessions(sessions);
    answerActivities(activities);
    // An entry in the address asks for its details.
    await page.untilAsked();
    await page.untilAsked();
    return page;
  }
  type Page = Awaited<ReturnType<typeof open>>;

  function answerDetails(session = legs) {
    httpTesting.expectOne(`/api/sessions/${session.id}`).flush(session);
    httpTesting.expectOne('/api/exercises?archived=false').flush([squat]);
    httpTesting.expectOne('/api/exercises?archived=true').flush([oldPlank]);
  }
  const answerRide = () => httpTesting.expectOne(`/api/activities/${ride.id}`).flush(rideDetails);

  async function openSession(page: Page, session = legs) {
    await page.tap(session.routineName);
    answerDetails(session);
    await page.settle();
  }

  // Saves the open session from its editor; the API answers with `saved`.
  async function edit(page: Page, saved: SessionResponse) {
    await page.press(page.dialog()!, 'Edit');
    const editor = document.querySelector('app-session-editor-dialog')!;
    [...editor.querySelectorAll('rad-form-input-radio')]
      .find((radio) => wordsOf(radio).includes('Decrease'))!
      .querySelector('input')!
      .click();
    await page.untilAsked();
    await page.press(editor, 'Save');
    httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${saved.id}` }).flush(saved);
    await page.untilAsked();
  }

  async function deleteOpen(page: Page, id: string, kind: 'session' | 'activity' = 'session') {
    await page.press(page.dialog()!, 'Delete');
    await page.press(document.querySelector(`app-delete-${kind}-dialog`)!, 'Delete');
    const path = kind === 'session' ? '/api/sessions' : '/api/activities';
    httpTesting
      .expectOne((request) => request.method === 'DELETE' && request.url === `${path}/${id}`)
      .flush(null, { status: 204, statusText: 'No Content' });
    await page.untilAsked();
  }

  describe('the weeks', () => {
    it('has the current week on top and what was done under its day, by month', async () => {
      const { months, weeks, entries } = await open({
        sessions: [legsSummary],
        activities: [ride, activityOn('2026-11-25', 'Forest ride')],
      });

      expect(months()).toEqual(['December', 'November']);
      expect(weeks()).toEqual(['This week', 'Dec 7 – 13', 'Nov 30 – Dec 6', 'Nov 23 – 29']);
      expect(entries()).toEqual(['Morning loop34.7 km', 'Legs1 h 12 min', 'Forest ride34.7 km']);
    });

    it("writes the weekdays' names once, over all the weeks", async () => {
      const { element } = await open({ activities: [activityOn('2026-11-25')] });

      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      expect(wordsOf(element.querySelector('[data-part="weekdays"]')).replace(/\s/g, '')).toBe(days.join(''));
      expect(element.querySelectorAll('app-week-row .sr-only + .text-caption')).toHaveLength(0);
    });

    // AC-5
    it('dates a week whose days are all ticked, in its heading', async () => {
      const days = ['07', '08', '09', '10', '11', '12', '13'].map((day) => activityOn(`2026-12-${day}`));
      const { element, weeks } = await open({ activities: days });

      expect(weeks()).toEqual(['This week', 'Dec 7 – 13']);
      const row = element.querySelectorAll('app-week-row')[1];
      expect([...row.querySelectorAll('.rounded-pill')].map(wordsOf)).toEqual(Array(7).fill(''));
    });
  });

  // AC-7
  describe('scrolling', () => {
    it('draws more weeks each time the end comes near, down to the first entry', async () => {
      const { weeks, entries, scrollToEnd } = await open({
        activities: lastTuesdays(20).map((date) => activityOn(date)),
      });
      expect(weeks()).toHaveLength(8);

      await scrollToEnd();
      expect(weeks()).toHaveLength(16);
      await scrollToEnd();
      expect(weeks()).toHaveLength(20);
      expect(entries().at(-1)).toContain(lastTuesdays(20).at(-1));

      // The end of the history: nothing is waited for any more.
      expect(FakeIntersectionObserver.live).toEqual([]);
    });

    it('always goes on to the next week with an entry, however long the gap', async () => {
      const [now, , , , , , , , , , , , , , , , , , , , late, later] = lastTuesdays(22);
      const { weeks, entries } = await open({ activities: [now, late, later].map((date) => activityOn(date)) });

      expect(weeks()).toHaveLength(21);
      expect(entries()).toHaveLength(2);
    });
  });

  describe('an entry', () => {
    // AC-13
    it('opens over the weeks and is named in the address until it closes, without a step in Back', async () => {
      const page = await open({ sessions: [legsSummary], activities: [ride] });
      expect(page.dialog()).toBeNull();
      expect(page.address()).toBe('/history');

      await page.tap('Legs');
      answerDetails();
      await page.settle();
      expect(wordsOf(page.dialog()!.querySelector('h2'))).toBe('Legs');
      expect(page.address()).toBe(`/history?entry=${legs.id}`);

      await page.closeDialog();
      await page.settle();
      expect(page.dialog()).toBeNull();
      expect(page.address()).toBe('/history');

      await page.tap('Morning loop');
      answerRide();
      await page.settle();
      expect(wordsOf(page.dialog()!.querySelector('h2'))).toBe('Morning loop');
      expect(page.address()).toBe(`/history?entry=${ride.id}`);
      await page.closeDialog();
      await page.settle();

      TestBed.inject(Location).back();
      await page.settle();
      expect(page.address()).toBe('');
    });

    // AC-14
    it.each(['session', 'activity'] as const)('years old, a %s, opens from its address', async (kind) => {
      const oldLegs = sessionOn('2023-03-15', 'Old legs', 7);
      const oldRide = { ...ride, localDate: '2023-03-15', startedAt: '2023-03-15T10:00:00Z' };
      const page = await open(
        {
          sessions: [legsSummary, summaryOf(oldLegs)],
          activities: [...lastTuesdays(30).map((date) => activityOn(date)), oldRide],
        },
        kind === 'session' ? oldLegs.id : oldRide.id,
      );
      if (kind === 'session') {
        answerDetails(oldLegs);
      } else {
        answerRide();
      }
      await page.settle();

      const name = kind === 'session' ? 'Old legs' : 'Morning loop';
      expect(wordsOf(page.dialog()!.querySelector('h2'))).toBe(name);
      expect(page.weeks().at(-1)).toContain('2023');
      // Once: to the entry's button.
      expect(scrollIntoView.mock.contexts).toEqual([page.entryButton(name)]);
      expect(page.address()).toContain('?entry=');

      await page.closeDialog();
      await page.settle();
      expect(page.address()).toBe('/history');
      expect(document.activeElement).toBe(page.entryButton(name));
    });

    // Task 124, AC-12
    it.each([
      { opened: 'with a tap', hasRecording: true, size: 'lg' },
      { opened: 'from its address', hasRecording: true, size: 'lg' },
      { opened: 'with a tap', hasRecording: false, size: 'md' },
      { opened: 'from its address', hasRecording: undefined, size: 'md' },
    ])('recorded ($hasRecording) and opened $opened has the size $size', async ({ opened, hasRecording, size }) => {
      const lists = { sessions: [legsSummary], activities: [{ ...ride, hasRecording }] };
      const isTapped = opened === 'with a tap';
      const page = await open(lists, isTapped ? undefined : ride.id);
      if (isTapped) {
        await page.tap('Morning loop');
      }
      answerRide();
      await page.settle();

      expect(document.querySelector('rad-dialog-container')!.classList).toContain(`rad-dialog-container--${size}`);
    });

    // Task 124, AC-12
    it('that is a session keeps the usual size', async () => {
      const page = await open({ sessions: [legsSummary] });
      await openSession(page);

      expect(document.querySelector('rad-dialog-container')!.classList).toContain('rad-dialog-container--md');
    });

    // AC-15
    it.each([
      ['en', english.history.notFound],
      ['pl', polish.history.notFound],
    ] as const)('that no longer exists has a message above the weeks (%s)', async (language, message) => {
      TestBed.inject(TranslocoService).setActiveLang(language);
      await TestBed.inject(LanguageService).use(language);
      const page = await open({ sessions: [legsSummary] }, sessionOn('2026-12-01', 'Gone', 9).id);

      expect(page.messages()).toEqual([message]);
      expect(page.dialog()).toBeNull();
      expect(page.weeks()).toHaveLength(1);

      // The weeks work as usual, and the message goes with the address.
      await page.tap('Legs');
      answerDetails();
      await page.settle();
      expect(page.messages()).toEqual([]);
    });

    // AC-16
    it('whose kind failed to load opens once Try again brings it', async () => {
      const page = await open({ sessions: 'fails', activities: [ride] }, legs.id);
      expect(page.messages()).toEqual([english.history.notice.sessions]);
      expect(page.dialog()).toBeNull();

      await page.press(page.element, 'Try again');
      answerSessions([legsSummary]);
      await page.untilAsked();
      await page.untilAsked();
      answerDetails();
      await page.settle();

      expect(wordsOf(page.dialog()!.querySelector('h2'))).toBe('Legs');
    });

    // AC-16
    it('whose kind failed to load stays closed when another was opened meanwhile', async () => {
      const page = await open({ sessions: 'fails', activities: [ride] }, legs.id);
      await page.tap('Morning loop');
      answerRide();
      await page.settle();
      await page.closeDialog();

      await page.press(page.element, 'Try again');
      answerSessions([legsSummary]);
      await page.settle();

      expect(page.dialog()).toBeNull();
      expect(page.messages()).toEqual([]);
    });

    // AC-18
    it.each(['Back', 'the login ending'])('leaves no dialog behind after %s', async (way) => {
      const page = await open({ sessions: [legsSummary] });
      await openSession(page);
      await page.press(page.dialog()!, 'Edit');
      expect(document.querySelectorAll('rad-dialog-container')).toHaveLength(2);

      if (way === 'Back') {
        TestBed.inject(Location).back();
        await page.settle();
      } else {
        await page.harness.navigateByUrl('/');
      }
      await page.settle();

      expect(document.querySelector('rad-dialog-container')).toBeNull();
      expect(page.address()).toBe('');
    });
  });

  describe('after a change', () => {
    // AC-19
    it('asks once for the sessions and the plan, with the weeks staying meanwhile', async () => {
      const page = await open({ sessions: [legsSummary], activities: lastTuesdays(3).map((date) => activityOn(date)) });
      await openSession(page);
      await edit(page, markedLegs('DECREASE', 4));

      expect(reloadActivePlan).toHaveBeenCalledTimes(1);
      expect(page.weeks()).toHaveLength(3);
      expect(page.entryButton('Legs1 h 12 min')).toBeDefined();
      expect(wordsOf(page.dialog())).toContain('Squat Decrease');
      answerSessions([{ ...legsSummary, version: 4, finishedAt: '2026-12-16T12:30:00Z' }]);
      await page.settle();

      expect(page.entryButton('Legs1 h 30 min')).toBeDefined();
      expect(page.address()).toBe(`/history?entry=${legs.id}`);
      await page.closeDialog();
      await page.settle();
      expect(document.activeElement).toBe(page.entryButton('Legs'));
      expect(reloadActivePlan).toHaveBeenCalledTimes(1);
    });

    const heading = (page: Page, title: string) =>
      [...page.element.querySelectorAll('h3')].find((week) => wordsOf(week) === title);

    // AC-20
    it.each(['before', 'after'])(
      "follows a session moved to another week, with the focus on its old week's heading (answered %s closing)",
      async (answered) => {
        const page = await open({
          sessions: [legsSummary],
          activities: lastTuesdays(3).map((date) => activityOn(date)),
        });
        await openSession(page);
        const moved = { ...markedLegs('DECREASE', 4), startedAt: '2026-12-09T11:00:00Z' };
        await edit(page, moved);
        const answerMoved = async () => {
          answerSessions([summaryOf(moved)]);
          await page.settle();
        };

        if (answered === 'before') {
          await answerMoved();
          await page.closeDialog();
        } else {
          await page.closeDialog();
          expect(document.activeElement).toBe(page.entryButton('Legs'));
          await answerMoved();
        }
        await page.settle();

        const rows = [...page.element.querySelectorAll('app-week-row')].map((row) => wordsOf(row).includes('Legs'));
        expect(rows).toEqual([false, true, false]);
        expect(document.activeElement).toBe(heading(page, 'This week'));
      },
    );

    // AC-20
    it("drops a deleted session, with the focus on its week's heading", async () => {
      const page = await open({ sessions: [legsSummary], activities: lastTuesdays(2).map((date) => activityOn(date)) });
      await openSession(page);
      await deleteOpen(page, legs.id);

      expect(page.dialog()).toBeNull();
      expect(page.entryButton('Legs')).toBeUndefined();
      expect(document.activeElement).toBe(heading(page, 'This week'));
      expect(reloadActivePlan).toHaveBeenCalledTimes(1);
      answerSessions([]);
      await page.settle();
      expect(page.address()).toBe('/history');
      expect(page.messages()).toEqual([]);
      expect(document.activeElement).toBe(heading(page, 'This week'));
    });

    async function openRide(page: Page) {
      await page.tap('Morning loop');
      httpTesting.expectOne(`/api/activities/${ride.id}`).flush(rideDetails);
      await page.settle();
    }

    // Task 131, AC-12: asking for the sessions or the plan too would fail.
    it("drops a deleted activity, with the focus on its week's heading, and asks only for the activities", async () => {
      const other = activityOn('2026-12-01');
      const page = await open({ sessions: [legsSummary], activities: [ride, other] });
      await openRide(page);
      await deleteOpen(page, ride.id, 'activity');

      expect(page.dialog()).toBeNull();
      expect(page.entryButton('Morning loop')).toBeUndefined();
      expect(document.activeElement).toBe(heading(page, 'This week'));
      answerActivities([other]);
      await page.settle();
      expect(page.address()).toBe('/history');
      expect(page.entries()).toHaveLength(2);
      expect(reloadActivePlan).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(heading(page, 'This week'));
    });

    // Task 131, AC-12
    it('shows the sessions, without the filter, once the last activity is deleted', async () => {
      const page = await open({ sessions: [legsSummary], activities: [ride] });
      await page.filterBy('Activities');
      await openRide(page);
      await deleteOpen(page, ride.id, 'activity');
      answerActivities([]);
      await page.settle();

      expect(page.hasFilter()).toBe(false);
      expect(page.entries()).toEqual(['Legs1 h 12 min']);
    });

    // AC-21
    it('ends with the week of the entry that is now first, and with the empty message after the last', async () => {
      const first = sessionOn('2026-11-25', 'Pull', 4);
      const page = await open({ sessions: [legsSummary, summaryOf(first)] });
      expect(page.weeks()).toHaveLength(4);
      await openSession(page, first);
      await deleteOpen(page, first.id);
      answerSessions([legsSummary]);
      await page.settle();

      expect(page.weeks()).toEqual(['This week']);
      expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe(english.history.list);

      await openSession(page);
      await deleteOpen(page, legs.id);
      answerSessions([]);
      await page.settle();
      expect(page.weeks()).toEqual([]);
      expect(wordsOf(page.element)).toContain(english.history.empty);
    });

    // AC-22
    it("shows the notice and the activities when the sessions can't be loaded again, under the open dialog", async () => {
      const page = await open({ sessions: [legsSummary], activities: [ride] });
      await openSession(page);
      await edit(page, markedLegs('DECREASE', 4));
      answerSessions('fails');
      await page.settle();

      expect(page.messages()).toEqual([english.history.notice.sessions]);
      expect(page.entries()).toEqual(['Morning loop34.7 km']);
      expect(wordsOf(page.dialog())).toContain('Squat Decrease');
    });

    // AC-23
    it('asks for both lists again once the dialog of an entry that is gone closes', async () => {
      const page = await open({ sessions: [legsSummary], activities: [ride] });
      await page.tap('Morning loop');
      httpTesting.expectOne(`/api/activities/${ride.id}`).flush(null, notFound);
      await page.settle();
      expect(wordsOf(page.dialog())).toContain(english.history.notFound);

      await page.closeDialog();
      answerSessions([legsSummary]);
      answerActivities([]);
      await page.settle();

      expect(page.entries()).toEqual(['Legs1 h 12 min']);
      expect(page.messages()).toEqual([]);
      expect(document.activeElement).toBe(heading(page, 'This week'));
    });
  });

  describe('the filter', () => {
    // AC-24
    it("shows one kind's entries and ticks, down to its first entry, and all again", async () => {
      const page = await open({
        sessions: [legsSummary, summaryOf(sessionOn('2026-12-08', 'Pull', 4))],
        activities: [ride, activityOn('2026-11-25', 'Forest ride')],
      });
      const spoken = () => wordsOf(page.element.querySelectorAll('app-week-row li')[2].querySelector('.sr-only'));
      expect(page.weeks()).toHaveLength(4);
      expect(spoken()).toContain('session finished');

      await page.filterBy('Sessions');
      expect(page.weeks()).toHaveLength(2);
      expect(page.entries()).toEqual(['Legs1 h 12 min', 'Pull1 h 0 min']);

      await page.filterBy('Activities');
      expect(page.weeks()).toHaveLength(4);
      expect(page.entries()).toEqual(['Morning loop34.7 km', 'Forest ride34.7 km']);
      expect(spoken()).toContain('activity recorded');

      await page.filterBy('All');
      expect(page.entries()).toHaveLength(4);
    });

    // AC-25
    it('is there only with activities, and says when there is nothing to show', async () => {
      const page = await open({ sessions: [], activities: [ride] });
      expect(page.hasFilter()).toBe(true);

      await page.filterBy('Sessions');

      expect(page.weeks()).toEqual([]);
      expect(wordsOf(page.element)).toContain(english.history.empty);
      expect(page.hasFilter()).toBe(true);
    });

    // AC-25
    it("isn't there without activities, nor in an empty history", async () => {
      const page = await open({ sessions: [legsSummary] });
      expect(page.hasFilter()).toBe(false);
      expect(page.weeks()).toHaveLength(1);
    });

    // AC-25
    it('says so when there is nothing at all, also for an address with an entry', async () => {
      const page = await open({}, legs.id);

      expect(page.hasFilter()).toBe(false);
      expect(page.weeks()).toEqual([]);
      expect(wordsOf(page.element)).toContain(english.history.empty);
      expect(page.messages()).toEqual([]);
    });
  });

  describe('loading', () => {
    it('waits for both lists before it shows anything', async () => {
      const page = await start();
      answerSessions('fails');
      await page.untilAsked();
      expect(page.element.querySelector('rad-spinner')).not.toBeNull();
      expect(page.messages()).toEqual([]);

      answerActivities([ride]);
      await page.settle();
      expect(page.element.querySelector('rad-spinner')).toBeNull();
      expect(page.entries()).toHaveLength(1);
    });

    // AC-26 (and AC-27: the exercises are never asked for, or `verify` would fail)
    it.each([
      { failed: 'sessions', shown: 'Morning loop34.7 km' },
      { failed: 'activities', shown: 'Legs1 h 12 min' },
    ] as const)(
      'shows the other list when the $failed fail, and asks again only for those',
      async ({ failed, shown }) => {
        const lists = { sessions: [legsSummary], activities: [ride] };
        const page = await open({ ...lists, [failed]: 'fails' });
        expect(page.messages()).toEqual([english.history.notice[failed]]);
        expect(page.entries()).toEqual([shown]);
        expect(page.hasFilter()).toBe(false);

        await page.press(page.element, 'Try again');
        answer(`/api/${failed}`, lists[failed]);
        await page.settle();

        expect(page.messages()).toEqual([]);
        expect(page.entries()).toHaveLength(2);
        expect(page.hasFilter()).toBe(true);
      },
    );

    // AC-26
    it("shows the page's error when both fail, or the sessions with no activities", async () => {
      const page = await open({ sessions: 'fails', activities: 'fails' });
      expect(page.messages()).toEqual([english.history.loadFailed]);

      await page.press(page.element, 'Try again');
      answerSessions('fails');
      answerActivities([]);
      await page.settle();
      expect(page.messages()).toEqual([english.history.loadFailed]);

      await page.press(page.element, 'Try again');
      answerSessions([legsSummary]);
      await page.settle();
      expect(page.messages()).toEqual([]);
      expect(page.weeks()).toEqual(['This week']);
    });
  });

  // AC-28
  it('has the new week on top, with today outlined, when it is shown again on a later date', async () => {
    const page = await open({ sessions: [legsSummary] });
    const today = () => wordsOf(page.element.querySelector('[aria-current="date"] .sr-only'));
    expect(today()).toBe('Thursday, December 17');

    vi.setSystemTime(new Date(2026, 11, 21, 8));
    document.dispatchEvent(new Event('visibilitychange'));
    await page.settle();

    expect(page.weeks()).toEqual(['This week', 'Dec 14 – 20']);
    expect(today()).toBe('Monday, December 21');
  });
});
