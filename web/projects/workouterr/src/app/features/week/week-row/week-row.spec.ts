import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { configurePageTests } from '../../../core/testing/page.testing';
import type { EntryToShow } from '../../history/entry-details-dialog/entry-details-dialog';
import type { WeekDone } from '../week';
import { WeekRow } from './week-row';

const wednesday = '2026-12-16';
// A session at noon on Wednesday, a ride before it, and a yoga class with nothing measured on Friday.
const done: WeekDone = {
  sessions: [
    {
      id: '5e5e5e5e-0000-4000-8000-000000000001',
      startedAt: `${wednesday}T11:00:00Z`,
      timeZone: 'Europe/Warsaw',
      finishedAt: `${wednesday}T12:12:00Z`,
      routineName: 'Legs',
    },
  ],
  activities: [
    {
      id: '9e9e9e9e-0000-4000-8000-000000000001',
      name: 'Morning loop',
      sport: 'Jazda',
      sportType: 'Ride',
      startedAt: `${wednesday}T06:00:00Z`,
      localDate: wednesday,
      distanceMeters: 34709,
      movingTimeSeconds: 5548,
    },
    {
      id: '9e9e9e9e-0000-4000-8000-000000000002',
      name: 'Stretching',
      sport: 'Yoga',
      sportType: 'Yoga',
      startedAt: '2026-12-18T06:00:00Z',
      localDate: '2026-12-18',
      distanceMeters: 0,
      movingTimeSeconds: null,
    },
  ],
};

@Component({
  imports: [WeekRow],
  template: `<app-week-row
    [monday]="monday"
    [done]="done"
    [today]="today"
    [showsWeekdays]="showsWeekdays"
    (entryTapped)="tapped.push($event)"
  />`,
})
class TestPage {
  readonly monday = Date.UTC(2026, 11, 14);
  today = Date.UTC(2026, 11, 17);
  done = done;
  showsWeekdays = true;
  readonly tapped: EntryToShow[] = [];
}

// AC-4 (task 121): what the start page's card and the history's rows both draw.
describe('WeekRow', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  async function render(inputs: Partial<Pick<TestPage, 'done' | 'showsWeekdays' | 'today'>> = {}) {
    const fixture = TestBed.createComponent(TestPage);
    Object.assign(fixture.componentInstance, inputs);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return {
      tapped: fixture.componentInstance.tapped,
      days: [...element.querySelectorAll('ul:first-of-type > li')],
      rows: [...element.querySelectorAll<HTMLElement>('ul:nth-of-type(2) > li')],
    };
  }

  const spoken = (day: Element) => day.querySelector('.sr-only')?.textContent?.trim();
  const texts = (element: Element) =>
    [...element.querySelectorAll('[data-part="text"]')].map((text) => text.textContent?.trim());
  const icons = (element: Element) =>
    [...element.querySelectorAll('button rad-icon')].map((icon) => icon.getAttribute('aria-label'));

  it('ticks the days, outlines today, and writes each entry under its day', async () => {
    const { days } = await render();

    expect(days.map(spoken)).toEqual([
      'Monday, December 14',
      'Tuesday, December 15',
      'Wednesday, December 16: session finished',
      'Thursday, December 17',
      'Friday, December 18: activity recorded',
      'Saturday, December 19',
      'Sunday, December 20',
    ]);
    // A tick in place of the day's number.
    expect(days.map((day) => day.querySelector('.rounded-pill')?.textContent?.trim())).toEqual([
      '14',
      '15',
      '',
      '17',
      '',
      '19',
      '20',
    ]);
    expect(days.map((day) => day.getAttribute('aria-current'))).toEqual([null, null, null, 'date', null, null, null]);
    expect(texts(days[2])).toEqual(['Morning loop', '34.7 km', 'Legs', '1 h 12 min']);
    expect(icons(days[2])).toEqual(['Ride', 'Gym session']);
    expect(texts(days[4])).toEqual(['Stretching']);
  });

  it("lists the same entries for a phone, each with its weekday, also without the weekdays' names", async () => {
    const { days, rows } = await render({ showsWeekdays: false });

    expect(days.map((day) => day.querySelector('.text-caption:not(button)'))).toEqual(Array(7).fill(null));
    expect(rows.map((row) => [row.querySelector('span')?.textContent?.trim(), ...texts(row)])).toEqual([
      ['Wed', 'Morning loop', '34.7 km'],
      ['Wed', 'Legs', '1 h 12 min'],
      ['Fri', 'Stretching'],
    ]);
  });

  it('tells which entry was tapped, under its day and in the list', async () => {
    const { days, rows, tapped } = await render();

    days[2].querySelectorAll('button')[1].click();
    rows[2].querySelector('button')!.click();

    expect(tapped).toMatchObject([
      { kind: 'session', id: done.sessions[0].id, title: 'Legs', hasRecording: false },
      { kind: 'activity', id: done.activities[1].id, title: 'Stretching', hasRecording: false },
    ]);
  });

  // Task 133: the colours of a day's circle, by what was done on it.
  describe('marks', () => {
    const yellow = ['bg-highlight', 'text-text-on-amber'];
    const teal = ['bg-accent', 'text-text-on-accent'];
    const grey = ['bg-surface-sunken', 'text-text-muted'];
    const accentOutline = ['outline-2', 'outline-accent', 'outline-offset-2'];
    const [ride, yoga] = done.activities;

    const circle = (day: Element) => day.querySelector('.rounded-pill')!;
    const classesOf = (day: Element, pattern: RegExp) =>
      [...circle(day).classList].filter((name) => pattern.test(name)).sort();
    // Its background and the colour of what is in it; `text-label` is a size.
    const coloursOf = (day: Element) => classesOf(day, /^(bg-|text-(?!label$))/);
    const outlineOf = (day: Element) => classesOf(day, /^outline/);

    // AC-1 to AC-4
    it.each([
      { what: 'a session', sessions: done.sessions, activities: [], colours: yellow, isTicked: true },
      { what: 'only an activity', sessions: [], activities: [ride], colours: teal, isTicked: true },
      { what: 'both', sessions: done.sessions, activities: [ride], colours: yellow, isTicked: true },
      { what: 'neither', sessions: [], activities: [yoga], colours: grey, isTicked: false },
    ])('colours a day with $what', async ({ sessions, activities, colours, isTicked }) => {
      const { days } = await render({ done: { sessions, activities } });

      expect(coloursOf(days[2])).toEqual(colours);
      expect(circle(days[2]).querySelector('rad-icon') !== null).toBe(isTicked);
      expect(circle(days[2]).textContent?.trim()).toBe(isTicked ? '' : '16');
      expect(outlineOf(days[2])).toEqual([]);
    });

    // AC-5
    it.each([
      { what: 'a session', sessions: done.sessions, activities: [], colours: yellow },
      { what: 'only an activity', sessions: [], activities: [ride], colours: teal },
    ])('keeps the accent outline around today with $what', async ({ sessions, activities, colours }) => {
      const { days } = await render({ done: { sessions, activities }, today: Date.UTC(2026, 11, 16) });

      expect(coloursOf(days[2])).toEqual(colours);
      expect(outlineOf(days[2])).toEqual(accentOutline);
    });
  });
});
