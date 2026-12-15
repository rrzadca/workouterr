import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputSelectHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-select/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { PlanRequest, PlanResponse, RotationResponse, RoutineResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../shared/icons';
import { Plans } from './plans';

function routine(suffix: string, name: string, isArchived = false): RoutineResponse {
  return { id: `7a1c2b3d-0000-4000-8000-0000000000${suffix}`, name, description: null, isArchived, entries: [] };
}
const push = routine('a1', 'Push');
const pull = routine('a2', 'Pull');
const legs = routine('a3', 'Legs');
const oldFullBody = routine('a4', 'Full body', true);

const ppl: PlanResponse = {
  id: '5c1d0a2e-0000-4000-8000-000000000001',
  name: 'PPL',
  description: 'Three a week',
  isActive: true,
  isArchived: false,
  entries: [
    { id: '5c1d0a2e-0000-4000-8000-0000000000b1', routineId: push.id },
    { id: '5c1d0a2e-0000-4000-8000-0000000000b2', routineId: pull.id },
    { id: '5c1d0a2e-0000-4000-8000-0000000000b3', routineId: legs.id },
  ],
};
const upperLower: PlanResponse = {
  id: '5c1d0a2e-0000-4000-8000-000000000002',
  name: 'Upper / Lower',
  description: null,
  isActive: false,
  isArchived: false,
  entries: [
    { id: '5c1d0a2e-0000-4000-8000-0000000000c1', routineId: push.id },
    { id: '5c1d0a2e-0000-4000-8000-0000000000c2', routineId: legs.id },
  ],
};

function rotation(plan: PlanResponse, next: number, lastSession: RotationResponse['lastSession'] = null) {
  return { planId: plan.id, nextEntryId: plan.entries[next].id, choices: [], lastSession } satisfies RotationResponse;
}

describe('Plans', () => {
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

  function expectList(url: string, archived: boolean) {
    return httpTesting.expectOne(
      (request) => request.url === url && request.params.get('archived') === String(archived),
    );
  }

  // The page with the plans listed and the shown plan's rotation (the active one's, PPL, from its first routine).
  async function render(shownRotation: RotationResponse = rotation(ppl, 0)) {
    const fixture = TestBed.createComponent(Plans);
    fixture.detectChanges();
    expectList('/api/plans', false).flush([ppl, upperLower]);
    expectList('/api/routines', false).flush([push, pull, legs]);
    expectList('/api/routines', true).flush([oldFullBody]);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    httpTesting.expectOne(`/api/plans/${shownRotation.planId}/rotation`).flush(shownRotation);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    // Lets a request the page makes go out, without waiting for its answer (a rotation the test then answers).
    async function tick() {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }

    // Each plan's row: its name, "Active" on the active one, and its routines.
    function rows() {
      return [...element.querySelectorAll('li button')].map((row) =>
        [...row.querySelectorAll('.truncate, rad-badge')].map((part) => part.textContent?.trim()).join(' '),
      );
    }

    async function pick(name: string) {
      [...element.querySelectorAll<HTMLButtonElement>('li button')]
        .find((row) => row.textContent?.includes(name))!
        .click();
      await tick();
    }

    // The rotation's tiles, and the one marked next (or "starts here").
    function rotationTiles() {
      const tiles = [...element.querySelectorAll('section ol > li:not([aria-hidden])')];
      return {
        names: tiles.map((tile) => tile.querySelector('.text-body-lg')?.textContent?.trim()),
        // Its place, its routine and its badge.
        marked: [
          ...(element.querySelector('section [aria-current="step"]')?.querySelectorAll('div > span, rad-badge') ?? []),
        ]
          .map((part) => part.textContent?.trim())
          .join(' '),
      };
    }

    async function clickButton(text: string) {
      await (await documentLoader.getHarness(RadButtonHarness.with({ text }))).click();
    }

    return { fixture, element, documentLoader, settle, tick, rows, pick, rotationTiles, clickButton };
  }

  it("lists the plans and shows the active one's rotation, with the next routine and the last session", async () => {
    const { element, rows, rotationTiles } = await render(
      rotation(ppl, 1, { routineName: 'Push', startedAt: '2026-12-10T17:00:00Z', timeZone: 'Europe/Warsaw' }),
    );

    expect(rows()).toEqual(['PPL Active Push → Pull → Legs', 'Upper / Lower Push → Legs']);
    expect(element.querySelector('h2')?.textContent).toContain('PPL');
    expect(rotationTiles()).toEqual({ names: ['Push', 'Pull', 'Legs'], marked: '2 Pull Next' });
    expect(element.textContent).toContain('Last in this plan: Push · Dec 10, 2026');
  });

  it('shows where another plan starts, and makes it the active one', async () => {
    const { rows, pick, rotationTiles, clickButton, settle, fixture } = await render();

    await pick('Upper / Lower');
    httpTesting.expectOne(`/api/plans/${upperLower.id}/rotation`).flush(rotation(upperLower, 0));
    await fixture.whenStable();
    expect(rotationTiles().marked).toBe('1 Push Starts here');
    expect(fixture.nativeElement.textContent).toContain('Not used yet: it starts with the first routine.');

    await clickButton('Set as active');
    const request = httpTesting.expectOne({ method: 'PUT', url: '/api/plans/active' });
    expect(request.request.body).toEqual({ planId: upperLower.id });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(rows()).toEqual(['PPL Push → Pull → Legs', 'Upper / Lower Active Push → Legs']);
    expect(rotationTiles().marked).toBe('1 Push Next');
  });

  it('clears the active plan', async () => {
    const { rows, clickButton, settle } = await render();

    await clickButton('Clear active plan');
    const request = httpTesting.expectOne({ method: 'PUT', url: '/api/plans/active' });
    expect(request.request.body).toEqual({ planId: null });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(rows()).toEqual(['PPL Push → Pull → Legs', 'Upper / Lower Push → Legs']);
  });

  it('says why a plan could not be set as active after a 409, and loads the list again', async () => {
    const { pick, clickButton, settle, tick, fixture, element } = await render();
    await pick('Upper / Lower');
    httpTesting.expectOne(`/api/plans/${upperLower.id}/rotation`).flush(rotation(upperLower, 0));
    await fixture.whenStable();

    await clickButton('Set as active');
    httpTesting
      .expectOne({ method: 'PUT', url: '/api/plans/active' })
      .flush({ title: "An archived plan can't be active.", status: 409 }, { status: 409, statusText: 'Conflict' });
    await tick();
    // Archived on another device: the list comes back without it.
    expectList('/api/plans', false).flush([ppl]);
    await tick();
    httpTesting.expectOne(`/api/plans/${ppl.id}/rotation`).flush(rotation(ppl, 0));
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      "This plan can't be set as active: it was archived",
    );
  });

  it('asks before archiving the active plan, and archives it once confirmed', async () => {
    const { documentLoader, clickButton, tick, rows, fixture } = await render();

    await clickButton('Edit');
    await clickButton('Archive');
    let question = await documentLoader.getHarness(RadDialogHarness.with({ titleText: 'Archive the active plan?' }));
    expect(await question.getText()).toContain('“PPL” is your active plan.');
    await clickButton('Keep it');
    httpTesting.expectNone({ method: 'POST', url: `/api/plans/${ppl.id}/archive` });

    await clickButton('Archive');
    question = await documentLoader.getHarness(RadDialogHarness.with({ titleText: 'Archive the active plan?' }));
    await (await question.getHarness(RadButtonHarness.with({ text: 'Archive' }))).click();
    httpTesting
      .expectOne({ method: 'POST', url: `/api/plans/${ppl.id}/archive` })
      .flush({ ...ppl, isActive: false, isArchived: true });
    await tick();
    // PPL leaves the list; the next plan is shown.
    httpTesting.expectOne(`/api/plans/${upperLower.id}/rotation`).flush(rotation(upperLower, 0));
    await fixture.whenStable();

    expect(rows()).toEqual(['Upper / Lower Push → Legs']);
  });

  it('archives a plan that is not active without asking', async () => {
    const { pick, clickButton, fixture, documentLoader } = await render();
    await pick('Upper / Lower');
    httpTesting.expectOne(`/api/plans/${upperLower.id}/rotation`).flush(rotation(upperLower, 0));
    await fixture.whenStable();

    await clickButton('Edit');
    await clickButton('Archive');

    expect(
      await documentLoader.getHarnessOrNull(RadDialogHarness.with({ titleText: 'Archive the active plan?' })),
    ).toBeNull();
    httpTesting
      .expectOne({ method: 'POST', url: `/api/plans/${upperLower.id}/archive` })
      .flush({ ...upperLower, isArchived: true });
    await fixture.whenStable();
  });

  it('builds a new plan from active routines, a routine twice, in the order set', async () => {
    const { documentLoader, clickButton, tick, rows, fixture } = await render();

    await clickButton('New plan');
    const editor = await documentLoader.getChildLoader('app-plan-editor-dialog');
    const name = await (
      await editor.getHarness(RadFormFieldHarness.with({ label: 'Name' }))
    ).getHarness(RadFormInputTextHarness);
    await name.setValue('  Upper / Lower twice  ');
    const select = await editor.getHarness(RadFormInputSelectHarness);
    // Archived routines aren't offered.
    await select.open();
    const options = await select.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual(['Legs', 'Pull', 'Push']);
    await select.close();
    for (const routineName of ['Push', 'Legs', 'Push']) {
      await select.selectOption({ text: routineName });
      await clickButton('Add to plan');
    }
    await (await documentLoader.getHarness(RadButtonHarness.with({ ariaLabel: 'Move Legs up' }))).click();
    await clickButton('Save');

    const create = httpTesting.expectOne({ method: 'POST', url: '/api/plans' });
    expect(create.request.body).toEqual({
      name: 'Upper / Lower twice',
      description: null,
      entries: [
        { id: null, routineId: legs.id },
        { id: null, routineId: push.id },
        { id: null, routineId: push.id },
      ],
    } satisfies PlanRequest);
    const created: PlanResponse = {
      id: '5c1d0a2e-0000-4000-8000-000000000003',
      name: 'Upper / Lower twice',
      description: null,
      isActive: false,
      isArchived: false,
      entries: [
        { id: '5c1d0a2e-0000-4000-8000-0000000000d1', routineId: legs.id },
        { id: '5c1d0a2e-0000-4000-8000-0000000000d2', routineId: push.id },
        { id: '5c1d0a2e-0000-4000-8000-0000000000d3', routineId: push.id },
      ],
    };
    create.flush(created);
    await tick();
    // The new plan is shown: its rotation loads.
    httpTesting.expectOne(`/api/plans/${created.id}/rotation`).flush(rotation(created, 0));
    await fixture.whenStable();

    expect(rows()).toContain('Upper / Lower twice Legs → Push → Push');
  });

  it('asks for at least one routine before saving', async () => {
    const { documentLoader, clickButton } = await render();

    await clickButton('New plan');
    const editor = await documentLoader.getChildLoader('app-plan-editor-dialog');
    await (
      await (await editor.getHarness(RadFormFieldHarness.with({ label: 'Name' }))).getHarness(RadFormInputTextHarness)
    ).setValue('Empty');
    await clickButton('Save');

    httpTesting.expectNone({ method: 'POST', url: '/api/plans' });
    expect(document.querySelector('app-plan-editor-dialog [role="alert"]')?.textContent).toContain(
      'Add at least one routine.',
    );
  });

  it('lists the archived routines that stop a plan being restored', async () => {
    const archivedPlan: PlanResponse = {
      ...upperLower,
      isArchived: true,
      entries: [{ id: '5c1d0a2e-0000-4000-8000-0000000000c3', routineId: oldFullBody.id }],
    };
    const { element, fixture, documentLoader, clickButton, settle, tick } = await render();
    const archivedRadio = [...element.querySelectorAll('rad-form-input-radio')].find((radio) =>
      radio.textContent?.includes('Archived'),
    );
    archivedRadio!.querySelector('input')!.click();
    fixture.detectChanges();
    expectList('/api/plans', true).flush([archivedPlan]);
    await tick();
    httpTesting.expectOne(`/api/plans/${archivedPlan.id}/rotation`).flush(rotation(archivedPlan, 0));
    await fixture.whenStable();
    // An archived plan can't be made active.
    expect(await documentLoader.getHarnessOrNull(RadButtonHarness.with({ text: 'Set as active' }))).toBeNull();

    await clickButton('Edit');
    expect(document.querySelector('app-plan-editor-dialog')?.textContent).toContain('Full body');
    await clickButton('Restore');
    httpTesting.expectOne({ method: 'POST', url: `/api/plans/${archivedPlan.id}/restore` }).flush(
      {
        title: 'The plan holds archived routines.',
        status: 409,
        routines: [{ id: oldFullBody.id, name: 'Full body' }],
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();

    const dialog = await documentLoader.getHarness(RadDialogHarness.with({ titleText: "Can't restore this plan" }));
    expect(await dialog.getText()).toContain('“Upper / Lower” holds routines that are archived.');
    expect(await dialog.getText()).toContain('Full body');
  });
});
