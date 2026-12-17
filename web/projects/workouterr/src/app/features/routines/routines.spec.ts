import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputCheckboxHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { RadToastHarness } from '@rrzadca/radinf-ui/toast/testing';
import type {
  ActivePlanResponse,
  ExerciseResponse,
  RoutineResponse,
  SessionPreloadResponse,
  SessionRequest,
} from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { OfflineStore } from '../../core/offline/offline-store';
import { Routines } from './routines';

const benchPress: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
  name: 'Bench press',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['CHEST', 'SHOULDERS', 'ARMS'],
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
  isArchived: false,
};
const squat: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a03',
  name: 'Back squat',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['LEGS'],
  isArchived: false,
};
const dip: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a04',
  name: 'Dip',
  description: null,
  metrics: 'REPS',
  weightStep: null,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['CHEST', 'ARMS'],
  isArchived: true,
};

const pushDay: RoutineResponse = {
  id: '7a1c2b3d-0000-4000-8000-000000000001',
  name: 'Push day',
  description: 'Heavy',
  isArchived: false,
  entries: [
    {
      id: '7a1c2b3d-0000-4000-8000-0000000000e1',
      exerciseId: benchPress.id,
      sets: 3,
      restSeconds: 120,
      repLadder: [8, 10, 12],
    },
    { id: '7a1c2b3d-0000-4000-8000-0000000000e2', exerciseId: plank.id, sets: 2, restSeconds: 60, repLadder: null },
  ],
};
const legDay: RoutineResponse = {
  id: '7a1c2b3d-0000-4000-8000-000000000002',
  name: 'Leg day',
  description: null,
  isArchived: false,
  entries: [
    { id: '7a1c2b3d-0000-4000-8000-0000000000e3', exerciseId: squat.id, sets: 5, restSeconds: 180, repLadder: [5] },
  ],
};

describe('Routines', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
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

  function expectList(url: string, archived: boolean) {
    return httpTesting.expectOne(
      (request) => request.url === url && request.params.get('archived') === String(archived),
    );
  }

  // `answerOthers`: answers what else the page asks for; it isn't stable while a request waits.
  async function render(
    routines: RoutineResponse[] = [legDay, pushDay],
    answerOthers: () => Promise<void> = () => Promise.resolve(),
  ) {
    const fixture = TestBed.createComponent(Routines);
    fixture.detectChanges();
    expectList('/api/routines', false).flush(routines);
    expectList('/api/exercises', false).flush([squat, benchPress, plank]);
    expectList('/api/exercises', true).flush([dip]);
    await answerOthers();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    function rows() {
      return [...element.querySelectorAll('li > button')].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
    }

    async function openRow(name: string) {
      [...element.querySelectorAll<HTMLButtonElement>('li > button')]
        .find((row) => row.textContent?.includes(name))!
        .click();
      await fixture.whenStable();
    }

    function editorElement() {
      return document.querySelector('app-routine-editor-dialog');
    }

    // The entries' exercise names, in their order.
    function entryNames() {
      return [...(editorElement()?.querySelectorAll('ol > li[aria-label]') ?? [])].map((entry) =>
        entry.getAttribute('aria-label'),
      );
    }

    async function button(text: string) {
      return documentLoader.getHarness(RadButtonHarness.with({ text }));
    }

    async function clickButton(text: string) {
      await (await button(text)).click();
    }

    async function clickLabelled(ariaLabel: string) {
      await (await documentLoader.getHarness(RadButtonHarness.with({ ariaLabel }))).click();
    }

    async function nameInput() {
      const editor = await documentLoader.getChildLoader('app-routine-editor-dialog');
      const field = await editor.getHarness(RadFormFieldHarness.with({ label: 'Name' }));
      return field.getHarness(RadFormInputTextHarness);
    }

    // An entry's sets and rest fields (its steppers' text inputs), and its new-rung field when it has a ladder.
    async function entryInputs(name: string) {
      const entry = `app-routine-editor-dialog li[aria-label="${name}"]`;
      const [sets, rest] = await documentLoader.getAllHarnesses(
        RadFormInputTextHarness.with({ ancestor: `${entry} app-stepper` }),
      );
      const rung = await documentLoader.getHarnessOrNull(
        RadFormInputTextHarness.with({ ancestor: `${entry} app-rep-ladder-editor` }),
      );
      return { sets, rest, rung };
    }

    // Picks an exercise in the picker that "Add exercise" opens.
    async function addExercise(name: string) {
      await clickButton('Add exercise');
      const picker = document.querySelector('app-exercise-picker-dialog')!;
      [...picker.querySelectorAll<HTMLButtonElement>('li button')]
        .find((row) => row.textContent?.includes(name))!
        .click();
      await settle();
    }

    return {
      fixture,
      element,
      documentLoader,
      settle,
      rows,
      openRow,
      editorElement,
      entryNames,
      button,
      clickButton,
      clickLabelled,
      nameInput,
      entryInputs,
      addExercise,
    };
  }

  it('lists the routines with their exercise count and description', async () => {
    const { rows } = await render();

    expect(rows()).toEqual(['Leg day 1 exercise', 'Push day 2 exercises · Heavy']);
  });

  it('builds a new routine: exercises from the picker, sets, rest and a sorted ladder', async () => {
    const { clickButton, clickLabelled, nameInput, entryInputs, addExercise, settle, rows, documentLoader } =
      await render();

    await clickButton('New routine');
    await (await nameInput()).setValue('  Upper body ');
    await addExercise('Bench press');
    await addExercise('Plank');

    const bench = await entryInputs('Bench press');
    await clickLabelled('More: Sets of Bench press');
    await bench.rest.setValue('2:30');
    await bench.rest.blur();
    await bench.rung!.setValue('6');
    await bench.rung!.blur();
    await clickLabelled('Remove 12 reps');
    const plankInputs = await entryInputs('Plank');
    expect(plankInputs.rung).toBeNull();
    await plankInputs.rest.setValue('45');
    await plankInputs.rest.blur();
    await clickButton('Save');

    const create = httpTesting.expectOne({ method: 'POST', url: '/api/routines' });
    expect(create.request.body).toEqual({
      name: 'Upper body',
      description: null,
      entries: [
        { id: null, exerciseId: benchPress.id, sets: 4, restSeconds: 150, repLadder: [6, 8, 10] },
        { id: null, exerciseId: plank.id, sets: 3, restSeconds: 45, repLadder: null },
      ],
    });
    create.flush({
      id: '7a1c2b3d-0000-4000-8000-000000000003',
      name: 'Upper body',
      description: null,
      isArchived: false,
      entries: [],
    });
    await settle();

    expect(rows()).toEqual(['Leg day 1 exercise', 'Push day 2 exercises · Heavy', 'Upper body 0 exercises']);
    expect(await (await documentLoader.getHarness(RadToastHarness)).getMessage()).toContain('Routine saved');
  });

  it('offers only active exercises in the picker, filtered by muscle group', async () => {
    const { clickButton, documentLoader } = await render();

    await clickButton('New routine');
    await clickButton('Add exercise');
    const picker = await documentLoader.getChildLoader('app-exercise-picker-dialog');
    const names = () =>
      [...document.querySelectorAll('app-exercise-picker-dialog li button')].map((row) =>
        row.querySelector('span span')?.textContent?.trim(),
      );
    expect(names()).toEqual(['Back squat', 'Bench press', 'Plank']);

    await (await picker.getHarness(RadFormInputCheckboxHarness.with({ label: 'Chest' }))).check();
    expect(names()).toEqual(['Bench press']);
  });

  it('reorders and removes entries, keeping the stored entries’ IDs', async () => {
    const { openRow, clickLabelled, clickButton, entryNames } = await render();

    await openRow('Push day');
    expect(entryNames()).toEqual(['Bench press', 'Plank']);
    await clickLabelled('Move Plank up');
    expect(entryNames()).toEqual(['Plank', 'Bench press']);
    await clickButton('Save');

    const update = httpTesting.expectOne({ method: 'PUT', url: `/api/routines/${pushDay.id}` });
    expect(update.request.body.entries).toEqual([
      { id: pushDay.entries[1].id, exerciseId: plank.id, sets: 2, restSeconds: 60, repLadder: null },
      { id: pushDay.entries[0].id, exerciseId: benchPress.id, sets: 3, restSeconds: 120, repLadder: [8, 10, 12] },
    ]);
  });

  it('leaves a removed entry out of the save', async () => {
    const { openRow, clickLabelled, clickButton, entryNames } = await render();

    await openRow('Push day');
    await clickLabelled('Remove Bench press from the routine');
    expect(entryNames()).toEqual(['Plank']);
    await clickButton('Save');

    const update = httpTesting.expectOne({ method: 'PUT', url: `/api/routines/${pushDay.id}` });
    expect(update.request.body.entries.map((entry: { id: string }) => entry.id)).toEqual([pushDay.entries[1].id]);
  });

  it('refuses a rung already on the ladder or out of range, and keeps the last rung', async () => {
    const { openRow, entryInputs, editorElement, documentLoader } = await render();

    await openRow('Leg day');
    const { rung } = await entryInputs('Back squat');
    await rung!.setValue('5');
    await rung!.blur();
    expect(editorElement()?.textContent).toContain('That rung is already on the ladder.');
    await rung!.setValue('101');
    await rung!.blur();
    expect(editorElement()?.textContent).toContain('Enter whole reps, from 1 to 100.');

    const lastRung = await documentLoader.getHarness(RadButtonHarness.with({ ariaLabel: 'Remove 5 reps' }));
    expect(await lastRung.isDisabled()).toBe(true);
  });

  it('keeps sets and rest within the limits, putting back a value it can’t read', async () => {
    const { openRow, entryInputs, documentLoader } = await render();

    await openRow('Leg day');
    const { sets, rest } = await entryInputs('Back squat');
    await sets.setValue('50');
    await sets.blur();
    expect(await sets.getValue()).toBe('20');
    expect(
      await (
        await documentLoader.getHarness(RadButtonHarness.with({ ariaLabel: 'More: Sets of Back squat' }))
      ).isDisabled(),
    ).toBe(true);
    await rest.setValue('soon');
    await rest.blur();
    expect(await rest.getValue()).toBe('3:00');
  });

  it('asks for a ladder when an entry’s exercise now tracks weight + reps', async () => {
    const plankWithWeight = { ...plank, metrics: 'WEIGHT_REPS' as const, weightStep: 2.5, timeStepSeconds: null };
    const fixture = TestBed.createComponent(Routines);
    fixture.detectChanges();
    expectList('/api/routines', false).flush([pushDay]);
    expectList('/api/exercises', false).flush([benchPress, plankWithWeight]);
    expectList('/api/exercises', true).flush([]);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('li button')!.click();
    await fixture.whenStable();

    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    await (await documentLoader.getHarness(RadButtonHarness.with({ text: 'Save' }))).click();

    httpTesting.expectNone({ method: 'PUT' });
    const editor = document.querySelector('app-routine-editor-dialog');
    expect(editor?.textContent).toContain('This exercise now tracks weight + reps: add at least one rung.');
    expect(editor?.querySelector('[role="alert"]')?.textContent).toContain('needs at least one rung');
  });

  it('lists the archived exercises that stop a routine being restored', async () => {
    const archivedRoutine: RoutineResponse = {
      ...legDay,
      isArchived: true,
      entries: [
        { id: '7a1c2b3d-0000-4000-8000-0000000000e4', exerciseId: dip.id, sets: 3, restSeconds: 90, repLadder: null },
      ],
    };
    const fixture = TestBed.createComponent(Routines);
    fixture.detectChanges();
    expectList('/api/routines', false).flush([]);
    expectList('/api/exercises', false).flush([]);
    expectList('/api/exercises', true).flush([dip]);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('No routines yet.');

    const archivedRadio = [...element.querySelectorAll('rad-form-input-radio')].find((radio) =>
      radio.textContent?.includes('Archived'),
    );
    archivedRadio!.querySelector('input')!.click();
    fixture.detectChanges();
    expectList('/api/routines', true).flush([archivedRoutine]);
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('li button')!.click();
    await fixture.whenStable();

    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    expect(document.querySelector('app-routine-editor-dialog')?.textContent).toContain('Archived');
    await (await documentLoader.getHarness(RadButtonHarness.with({ text: 'Restore' }))).click();
    httpTesting.expectOne({ method: 'POST', url: `/api/routines/${archivedRoutine.id}/restore` }).flush(
      {
        title: 'The routine holds archived exercises.',
        status: 409,
        exercises: [{ id: dip.id, name: 'Dip' }],
      },
      { status: 409, statusText: 'Conflict' },
    );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const dialog = await documentLoader.getHarness(RadDialogHarness.with({ titleText: "Can't restore this routine" }));
    expect(await dialog.getText()).toContain('“Leg day” holds exercises that are archived.');
    expect(await dialog.getText()).toContain('Dip');
  });

  it('lists the active plans that stop a routine being archived', async () => {
    const { openRow, clickButton, documentLoader, settle } = await render();

    await openRow('Leg day');
    await clickButton('Archive');
    httpTesting.expectOne({ method: 'POST', url: `/api/routines/${legDay.id}/archive` }).flush(
      {
        title: 'The routine is in plans.',
        status: 409,
        plans: [{ id: '5c1d0a2e-0000-4000-8000-000000000001', name: 'PPL' }],
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();

    const dialog = await documentLoader.getHarness(RadDialogHarness.with({ titleText: "Can't archive this routine" }));
    expect(await dialog.getText()).toContain('“Leg day” is in these plans.');
    expect(await dialog.getText()).toContain('PPL');
    // The editor stays open behind it.
    expect(document.querySelector('app-routine-editor-dialog')).not.toBeNull();
  });

  it('closes at once when nothing changed, even after moving an entry back', async () => {
    const { openRow, clickLabelled, clickButton, settle, editorElement } = await render();

    await openRow('Push day');
    await clickLabelled('Move Plank up');
    await clickLabelled('Move Plank down');
    await clickButton('Cancel');
    await settle();

    expect(editorElement()).toBeNull();
    expect(document.querySelector('app-discard-changes-dialog')).toBeNull();
  });

  it('asks before Escape or the backdrop throw away a change', async () => {
    const { openRow, clickLabelled, clickButton, settle, editorElement } = await render();
    const question = () => document.querySelector('app-discard-changes-dialog');

    await openRow('Push day');
    await clickLabelled('More: Sets of Bench press');

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(question()?.textContent).toContain('Discard your changes?');
    await clickButton('Keep editing');
    await settle();
    expect(question()).toBeNull();
    expect(editorElement()).not.toBeNull();

    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    await settle();
    expect(question()).not.toBeNull();
    await clickButton('Discard');
    await settle();
    expect(editorElement()).toBeNull();
  });

  it('says a create went over the routine limit', async () => {
    const { clickButton, nameInput, settle, editorElement } = await render();

    await clickButton('New routine');
    await (await nameInput()).setValue('Full body');
    await clickButton('Save');
    httpTesting
      .expectOne({ method: 'POST', url: '/api/routines' })
      .flush({ title: 'Too many routines.', status: 409 }, { status: 409, statusText: 'Conflict' });
    await settle();

    expect(editorElement()?.querySelector('[role="alert"]')?.textContent).toContain("You've reached the most routines");
  });

  // Logged in, unlike above: the page then keeps the preload the sessions start from.
  describe('starting a routine', () => {
    const userId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';
    // Leg day alone, so Push day is outside the plan.
    const legPlan: ActivePlanResponse = {
      plan: {
        id: '5c1d0a2e-0000-4000-8000-000000000001',
        name: 'Legs only',
        description: null,
        isActive: true,
        isArchived: false,
        entries: [{ id: '5c1d0a2e-0000-4000-8000-0000000000b1', routineId: legDay.id }],
      },
      rotation: {
        planId: '5c1d0a2e-0000-4000-8000-000000000001',
        nextEntryId: '5c1d0a2e-0000-4000-8000-0000000000b1',
        choices: [{ routineId: legDay.id, planEntryId: '5c1d0a2e-0000-4000-8000-0000000000b1' }],
        lastSession: null,
      },
    };
    const preloadOf = (routines: RoutineResponse[]): SessionPreloadResponse => ({
      routines,
      exercises: [squat, benchPress, plank],
      activePlan: legPlan,
      history: [],
    });

    // IndexedDB answers on real timers: waits for the request in short steps.
    async function nextRequest(method: string, url: string | RegExp) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const [found] = httpTesting.match(
          (request) =>
            request.method === method && (typeof url === 'string' ? request.url === url : url.test(request.url)),
        );
        if (found) {
          return found;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error(`No ${method} ${String(url)}.`);
    }

    async function logIn() {
      const loggingIn = TestBed.inject(AuthService).loadCurrentUser();
      httpTesting.expectOne('/api/auth/me').flush({ id: userId, email: 'me@example.com' });
      await loggingIn;
    }

    async function answerSettings() {
      (await nextRequest('GET', '/api/settings')).flush({
        displayName: null,
        theme: null,
        restTimerSound: true,
        language: 'en',
      });
    }

    function start(page: Awaited<ReturnType<typeof render>>, name: string) {
      const row = [...page.element.querySelectorAll('li')].find((item) => item.textContent?.includes(name))!;
      row.querySelector<HTMLButtonElement>('rad-button button')!.click();
    }

    async function answerNoSessionInProgress() {
      (await nextRequest('GET', '/api/sessions/in-progress')).flush(null, { status: 204, statusText: 'No Content' });
    }

    it('starts any routine, for the entry the rotation gives it', async () => {
      await logIn();
      const page = await render([legDay, pushDay], async () => {
        await answerSettings();
        (await nextRequest('GET', '/api/sessions/preload')).flush(preloadOf([legDay, pushDay]));
      });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      start(page, 'Leg day');
      await answerNoSessionInProgress();
      const save = await nextRequest('PUT', /^\/api\/sessions\//);
      expect(save.request.body).toMatchObject({
        routineId: legDay.id,
        planEntryId: legPlan.rotation.nextEntryId,
      });
      // No answer from the API: the session starts on this device.
      save.error(new ProgressEvent('error'));
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/session']));
    });

    it('waits for the preload that holds an edit just saved', async () => {
      await logIn();
      const page = await render([legDay, pushDay], async () => {
        await answerSettings();
        (await nextRequest('GET', '/api/sessions/preload')).flush(preloadOf([legDay, pushDay]));
      });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      await page.openRow('Push day');
      await page.clickLabelled('Remove Plank from the routine');
      await page.clickButton('Save');
      const edited = { ...pushDay, entries: [pushDay.entries[0]] };
      httpTesting.expectOne({ method: 'PUT', url: `/api/routines/${pushDay.id}` }).flush(edited);
      await vi.waitFor(() => expect(page.editorElement()).toBeNull());
      start(page, 'Push day');
      await answerNoSessionInProgress();
      const refresh = await nextRequest('GET', '/api/sessions/preload');
      await new Promise((resolve) => setTimeout(resolve, 50));
      httpTesting.expectNone((request) => request.method === 'PUT');

      refresh.flush(preloadOf([legDay, edited]));
      const save = await nextRequest('PUT', /^\/api\/sessions\//);
      const body = save.request.body as SessionRequest;
      expect(body.exercises.map((exercise) => exercise.exerciseId)).toEqual([benchPress.id]);
      // Outside the plan.
      expect(body.planEntryId).toBeNull();
      save.error(new ProgressEvent('error'));
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/session']));
    });

    it('can’t start an empty routine, nor an archived one', async () => {
      const { element, fixture, documentLoader } = await render([{ ...legDay, entries: [] }]);
      const startButtons = () => documentLoader.getAllHarnesses(RadButtonHarness.with({ text: 'Start' }));
      expect(await (await startButtons())[0].isDisabled()).toBe(true);

      [...element.querySelectorAll('rad-form-input-radio')]
        .find((radio) => radio.textContent?.includes('Archived'))!
        .querySelector('input')!
        .click();
      fixture.detectChanges();
      expectList('/api/routines', true).flush([{ ...pushDay, isArchived: true }]);
      await fixture.whenStable();

      expect(element.textContent).toContain('Push day');
      expect(await startButtons()).toEqual([]);
    });

    it('without a connection, lists the routines this device kept, to start but not to edit', async () => {
      await logIn();
      await TestBed.inject(OfflineStore).writePreload({ userId, preload: preloadOf([pushDay, legDay]) });
      const fixture = TestBed.createComponent(Routines);
      fixture.detectChanges();
      await answerSettings();
      const noConnection = () => new ProgressEvent('error');
      expectList('/api/routines', false).error(noConnection());
      expectList('/api/exercises', false).error(noConnection());
      expectList('/api/exercises', true).error(noConnection());
      (await nextRequest('GET', '/api/sessions/preload')).error(noConnection());
      const element = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => expect(element.textContent).toContain('you can start a routine, but not edit it'));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      const rows = [...element.querySelectorAll<HTMLButtonElement>('li > button')];
      expect(rows.map((row) => row.querySelector('span')?.textContent)).toEqual(['Leg day', 'Push day']);
      expect(rows.every((row) => row.disabled)).toBe(true);

      element.querySelector<HTMLButtonElement>('li rad-button button')!.click();
      // The session in progress, then (once there is none on the device) the new one's save: neither gets through. The
      // preload is asked for again, as this page load has none from the API yet.
      (await nextRequest('GET', '/api/sessions/preload')).error(noConnection());
      (await nextRequest('GET', '/api/sessions/in-progress')).error(noConnection());
      (await nextRequest('PUT', /^\/api\/sessions\//)).error(noConnection());
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/session']));

      // Back online, the page loads the lists again by itself.
      window.dispatchEvent(new Event('online'));
      (await nextRequest('GET', '/api/sessions/preload')).flush(preloadOf([pushDay, legDay]));
      expectList('/api/routines', false).flush([legDay]);
      expectList('/api/exercises', false).flush([squat]);
      expectList('/api/exercises', true).flush([]);
      await fixture.whenStable();
      expect(element.textContent).not.toContain('you can start a routine');
      expect(element.querySelector<HTMLButtonElement>('li > button')!.disabled).toBe(false);
      httpTesting.match((request) => request.method === 'PUT');
    });
  });
});
