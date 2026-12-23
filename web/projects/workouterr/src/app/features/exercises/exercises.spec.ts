import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputCheckboxHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { RadFormInputSwitchHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-switch/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { RadToastHarness } from '@rrzadca/radinf-ui/toast/testing';
import type { ExerciseResponse, StravaExerciseFamilyResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../core/icons';
import { Exercises } from './exercises';
import { StravaExerciseTypes } from './strava-exercise-types';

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
const lunge: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a03',
  name: 'Walking lunge',
  description: null,
  metrics: 'REPS',
  weightStep: null,
  timeStepSeconds: null,
  perSide: true,
  muscleGroups: ['LEGS'],
  isArchived: false,
};

const stravaFamilies: StravaExerciseFamilyResponse[] = [
  {
    name: 'Bench Press',
    metrics: 'WEIGHT_REPS',
    muscleGroups: ['CHEST', 'SHOULDERS', 'ARMS'],
    types: [
      { type: 'BARBELL_BENCH_PRESS', label: 'Barbell bench press' },
      { type: 'DUMBBELL_BENCH_PRESS', label: 'Dumbbell bench press' },
    ],
  },
  {
    name: 'Plank',
    metrics: 'TIME',
    muscleGroups: ['CORE'],
    types: [
      { type: 'PLANK', label: 'Plank' },
      { type: 'SIDE_PLANK', label: 'Side plank' },
    ],
  },
];

describe('Exercises', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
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

  afterEach(() => httpTesting.verify());

  function expectList(archived: boolean) {
    return httpTesting.expectOne(
      (request) => request.url === '/api/exercises' && request.params.get('archived') === String(archived),
    );
  }

  async function render(exercises: ExerciseResponse[] = [benchPress, plank, lunge]) {
    // Strava's list is answered up front: harnesses wait for the page to be stable, which it isn't while the editor's
    // request is open.
    TestBed.inject(StravaExerciseTypes);
    TestBed.tick();
    httpTesting.expectOne('/api/strava/exercise-types').flush(stravaFamilies);
    const fixture = TestBed.createComponent(Exercises);
    fixture.detectChanges();
    expectList(false).flush(exercises);
    await fixture.whenStable();
    return page(fixture);
  }

  function page(fixture: ComponentFixture<Exercises>) {
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);

    // The requests' answers resolve over several promises.
    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    function rowNames() {
      return [...element.querySelectorAll('li button')].map(
        (row) => row.querySelector('span span')?.textContent?.trim() ?? '',
      );
    }

    async function openRow(name: string) {
      const row = [...element.querySelectorAll<HTMLButtonElement>('li button')].find((button) =>
        button.textContent?.includes(name),
      );
      row!.click();
      await fixture.whenStable();
    }

    // The form's dialog renders in the overlay at the end of <body>, outside the page.
    function editor(): Promise<HarnessLoader> {
      return documentLoader.getChildLoader('app-exercise-editor-dialog');
    }

    function editorElement() {
      return document.querySelector('app-exercise-editor-dialog');
    }

    async function field(label: string) {
      const formField = await (await editor()).getHarness(RadFormFieldHarness.with({ label }));
      return { formField, input: await formField.getHarness(RadFormInputTextHarness) };
    }

    // A button on the page or in an open dialog.
    async function clickButton(text: string) {
      await (await documentLoader.getHarness(RadButtonHarness.with({ text }))).click();
    }

    // The editor's Strava exercise field: the button that opens the picker, and the clear button once linked.
    function stravaButtons() {
      return documentLoader.getAllHarnesses(
        RadButtonHarness.with({ ancestor: '[aria-labelledby="strava-exercise-label"]' }),
      );
    }

    async function stravaExerciseShown() {
      return (await stravaButtons())[0].getText();
    }

    // Opens the picker, searches and taps the type with the given label.
    async function pickStravaExercise(search: string, label: string) {
      await (await stravaButtons())[0].click();
      const picker = await documentLoader.getChildLoader('app-strava-exercise-picker-dialog');
      await (await picker.getHarness(RadFormInputTextHarness)).setValue(search);
      const shown = [...document.querySelectorAll<HTMLButtonElement>('app-strava-exercise-picker-dialog li button')];
      shown.find((button) => button.textContent?.trim() === label)!.click();
      await settle();
    }

    async function checkedMetrics() {
      const radioGroup = await (await editor()).getHarness(RadFormInputRadioGroupHarness);
      return (await radioGroup.getCheckedRadio())?.getLabel();
    }

    function stravaPickerLabels() {
      return [...document.querySelectorAll('app-strava-exercise-picker-dialog li button')].map(
        (button) => button.textContent?.trim() ?? '',
      );
    }

    return {
      fixture,
      element,
      loader,
      documentLoader,
      settle,
      rowNames,
      openRow,
      editor,
      editorElement,
      field,
      clickButton,
      stravaButtons,
      stravaExerciseShown,
      pickStravaExercise,
      stravaPickerLabels,
      checkedMetrics,
    };
  }

  it('lists the exercises with their groups, metrics and step', async () => {
    const { element, rowNames } = await render();

    expect(rowNames()).toEqual(['Bench press', 'Plank', 'Walking lunge']);
    // Each row's cells, a cell's parts (name and "per side", or the badges) joined with a space.
    const rows = [...element.querySelectorAll('li button')].map((row) =>
      [...row.children].map((cell) =>
        (cell.children.length ? [...cell.children] : [cell]).map((part) => part.textContent?.trim()).join(' '),
      ),
    );
    expect(rows).toEqual([
      ['Bench press', 'Chest Shoulders Arms', 'Weight + reps', '2.5 kg'],
      ['Plank', 'Core', 'Time', '5 s'],
      ['Walking lunge per side', 'Legs', 'Reps', '1 rep'],
    ]);
  });

  it('filters by muscle group and by name', async () => {
    const { loader, rowNames, fixture } = await render();
    const filters = await loader.getChildLoader('[role="group"]');

    await (await filters.getHarness(RadFormInputCheckboxHarness.with({ label: 'Core' }))).check();
    await (await filters.getHarness(RadFormInputCheckboxHarness.with({ label: 'Legs' }))).check();
    expect(rowNames()).toEqual(['Plank', 'Walking lunge']);

    await (await loader.getHarness(RadFormInputTextHarness.with({ selector: '[type="search"]' }))).setValue('PLA');
    await fixture.whenStable();
    expect(rowNames()).toEqual(['Plank']);
  });

  it('creates an exercise from the form, trimming the texts and sending only its step', async () => {
    const { editor, field, clickButton, settle, rowNames, documentLoader } = await render();

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('  Incline press ');
    await (await field('Weight step (kg)')).input.setValue('1,25');
    await (await (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label: 'Chest' }))).check();
    await clickButton('Save');

    const create = httpTesting.expectOne({ method: 'POST', url: '/api/exercises' });
    expect(create.request.body).toEqual({
      name: 'Incline press',
      description: null,
      metrics: 'WEIGHT_REPS',
      weightStep: 1.25,
      timeStepSeconds: null,
      perSide: false,
      muscleGroups: ['CHEST'],
      stravaExerciseType: null,
      showInProgress: false,
    });
    create.flush({
      ...benchPress,
      id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a04',
      name: 'Incline press',
      weightStep: 1.25,
    });
    await settle();

    expect(rowNames()).toEqual(['Bench press', 'Incline press', 'Plank', 'Walking lunge']);
    const toast = await documentLoader.getHarness(RadToastHarness);
    expect(await toast.getMessage()).toBe('Exercise saved');
  });

  it('sends the time step of a timed exercise', async () => {
    const { editor, field, clickButton } = await render();

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('Side plank');
    await (await (await editor()).getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label: 'Time' });
    await (await field('Time step (seconds)')).input.setValue('10');
    await (await (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label: 'Core' }))).check();
    await clickButton('Save');

    const create = httpTesting.expectOne({ method: 'POST', url: '/api/exercises' });
    expect(create.request.body).toMatchObject({ metrics: 'TIME', weightStep: null, timeStepSeconds: 10 });
  });

  it('asks weight + time for both steps, the time step for the +/- buttons only, and sends both', async () => {
    const { editor, field, clickButton } = await render();

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('Farmer’s walk');
    await (await (await editor()).getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label: 'Weight + time' });
    await (await field('Weight step (kg)')).input.setValue('2');
    const timeStep = await field('Time step (seconds)');
    expect(await timeStep.formField.getHint()).toBe(
      'Used by the +/− buttons; progression follows the routine’s time ladder.',
    );
    await timeStep.input.setValue('5');
    await (await (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label: 'Forearms' }))).check();
    await clickButton('Save');

    const create = httpTesting.expectOne({ method: 'POST', url: '/api/exercises' });
    expect(create.request.body).toMatchObject({ metrics: 'WEIGHT_TIME', weightStep: 2, timeStepSeconds: 5 });
  });

  it('checks both steps of a weight + time exercise', async () => {
    const { editor, field, clickButton } = await render();

    await clickButton('New exercise');
    await (await (await editor()).getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label: 'Weight + time' });
    await (await field('Weight step (kg)')).input.setValue('0');
    await (await field('Time step (seconds)')).input.setValue('1:30');
    await clickButton('Save');

    httpTesting.expectNone({ method: 'POST', url: '/api/exercises' });
    expect(await (await field('Weight step (kg)')).formField.getErrors()).toEqual([
      'Enter a step from 0.01 to 100 kg, with at most 2 decimals.',
    ]);
    expect(await (await field('Time step (seconds)')).formField.getErrors()).toEqual([
      'Enter whole seconds, from 1 to 600.',
    ]);
  });

  it('refuses what the API would refuse, without sending it', async () => {
    const { editorElement, field, clickButton } = await render();

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('   ');
    await (await field('Weight step (kg)')).input.setValue('1.255');
    await clickButton('Save');

    expect(await (await field('Name')).formField.getErrors()).toEqual(['Enter a name.']);
    expect(await (await field('Weight step (kg)')).formField.getErrors()).toEqual([
      'Enter a step from 0.01 to 100 kg, with at most 2 decimals.',
    ]);
    expect(editorElement()?.querySelector('#muscle-groups-error')?.textContent?.trim()).toBe(
      'Pick at least one muscle group.',
    );
  });

  it('accepts a weight step that floating point would get wrong', async () => {
    const { editor, field, clickButton } = await render();

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('Cable fly');
    await (await field('Weight step (kg)')).input.setValue('1.15');
    await (await (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label: 'Chest' }))).check();
    await clickButton('Save');

    expect(httpTesting.expectOne({ method: 'POST', url: '/api/exercises' }).request.body.weightStep).toBe(1.15);
  });

  it('edits an exercise in a dialog, which closes once it is saved', async () => {
    const { openRow, field, clickButton, settle, rowNames, editorElement } = await render();

    await openRow('Bench press');
    expect(await (await field('Name')).input.getValue()).toBe('Bench press');
    expect(await (await field('Weight step (kg)')).input.getValue()).toBe('2.5');
    await (await field('Name')).input.setValue('Flat bench press');
    await clickButton('Save');

    const update = httpTesting.expectOne({ method: 'PUT', url: `/api/exercises/${benchPress.id}` });
    expect(update.request.body).toMatchObject({ name: 'Flat bench press', weightStep: 2.5 });
    update.flush({ ...benchPress, name: 'Flat bench press' });
    await settle();

    expect(editorElement()).toBeNull();
    expect(rowNames()).toEqual(['Flat bench press', 'Plank', 'Walking lunge']);
  });

  it('fills a new exercise from the Strava type picked, then sends the link', async () => {
    const { editor, field, clickButton, stravaExerciseShown, pickStravaExercise, checkedMetrics } = await render();

    await clickButton('New exercise');
    expect(await stravaExerciseShown()).toBe('None');
    await pickStravaExercise('side', 'Side plank');

    expect(await stravaExerciseShown()).toBe('Side plank');
    expect(await (await field('Name')).input.getValue()).toBe('Side plank');
    expect(await checkedMetrics()).toBe('Time');
    expect(
      await (await (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label: 'Core' }))).isChecked(),
    ).toBe(true);
    await clickButton('Save');

    const create = httpTesting.expectOne({ method: 'POST', url: '/api/exercises' });
    expect(create.request.body).toMatchObject({
      name: 'Side plank',
      metrics: 'TIME',
      timeStepSeconds: 5,
      muscleGroups: ['CORE'],
      stravaExerciseType: 'SIDE_PLANK',
    });
  });

  it('fills only the fields left unchanged, and a second pick replaces what the first filled', async () => {
    const { editor, field, clickButton, pickStravaExercise, checkedMetrics } = await render();
    const checkbox = async (label: string) => (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label }));

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('Floor press');
    await pickStravaExercise('plank', 'Plank');
    expect(await (await field('Name')).input.getValue()).toBe('Floor press');
    expect(await (await checkbox('Core')).isChecked()).toBe(true);

    await (await checkbox('Legs')).check();
    await pickStravaExercise('bench', 'Barbell bench press');

    expect(await (await field('Name')).input.getValue()).toBe('Floor press');
    expect(await checkedMetrics()).toBe('Weight + reps');
    expect(await (await checkbox('Core')).isChecked()).toBe(true);
    expect(await (await checkbox('Legs')).isChecked()).toBe(true);
    expect(await (await checkbox('Chest')).isChecked()).toBe(false);
  });

  it('searches Strava types by label or family, under their families', async () => {
    const { clickButton, stravaButtons, documentLoader, stravaPickerLabels } = await render();

    await clickButton('New exercise');
    await (await stravaButtons())[0].click();
    const picker = await documentLoader.getChildLoader('app-strava-exercise-picker-dialog');
    expect(stravaPickerLabels()).toEqual(['Barbell bench press', 'Dumbbell bench press', 'Plank', 'Side plank']);

    await (await picker.getHarness(RadFormInputTextHarness)).setValue('DUMBBELL');
    expect(stravaPickerLabels()).toEqual(['Dumbbell bench press']);
    await (await picker.getHarness(RadFormInputTextHarness)).setValue('bench press');
    expect(stravaPickerLabels()).toEqual(['Barbell bench press', 'Dumbbell bench press']);
    const headings = [...document.querySelectorAll('app-strava-exercise-picker-dialog h3')];
    expect(headings.map((heading) => heading.textContent?.trim())).toEqual(['Bench Press']);
    await (await picker.getHarness(RadFormInputTextHarness)).setValue('deadlift');
    expect(document.querySelector('app-strava-exercise-picker-dialog')?.textContent).toContain(
      'No Strava exercises match.',
    );
  });

  it('links an existing exercise without changing its fields, and clears the link', async () => {
    const { openRow, field, clickButton, settle, stravaButtons, stravaExerciseShown, pickStravaExercise } =
      await render([{ ...benchPress, stravaExerciseType: 'BARBELL_BENCH_PRESS' }, plank, lunge]);

    await openRow('Plank');
    await pickStravaExercise('side', 'Side plank');
    expect(await (await field('Name')).input.getValue()).toBe('Plank');
    await clickButton('Save');
    const update = httpTesting.expectOne({ method: 'PUT', url: `/api/exercises/${plank.id}` });
    expect(update.request.body).toMatchObject({ name: 'Plank', stravaExerciseType: 'SIDE_PLANK' });
    update.flush({ ...plank, stravaExerciseType: 'SIDE_PLANK' });
    await settle();

    await openRow('Bench press');
    expect(await stravaExerciseShown()).toBe('Barbell bench press');
    await (await stravaButtons())[1].click();
    expect(await stravaExerciseShown()).toBe('None');
    await clickButton('Save');
    expect(httpTesting.expectOne({ method: 'PUT', url: `/api/exercises/${benchPress.id}` }).request.body).toMatchObject(
      { stravaExerciseType: null },
    );
  });

  it('closes the dialog on Cancel at once when nothing changed', async () => {
    const { openRow, clickButton, settle, editorElement } = await render();

    await openRow('Bench press');
    await clickButton('Cancel');
    await settle();

    expect(editorElement()).toBeNull();
    expect(document.querySelector('app-discard-changes-dialog')).toBeNull();
  });

  it('asks before Cancel throws away a change, and sends nothing', async () => {
    const { openRow, field, clickButton, settle, rowNames, editorElement } = await render();

    await openRow('Bench press');
    await (await field('Name')).input.setValue('Flat bench press');
    await clickButton('Cancel');
    await settle();
    expect(document.querySelector('app-discard-changes-dialog')?.textContent).toContain('Discard your changes?');

    await clickButton('Keep editing');
    await settle();
    expect(editorElement()).not.toBeNull();
    expect(await (await field('Name')).input.getValue()).toBe('Flat bench press');

    await clickButton('Cancel');
    await settle();
    await clickButton('Discard');
    await settle();
    expect(editorElement()).toBeNull();
    expect(rowNames()).toEqual(['Bench press', 'Plank', 'Walking lunge']);
  });

  it('archives an exercise, which leaves the active list', async () => {
    const { openRow, clickButton, settle, rowNames, editorElement } = await render();

    await openRow('Plank');
    await clickButton('Archive');
    httpTesting
      .expectOne({ method: 'POST', url: `/api/exercises/${plank.id}/archive` })
      .flush({ ...plank, isArchived: true });
    await settle();

    expect(rowNames()).toEqual(['Bench press', 'Walking lunge']);
    expect(editorElement()).toBeNull();
  });

  it('lists the routines that stop an exercise being archived', async () => {
    const { openRow, clickButton, settle, documentLoader, rowNames } = await render();

    await openRow('Bench press');
    await clickButton('Archive');
    respondInRoutines(httpTesting.expectOne({ method: 'POST', url: `/api/exercises/${benchPress.id}/archive` }));
    await settle();

    const dialog = await documentLoader.getHarness(RadDialogHarness.with({ titleText: "Can't archive this exercise" }));
    expect(await dialog.getTitleText()).toBe("Can't archive this exercise");
    expect(await dialog.getText()).toContain('“Bench press” is in these routines. Remove it from them first:');
    expect(await dialog.getText()).toContain('Push day');
    expect(await dialog.getText()).toContain('Full body');
    expect(rowNames()).toContain('Bench press');
  });

  // Task 74, AC-19
  it('offers to show a weight + reps exercise in progress, with the stored choice, and sends it', async () => {
    const { openRow, editor, clickButton } = await render([{ ...benchPress, showInProgress: true }, plank]);
    const shown = RadFormInputSwitchHarness.with({ label: 'Show in progress' });

    await openRow('Bench press');
    const option = await (await editor()).getHarness(shown);
    expect(await option.isChecked()).toBe(true);
    await clickButton('Save');
    expect(httpTesting.expectOne({ method: 'PUT' }).request.body).toMatchObject({ showInProgress: true });
  });

  it.each(['Reps', 'Time', 'Weight + time'])('has no such choice for %s, and sends it off', async (metrics) => {
    const { openRow, editor, clickButton } = await render([{ ...benchPress, showInProgress: true }]);
    const shown = RadFormInputSwitchHarness.with({ label: 'Show in progress' });

    await openRow('Bench press');
    const radioGroup = await (await editor()).getHarness(RadFormInputRadioGroupHarness);
    await radioGroup.checkRadio({ label: metrics });
    expect(await (await editor()).getAllHarnesses(shown)).toHaveLength(0);
    await clickButton('Save');

    expect(httpTesting.expectOne({ method: 'PUT' }).request.body).toMatchObject({ showInProgress: false });
  });

  // Task 74, AC-20
  it('says how many exercises can be shown in progress when one more is refused, and keeps the form', async () => {
    const { openRow, editor, editorElement, field, clickButton, settle } = await render();

    await openRow('Bench press');
    await (await field('Name')).input.setValue('Incline press');
    const option = await (await editor()).getHarness(RadFormInputSwitchHarness.with({ label: 'Show in progress' }));
    expect(await option.isChecked()).toBe(false);
    await option.check();
    await clickButton('Save');
    httpTesting
      .expectOne({ method: 'PUT', url: `/api/exercises/${benchPress.id}` })
      .flush(
        { status: 400, errors: { ShowInProgress: ['Too many.'] }, maxShownInProgress: 6 },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();

    expect(editorElement()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'At most 6 exercises can be shown in progress, archived ones included. Turn another one off first.',
    );
    expect(await (await field('Name')).input.getValue()).toBe('Incline press');
    expect(await option.isChecked()).toBe(true);
  });

  it('says a create went over the exercise limit', async () => {
    const { field, clickButton, settle, editor, editorElement } = await render();

    await clickButton('New exercise');
    await (await field('Name')).input.setValue('Incline press');
    await (await (await editor()).getHarness(RadFormInputCheckboxHarness.with({ label: 'Chest' }))).check();
    await clickButton('Save');
    httpTesting
      .expectOne({ method: 'POST', url: '/api/exercises' })
      .flush({ title: 'Too many exercises.', status: 409 }, { status: 409, statusText: 'Conflict' });
    await settle();

    expect(editorElement()?.querySelector('[role="alert"]')?.textContent).toContain(
      "You've reached the most exercises",
    );
  });

  it('treats an archive 409 without routines as a server error, not the exercise limit', async () => {
    const { openRow, clickButton, settle, editorElement } = await render();

    await openRow('Bench press');
    await clickButton('Archive');
    httpTesting
      .expectOne({ method: 'POST', url: `/api/exercises/${benchPress.id}/archive` })
      .flush({ title: 'Conflict.', status: 409 }, { status: 409, statusText: 'Conflict' });
    await settle();

    const alert = editorElement()?.querySelector('[role="alert"]')?.textContent;
    expect(alert).toContain('Something went wrong on our side');
    expect(alert).not.toContain("You've reached the most exercises");
  });

  it('shows the archive and restores from it', async () => {
    const { fixture, element, openRow, clickButton, settle, rowNames } = await render();

    // Clicked directly: a harness waits for the page to be stable, which it isn't until the list request is answered.
    const archivedRadio = [...element.querySelectorAll('rad-form-input-radio')].find((radio) =>
      radio.textContent?.includes('Archived'),
    );
    archivedRadio!.querySelector('input')!.click();
    fixture.detectChanges();
    expectList(true).flush([{ ...plank, isArchived: true }]);
    await settle();
    expect(rowNames()).toEqual(['Plank']);

    await openRow('Plank');
    await clickButton('Restore');
    httpTesting.expectOne({ method: 'POST', url: `/api/exercises/${plank.id}/restore` }).flush(plank);
    await settle();

    expect(rowNames()).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('The archive is empty.');
  });

  it('says so when a save could not reach the API', async () => {
    const { openRow, clickButton, settle, editorElement } = await render();

    await openRow('Plank');
    await clickButton('Save');
    httpTesting
      .expectOne({ method: 'PUT', url: `/api/exercises/${plank.id}` })
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    await settle();

    expect(editorElement()?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Workouterr");
  });
});

function respondInRoutines(request: TestRequest) {
  request.flush(
    {
      type: 'https://tools.ietf.org/html/rfc9110#section-15.5.10',
      title: 'The exercise is in routines.',
      status: 409,
      routines: [
        { id: '7a1c2b3d-0000-4000-8000-000000000001', name: 'Push day' },
        { id: '7a1c2b3d-0000-4000-8000-000000000002', name: 'Full body' },
      ],
    },
    { status: 409, statusText: 'Conflict' },
  );
}
