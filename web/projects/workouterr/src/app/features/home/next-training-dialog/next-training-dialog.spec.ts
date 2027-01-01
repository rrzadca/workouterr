import { HttpTestingController } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import type { ExerciseResponse, SessionStartEntryResponse, SessionStartResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { squat } from '../../history/past-session.testing';
import type { SessionStarter } from '../../session/services/session-starter';
import { NextTrainingDialog, type NextTrainingDialogData } from './next-training-dialog';

@Component({ template: '' })
class TestPage {}

const serverError = { status: 500, statusText: 'Server Error' };
const routineId = '7a1c2b3d-0000-4000-8000-000000000001';

// An exercise and its entry in the routine, with no target unless given one.
function entryOf(
  place: number,
  exercise: Partial<ExerciseResponse>,
  entry: Partial<SessionStartEntryResponse> = {},
): { exercise: ExerciseResponse; entry: SessionStartEntryResponse } {
  const details = { ...squat, id: `0c1d2e3f-0000-4000-8000-00000000010${place}`, ...exercise };
  return {
    exercise: details,
    entry: {
      routineEntryId: `2c1d2e3f-0000-4000-8000-00000000010${place}`,
      exerciseId: details.id,
      exerciseName: details.name,
      metrics: details.metrics,
      sets: 3,
      restSeconds: 120,
      targetWeight: null,
      targetReps: null,
      targetTimeSeconds: null,
      previous: null,
      ...entry,
    },
  };
}

const benchPress = entryOf(1, { name: 'Bench press' }, { targetWeight: 40, targetReps: 10 });
const lunge = entryOf(2, { name: 'Lunge', perSide: true }, { sets: 2, targetWeight: 12.5, targetReps: 8 });
const pushUp = entryOf(3, { name: 'Push-up', metrics: 'REPS' }, { targetReps: 12 });
const plank = entryOf(4, { name: 'Plank', metrics: 'TIME' }, { sets: 2, targetTimeSeconds: 90 });
const carry = entryOf(5, { name: 'Carry', metrics: 'WEIGHT_TIME' }, { targetWeight: 32, targetTimeSeconds: 45 });
const newExercise = entryOf(6, { name: 'Row' });

describe('NextTrainingDialog', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  // The dialog as the card opens it, with its requests still open. Starting is the start page's specs' (`home.spec.ts`).
  async function open() {
    const fixture = TestBed.createComponent(TestPage);
    const starter = { starting: signal(null), startError: signal(null), start: vi.fn() };
    TestBed.inject(RadDialog).open<unknown, NextTrainingDialogData>(NextTrainingDialog, {
      data: {
        routineId,
        routineName: 'Push day',
        planName: 'Push / Pull',
        starter: starter as unknown as SessionStarter,
      },
    });
    const screen = screenOf(fixture);
    await screen.untilAsked();
    const dialog = () => document.querySelector('app-next-training-dialog')!;
    const wordsOf = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    return {
      ...screen,
      dialog,
      title: () => wordsOf(dialog().querySelector('h2')),
      text: () => wordsOf(dialog()),
      buttons: () => [...dialog().querySelectorAll('button')].map(wordsOf),
      exercises: () =>
        [...dialog().querySelectorAll('li')].map((row) => [...row.children].map((part) => wordsOf(part))),
      message: () => wordsOf(dialog().querySelector('[role="alert"]')),
      // The element itself: a harness would wait for the request the tap sends.
      async tryAgain() {
        [...dialog().querySelectorAll('button')].find((button) => wordsOf(button) === 'Try again')!.click();
        await screen.untilAsked();
      },
    };
  }

  const startRequest = () => httpTesting.expectOne(`/api/sessions/start/${routineId}`);
  const exercisesRequest = () => httpTesting.expectOne('/api/exercises?archived=false');
  const startOf = (...entries: ReturnType<typeof entryOf>[]): SessionStartResponse => ({
    routineId,
    routineName: 'Push day',
    entries: entries.map(({ entry }) => entry),
  });

  async function openWith(...entries: ReturnType<typeof entryOf>[]) {
    const screen = await open();
    startRequest().flush(startOf(...entries));
    exercisesRequest().flush(entries.map(({ exercise }) => exercise));
    await screen.settle();
    return screen;
  }

  async function usePolish() {
    TestBed.inject(TranslocoService).setActiveLang('pl');
    await TestBed.inject(LanguageService).use('pl');
  }

  // AC-2
  it("shows a spinner under the routine's name, then the plan and the exercises in order, with their targets", async () => {
    const { dialog, title, text, buttons, exercises, settle } = await open();
    const box = document.querySelector('rad-dialog-container')!;
    expect(title()).toBe('Push day');
    expect(document.getElementById(box.getAttribute('aria-labelledby')!)).toBe(dialog().querySelector('h2'));
    expect(dialog().querySelector('rad-spinner')).not.toBeNull();
    expect(buttons()).toEqual(['Close']);

    startRequest().flush(startOf(pushUp, benchPress));
    exercisesRequest().flush([benchPress.exercise, pushUp.exercise]);
    await settle();

    expect(dialog().querySelector('rad-spinner')).toBeNull();
    expect(text()).toContain('Next in plan · Push / Pull');
    expect(text()).toContain('Planned weight: 1200 kg');
    expect(exercises()).toEqual([
      ['Push-up', '3 × 12'],
      ['Bench press', '3 × 10 @ 40 kg'],
    ]);
    expect(buttons()).toEqual(['Start session', 'Close']);
  });

  // AC-2 and AC-3
  it('writes all of it in Polish', async () => {
    await usePolish();
    const { text, buttons, exercises } = await openWith(lunge, newExercise);

    expect(text()).toContain('Następny w planie · Push / Pull');
    expect(text()).toContain('Planowany ciężar: 200 kg');
    expect(exercises()).toEqual([
      ['Lunge', '2 × 8/stronę @ 12,5 kg'],
      ['Row', '3 serie · jeszcze bez celu'],
    ]);
    expect(buttons()).toEqual(['Rozpocznij trening', 'Zamknij']);
  });

  // AC-2
  it('shows an exercise that is in the routine twice each time with its own target', async () => {
    const again = entryOf(7, benchPress.exercise, { sets: 1, targetWeight: 50, targetReps: 5 });
    const { exercises } = await openWith(benchPress, again);

    expect(exercises()).toEqual([
      ['Bench press', '3 × 10 @ 40 kg'],
      ['Bench press', '1 × 5 @ 50 kg'],
    ]);
  });

  // AC-3
  it('writes the target of each kind of metrics as the session screen does', async () => {
    const { exercises } = await openWith(benchPress, lunge, pushUp, plank, carry);

    expect(exercises().map(([, target]) => target)).toEqual([
      '3 × 10 @ 40 kg',
      '2 × 8/side @ 12.5 kg',
      '3 × 12',
      '2 × 1:30',
      '3 × 45 s @ 32 kg',
    ]);
  });

  // AC-4
  it.each([
    ['en', 1, '1 set · no target yet'],
    ['en', 3, '3 sets · no target yet'],
    ['pl', 1, '1 seria · jeszcze bez celu'],
    ['pl', 5, '5 serii · jeszcze bez celu'],
  ] as const)('says in %s that an exercise of %i sets has no target yet', async (language, sets, target) => {
    if (language === 'pl') {
      await usePolish();
    }
    const { exercises } = await openWith(entryOf(6, { name: 'Row' }, { sets }));

    expect(exercises()).toEqual([['Row', target]]);
  });

  // AC-5
  it('adds the planned weight up exactly, from the exercises with a weight, reps and a target', async () => {
    const heavy = entryOf(1, {}, { sets: 3, targetWeight: 41.25, targetReps: 10 });
    const light = entryOf(2, {}, { sets: 1, targetWeight: 0.1, targetReps: 3 });
    const { text } = await openWith(heavy, light, newExercise, pushUp, plank, carry);

    expect(text()).toContain('Planned weight: 1237.8 kg');
  });

  // AC-5
  it.each([
    ['no exercise has weight and reps', [pushUp, plank, carry]],
    ['none of them has a target', [newExercise]],
    ['the sum is 0', [entryOf(1, {}, { targetWeight: 0, targetReps: 10 })]],
  ])('leaves the planned weight out when %s', async (_, entries) => {
    const { text, exercises } = await openWith(...entries);

    expect(exercises()).toHaveLength(entries.length);
    expect(text()).not.toContain('Planned weight');
  });

  // AC-6
  it.each(['targets', 'exercises'] as const)(
    "says so when the %s can't be loaded, and asks again only for them",
    async (failed) => {
      const screen = await open();
      const answerStart = () => startRequest().flush(startOf(benchPress));
      const answerExercises = () => exercisesRequest().flush([benchPress.exercise]);
      if (failed === 'targets') {
        startRequest().flush(null, serverError);
        answerExercises();
      } else {
        answerStart();
        exercisesRequest().flush(null, serverError);
      }
      await screen.settle();
      expect(screen.title()).toBe('Push day');
      expect(screen.message()).toBe(english.home.nextTraining.loadFailed);
      expect(screen.buttons()).toEqual(['Try again', 'Close']);

      await screen.tryAgain();
      // Any other request would fail `verify`.
      if (failed === 'targets') {
        answerStart();
      } else {
        answerExercises();
      }
      await screen.settle();
      expect(screen.message()).toBe('');
      expect(screen.exercises()).toEqual([['Bench press', '3 × 10 @ 40 kg']]);
      expect(screen.buttons()).toEqual(['Start session', 'Close']);
    },
  );
});
