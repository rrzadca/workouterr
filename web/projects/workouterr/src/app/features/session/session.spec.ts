import { type HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { RadFormInputSelectHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-select/testing';
import { RadFormInputTextareaHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-textarea/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type {
  ExerciseResponse,
  SessionPreloadResponse,
  SessionRequest,
  SessionStartResponse,
} from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { extraExerciseSets, LiveSession } from './services/live-session';
import { RestTimer } from './services/rest-timer';
import { Session } from './session';
import { addExtraExercise, startSession, swapExercise } from './services/session-changes';

const benchPress: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
  name: 'Bench press',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['CHEST'],
  isArchived: false,
};
const plank: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a02',
  name: 'Plank',
  description: null,
  metrics: 'TIME',
  weightStep: null,
  timeStepSeconds: 5,
  perSide: false,
  muscleGroups: ['CORE'],
  isArchived: true,
};

const pushDay: SessionStartResponse = {
  routineId: '7a1c2b3d-0000-4000-8000-000000000001',
  routineName: 'Push day',
  entries: [
    {
      routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e1',
      exerciseId: benchPress.id,
      exerciseName: benchPress.name,
      metrics: 'WEIGHT_REPS',
      sets: 3,
      restSeconds: 120,
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      previous: {
        sessionId: '00000000-0000-4000-8000-0000000000aa',
        startedAt: new Date(Date.now() - 6 * 86_400_000).toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        routineName: 'Push day',
        isFromThisEntry: true,
        note: 'Elbows in',
        sets: [
          { weight: 37.5, reps: 10, timeSeconds: null },
          { weight: 37.5, reps: 10, timeSeconds: null },
          { weight: 37.5, reps: 9, timeSeconds: null },
        ],
      },
    },
    {
      routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e2',
      exerciseId: plank.id,
      exerciseName: plank.name,
      metrics: 'TIME',
      sets: 2,
      restSeconds: 60,
      targetWeight: null,
      targetReps: null,
      targetTimeSeconds: null,
      previous: null,
    },
  ],
};

// What the device keeps for Push day, from which the session starts with `pushDay` as its start data: the bench press
// done 6 days ago (kept at 40 × 10), the plank (archived since, but in the session) never.
const preload: SessionPreloadResponse = {
  routines: [
    {
      id: pushDay.routineId,
      name: pushDay.routineName,
      description: null,
      isArchived: false,
      entries: pushDay.entries.map((entry) => ({
        id: entry.routineEntryId,
        exerciseId: entry.exerciseId,
        sets: entry.sets,
        restSeconds: entry.restSeconds,
        repLadder: entry.metrics === 'WEIGHT_REPS' ? [8, 10, 12] : null,
      })),
    },
  ],
  exercises: [benchPress, plank],
  activePlan: null,
  history: [
    {
      id: pushDay.entries[0].previous!.sessionId,
      startedAt: pushDay.entries[0].previous!.startedAt,
      timeZone: pushDay.entries[0].previous!.timeZone,
      routineName: 'Push day',
      exercises: [
        {
          id: '2a000000-0000-4000-8000-000000000001',
          exerciseId: benchPress.id,
          kind: 'ROUTINE',
          routineEntryId: pushDay.entries[0].routineEntryId,
          targetWeight: 40,
          targetReps: 10,
          targetTimeSeconds: null,
          mark: 'KEEP',
          strategy: { metrics: 'WEIGHT_REPS', repLadder: [8, 10, 12], weightStep: 2.5, timeStepSeconds: null },
          note: 'Elbows in',
          sets: pushDay.entries[0].previous!.sets,
        },
      ],
    },
  ],
};

describe('Session', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    // jsdom has no matchMedia; ThemeService (behind the account settings the rest timer reads) asks it the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // The next request the filter matches, once the IndexedDB reads before it are done (fake-indexeddb answers on timers).
  async function nextRequest(match: (request: HttpRequest<unknown>) => boolean) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const found = httpTesting.match(match);
      if (found.length > 0) {
        return found[0];
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('No such request.');
  }

  // The page as a logged-in user opens it: the preload and the session in progress.
  async function render() {
    const inProgress = { ...startSession(pushDay, new Date().toISOString(), 'Europe/Warsaw'), version: 1 };
    const loggingIn = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loggingIn;
    const fixture = TestBed.createComponent(Session);
    fixture.detectChanges();
    (await nextRequest((request) => request.url === '/api/sessions/preload')).flush(preload);
    (await nextRequest((request) => request.url === '/api/sessions/in-progress')).flush(inProgress);
    // Logged in, the account's settings load too (the rest timer reads them).
    (await nextRequest((request) => request.url === '/api/settings')).flush({
      displayName: null,
      theme: null,
      restTimerSound: false,
      language: 'en',
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const card = (name: string) => element.querySelector<HTMLElement>(`article[aria-label="${name}"]`);
    const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    // The values shown in a card's stepper fields, in order (each set not logged).
    const fieldValues = (name: string) =>
      [...(card(name)?.querySelectorAll('app-stepper input') ?? [])].map((input) => (input as HTMLInputElement).value);
    const button = (ariaLabel: string, name: string) =>
      loader.getHarness(RadButtonHarness.with({ ariaLabel, ancestor: `article[aria-label="${name}"]` }));
    // A tap on an exercise in the list beside the card.
    const openFromList = async (name: string) => {
      const rows = element.querySelectorAll<HTMLButtonElement>('section[aria-label="Exercises"] li button');
      [...rows].find((row) => text(row).includes(name))?.click();
      await fixture.whenStable();
    };
    // Previous / next above the card (portrait): the first of the two copies, since jsdom applies no orientation.
    const navigation = (ariaLabel: string) => loader.getHarness(RadButtonHarness.with({ ariaLabel }));
    const lastSave = () => {
      TestBed.inject(LiveSession).saveNow();
      const save = httpTesting.expectOne((request) => request.method === 'PUT');
      const body = save.request.body as SessionRequest;
      save.flush({ ...inProgress, version: body.version + 1 });
      return body;
    };
    return { fixture, element, loader, card, text, fieldValues, button, openFromList, navigation, lastSave };
  }

  it('shows each exercise with its target, previous numbers and prefilled sets, one at a time', async () => {
    const { card, text, fieldValues, openFromList } = await render();
    expect(card('Plank')).toBeNull();

    const bench = text(card('Bench press'));
    expect(bench).toContain('Target: 3 × 10 @ 40 kg');
    expect(bench).toContain('Previously · 6 days ago');
    expect(bench).toContain('10 · 10 · 9 @ 37.5 kg');
    expect(bench).toContain('“Elbows in”');
    expect(fieldValues('Bench press')).toEqual(['40', '10', '40', '10', '40', '10']);

    // An archived exercise still shows; no history: no target and empty sets, to set once.
    await openFromList('Plank');
    expect(card('Bench press')).toBeNull();
    expect(text(card('Plank'))).toContain('No history yet');
    expect(text(card('Plank'))).toContain('Target: not set yet');
    expect(fieldValues('Plank')).toEqual(['', '']);
  });

  it("can't log a set without history until the first set is filled in, which every set copies", async () => {
    const { fixture, card, text, fieldValues, button, openFromList, lastSave } = await render();
    await openFromList('Plank');
    expect(await (await button('Log set 1', 'Plank')).isDisabled()).toBe(true);
    expect(await (await button('Less: Set 1, time', 'Plank')).isDisabled()).toBe(true);

    // + from empty starts at one step; the first set is the target, so the second copies it.
    await (await button('More: Set 1, time', 'Plank')).click();
    await fixture.whenStable();

    expect(fieldValues('Plank')).toEqual(['5 s', '5 s']);
    expect(text(card('Plank'))).toContain('Target: 2 × 5 s');
    expect(await (await button('Log set 1', 'Plank')).isDisabled()).toBe(false);
    const saved = lastSave();
    expect(saved.exercises[1].targetTimeSeconds).toBe(5);
    expect(saved.exercises[1].sets.map((set) => set.timeSeconds)).toEqual([5, 5]);
  });

  it('changes only its own set once a set without history is logged', async () => {
    const { fixture, fieldValues, button, openFromList, lastSave } = await render();
    await openFromList('Plank');
    await (await button('More: Set 1, time', 'Plank')).click();
    await (await button('Log set 1', 'Plank')).click();
    await fixture.whenStable();
    expect(fieldValues('Plank')).toEqual(['5 s']);

    await (await button('More: Set 2, time', 'Plank')).click();
    await fixture.whenStable();

    expect(fieldValues('Plank')).toEqual(['10 s']);
    const saved = lastSave();
    expect(saved.exercises[1].targetTimeSeconds).toBe(5);
    expect(saved.exercises[1].sets.map((set) => set.timeSeconds)).toEqual([5, 10]);
    expect(new Set(saved.exercises[1].sets.map((set) => set.id)).size).toBe(2);
  });

  it("keeps the first set without history at a target's minimum until a set is logged", async () => {
    const { fixture, fieldValues, button, openFromList, lastSave } = await render();
    await openFromList('Plank');
    await (await button('More: Set 1, time', 'Plank')).click();
    await (await button('Less: Set 1, time', 'Plank')).click();
    await fixture.whenStable();

    // 5 s − 5 s stops at a target's 1 s.
    expect(fieldValues('Plank')).toEqual(['1 s', '1 s']);
    expect(await (await button('Less: Set 1, time', 'Plank')).isDisabled()).toBe(true);
    expect(lastSave().exercises[1].targetTimeSeconds).toBe(1);

    // Once a set is logged, a set's own 0 s (a failed attempt) is allowed.
    await (await button('Log set 2', 'Plank')).click();
    await (await button('Less: Set 1, time', 'Plank')).click();
    await fixture.whenStable();
    expect(fieldValues('Plank')).toEqual(['0 s']);
    expect(lastSave().exercises[1].targetTimeSeconds).toBe(1);
  });

  it('sets the target from the first set again once every set without history is undone', async () => {
    const { fixture, fieldValues, button, openFromList, lastSave } = await render();
    await openFromList('Plank');
    await (await button('More: Set 1, time', 'Plank')).click();
    await (await button('Log set 1', 'Plank')).click();
    await (await button('More: Set 2, time', 'Plank')).click();
    await (await button('Undo set 1', 'Plank')).click();
    await fixture.whenStable();
    expect(fieldValues('Plank')).toEqual(['5 s', '10 s']);

    await (await button('More: Set 1, time', 'Plank')).click();
    await fixture.whenStable();

    expect(fieldValues('Plank')).toEqual(['10 s', '10 s']);
    expect(lastSave().exercises[1].targetTimeSeconds).toBe(10);
  });

  it('logs a prefilled set with one tap and saves it', async () => {
    const { fixture, card, text, button, lastSave } = await render();

    await (await button('Log set 1', 'Bench press')).click();
    await fixture.whenStable();

    expect(text(card('Bench press'))).toContain('40 kg × 10');
    expect(await (await button('Log set 2', 'Bench press')).getAriaLabel()).toBe('Log set 2');
    const saved = lastSave();
    expect(saved.version).toBe(1);
    expect(saved.exercises[0].sets.map((set) => !!set.loggedAt)).toEqual([true, false, false]);
  });

  it("starts the entry's rest when a set is logged, and opens a dialog with the next set when it ends", async () => {
    const { fixture, element, text, button, lastSave } = await render();
    const restCard = () => element.querySelector('section[aria-label="Rest"]');
    expect(text(element)).toContain('The rest starts by itself when you log a set.');

    await (await button('Log set 1', 'Bench press')).click();
    await fixture.whenStable();
    expect(text(restCard())).toContain('2:00');

    // +15 s / −15 s change this rest only.
    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (await loader.getHarness(RadButtonHarness.with({ text: '+15 s' }))).click();
    expect(text(restCard())).toContain('2:15');

    // The end, here brought forward: the cue names the set to do next.
    TestBed.inject(RestTimer).adjust(-135);
    await fixture.whenStable();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    expect(await dialog.getTitleText()).toBe('Rest over');
    expect(await dialog.getText()).toContain('Set 2 · Bench press · 40 kg × 10');
    expect(document.activeElement?.textContent).toContain('Next');

    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Next' }))).click();
    await fixture.whenStable();
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(0);
    expect(TestBed.inject(RestTimer).cueShown()).toBe(false);
    expect(restCard()).toBeNull();
    lastSave();
  });

  it('changes a single set only', async () => {
    const { fixture, fieldValues, button, lastSave } = await render();

    await (await button('Less: Set 3, reps', 'Bench press')).click();
    await fixture.whenStable();

    expect(fieldValues('Bench press')).toEqual(['40', '10', '40', '10', '40', '9']);
    expect(lastSave().exercises[0].targetReps).toBe(10);
  });

  it('opens the exercise of the next set, then moves with previous / next and the select', async () => {
    const { fixture, element, loader, card, navigation } = await render();
    expect(card('Bench press')).not.toBeNull();
    expect(element.querySelector('[aria-current="true"]')?.textContent).toContain('Bench press');
    expect(await (await navigation('Previous exercise')).isDisabled()).toBe(true);

    await (await navigation('Next exercise')).click();
    await fixture.whenStable();
    expect(card('Plank')).not.toBeNull();
    expect(await (await navigation('Next exercise')).isDisabled()).toBe(true);

    const select = await loader.getHarness(RadFormInputSelectHarness);
    expect(await select.getValueText()).toBe('2. Plank · 0/2');
    await select.selectOption({ text: '1. Bench press · 0/3' });
    await fixture.whenStable();
    expect(card('Bench press')).not.toBeNull();
    expect(card('Plank')).toBeNull();
    // Opening an exercise changes nothing in the session: there is nothing to save.
    TestBed.inject(LiveSession).saveNow();
    httpTesting.expectNone((request) => request.method === 'PUT');
  });

  it("moves with the sidebar's previous / next, which landscape shows under the exercise list", async () => {
    const { fixture, loader, card, text } = await render();
    // jsdom applies no orientation, so both copies render: these are the sidebar's.
    const sidebarNavigation = (ariaLabel: string) =>
      loader.getHarness(RadButtonHarness.with({ ariaLabel, ancestor: 'aside' }));
    const position = () => text(fixture.nativeElement.querySelector('aside nav'));
    expect(position()).toBe('Exercise 1 of 2');
    expect(await (await sidebarNavigation('Previous exercise')).isDisabled()).toBe(true);

    await (await sidebarNavigation('Next exercise')).click();
    await fixture.whenStable();
    expect(card('Plank')).not.toBeNull();
    expect(position()).toBe('Exercise 2 of 2');
    expect(await (await sidebarNavigation('Next exercise')).isDisabled()).toBe(true);

    await (await sidebarNavigation('Previous exercise')).click();
    await fixture.whenStable();
    expect(card('Bench press')).not.toBeNull();
    expect(
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Add exercise', ancestor: 'aside' }))).isDisabled(),
    ).toBe(false);
  });

  it("opens the exercise of the next set when the rest's end dialog closes", async () => {
    const { fixture, card, button, openFromList, lastSave } = await render();
    await (await button('Log set 1', 'Bench press')).click();
    await openFromList('Plank');

    TestBed.inject(RestTimer).adjust(-120);
    await fixture.whenStable();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Next' }))).click();
    await fixture.whenStable();
    expect(card('Bench press')).not.toBeNull();
    lastSave();
  });

  it("opens the rest's end dialog once, and closes it when the page is left", async () => {
    const { fixture, button, lastSave } = await render();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    await (await button('Log set 1', 'Bench press')).click();
    TestBed.inject(RestTimer).adjust(-120);
    await fixture.whenStable();

    // The save's answer replaces the session while the dialog is open.
    lastSave();
    await fixture.whenStable();
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(1);

    fixture.destroy();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("offers the note and mark once the exercise's last set to log is logged, in any order", async () => {
    const { fixture, card, button, lastSave } = await render();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    for (const number of [3, 1]) {
      await (await button(`Log set ${number}`, 'Bench press')).click();
    }
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(0);

    await (await button('Log set 2', 'Bench press')).click();
    await fixture.whenStable();
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    expect(await dialog.getTitleText()).toBe('Bench press: note and mark');
    // Every set met the target: increase is pre-selected, and says so until the user picks a mark.
    const marks = await dialog.getHarness(RadFormInputRadioGroupHarness);
    expect(await (await marks.getCheckedRadio())?.getLabel()).toBe('Increase');
    expect(await dialog.getText()).toContain('Increase pre-selected');
    await (await dialog.getHarness(RadFormInputTextareaHarness)).setValue('Elbows in');
    await marks.checkRadio({ label: 'Keep' });
    expect(await dialog.getText()).not.toContain('Increase pre-selected');

    // Done goes on to the exercise of the next set; the logging stays on the exercise until then.
    expect(card('Bench press')).not.toBeNull();
    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Done' }))).click();
    await fixture.whenStable();
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(0);
    expect(card('Plank')).not.toBeNull();
    const saved = lastSave();
    expect(saved.exercises[0].note).toBe('Elbows in');
    expect(saved.exercises[0].mark).toBe('KEEP');
  });

  it('offers the note and mark again when an undone last set is logged again', async () => {
    const { fixture, card, button, openFromList, lastSave } = await render();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const done = async () => {
      const dialog = await documentLoader.getHarness(
        RadDialogHarness.with({ titleText: 'Bench press: note and mark' }),
      );
      await (await dialog.getHarness(RadButtonHarness.with({ text: 'Done' }))).click();
      await fixture.whenStable();
    };
    for (const number of [1, 2, 3]) {
      await (await button(`Log set ${number}`, 'Bench press')).click();
    }
    await done();
    expect(card('Plank')).not.toBeNull();

    await openFromList('Bench press');
    await (await button('Undo set 2', 'Bench press')).click();
    await fixture.whenStable();
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(0);

    await (await button('Log set 2', 'Bench press')).click();
    await fixture.whenStable();
    await done();
    expect(card('Plank')).not.toBeNull();
    lastSave();
  });

  describe("once the session's last set is logged", () => {
    // Every set logged, the plank's last by a tap, and the note and mark that tap brings up closed.
    async function complete() {
      const page = await render();
      const documentLoader = TestbedHarnessEnvironment.documentRootLoader(page.fixture);
      TestBed.inject(LiveSession).change((session) => ({
        ...session,
        exercises: session.exercises.map((exercise, index) => ({
          ...exercise,
          sets: exercise.sets.map((set, setIndex) => ({
            ...set,
            timeSeconds: index === 1 ? 30 : null,
            loggedAt: index === 1 && setIndex === 1 ? null : new Date().toISOString(),
          })),
        })),
      }));
      await page.openFromList('Plank');
      await (await page.button('Log set 2', 'Plank')).click();
      await page.fixture.whenStable();
      const noteAndMark = await documentLoader.getHarness(RadDialogHarness);
      expect(await noteAndMark.getTitleText()).toBe('Plank: note and mark');
      await noteAndMark.close();
      await page.fixture.whenStable();
      return { ...page, documentLoader, summary: await documentLoader.getHarness(RadDialogHarness) };
    }

    it('sums the session up, without a rest, and offers it only after a log', async () => {
      const { fixture, element, loader, documentLoader, summary, lastSave } = await complete();
      expect(await summary.getTitleText()).toBe('All sets done');
      const summaryText = await summary.getText();
      expect(summaryText).toContain('Logged sets: 5.');
      expect(summaryText).toContain('10 · 10 · 10 @ 40 kg');
      expect(summaryText).toContain('30 s · 30 s');
      expect(TestBed.inject(RestTimer).rest()).toBeNull();

      await summary.close();
      await fixture.whenStable();
      expect(element.querySelector('article[aria-label="Plank"]')).not.toBeNull();
      await (
        await loader.getHarness(
          RadButtonHarness.with({ text: 'Note and mark', ancestor: 'article[aria-label="Plank"]' }),
        )
      ).click();
      await (await documentLoader.getHarness(RadDialogHarness)).close();
      await fixture.whenStable();
      expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(0);
      lastSave();
    });

    it('opens the exercise picker from the summary', async () => {
      const { fixture, documentLoader, summary, lastSave } = await complete();
      await (await summary.getHarness(RadButtonHarness.with({ text: 'Add exercise' }))).click();
      await fixture.whenStable();
      const picker = await documentLoader.getHarness(RadDialogHarness);
      expect(await picker.getTitleText()).toBe(english.session.addExerciseTitle);
      await picker.close();
      lastSave();
    });

    it('finishes the session from the summary', async () => {
      const { summary } = await complete();
      await (await summary.getHarness(RadButtonHarness.with({ text: 'Finish session' }))).click();
      const save = await nextRequest((request) => request.method === 'PUT');
      const body = save.request.body as SessionRequest;
      expect(body.finishedAt).not.toBeNull();
      save.flush({ message: 'Down' }, { status: 500, statusText: 'Server error' });
    });

    it('takes the summary along when the page is left', async () => {
      const { fixture, lastSave } = await complete();
      lastSave();
      fixture.destroy();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });
  });

  it('asks a swapped or extra exercise for the note only', async () => {
    const { fixture, loader, button, navigation, lastSave } = await render();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    // Plank swapped for Bench press, and Plank added as an extra: as the pickers would leave the session.
    TestBed.inject(LiveSession).change((session) =>
      addExtraExercise(
        swapExercise(session, session.exercises[1].id, {
          exerciseId: benchPress.id,
          exerciseName: benchPress.name,
          target: { weight: 40, reps: 10, timeSeconds: null },
        }),
        { exerciseId: plank.id, exerciseName: plank.name, target: { weight: null, reps: null, timeSeconds: 30 } },
        extraExerciseSets,
      ),
    );
    await fixture.whenStable();
    const expectNoteOnly = async (name: string) => {
      const dialog = await documentLoader.getHarness(RadDialogHarness.with({ titleText: `${name}: note` }));
      expect(await dialog.getAllHarnesses(RadFormInputRadioGroupHarness)).toHaveLength(0);
      expect(await dialog.getText()).toContain('No progression');
      await (await dialog.getHarness(RadButtonHarness.with({ text: 'Done' }))).click();
      await fixture.whenStable();
    };

    // The swap's card button.
    await (await navigation('Next exercise')).click();
    await fixture.whenStable();
    await (
      await loader.getHarness(RadButtonHarness.with({ text: 'Note', ancestor: 'article[aria-label="Bench press"]' }))
    ).click();
    await fixture.whenStable();
    await expectNoteOnly('Bench press');

    // The extra's last set.
    for (let step = 0; step < 2; step++) {
      await (await navigation('Next exercise')).click();
      await fixture.whenStable();
    }
    for (const number of [1, 2, 3]) {
      await (await button(`Log set ${number}`, 'Plank')).click();
    }
    await fixture.whenStable();
    await expectNoteOnly('Plank');
    lastSave();
  });

  it('reopens the note and mark from the card, and closing it opens the exercise of the next set', async () => {
    const { fixture, loader, card, openFromList } = await render();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    await openFromList('Plank');

    await (
      await loader.getHarness(RadButtonHarness.with({ text: 'Note and mark', ancestor: 'article[aria-label="Plank"]' }))
    ).click();
    await fixture.whenStable();
    const dialog = await documentLoader.getHarness(RadDialogHarness.with({ titleText: 'Plank: note and mark' }));
    expect(await (await (await dialog.getHarness(RadFormInputRadioGroupHarness)).getCheckedRadio())?.getLabel()).toBe(
      'Keep',
    );

    // Escape closes it like Done: the next set to log is Bench press's first.
    await dialog.close();
    await fixture.whenStable();
    expect(card('Bench press')).not.toBeNull();
    // Opening and closing it changed nothing: there is nothing to save.
    TestBed.inject(LiveSession).saveNow();
    httpTesting.expectNone((request) => request.method === 'PUT');
  });
});
