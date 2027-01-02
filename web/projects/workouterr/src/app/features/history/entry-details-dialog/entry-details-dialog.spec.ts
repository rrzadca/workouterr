import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import type { SessionRequest } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import {
  recordingWithoutValues,
  rideRecording,
  useFakeDrawings,
} from '../../activities/activity-recording/activity-recording.testing';
import { legs, markedLegs, oldPlank, rideDetails, squat } from '../past-session.testing';
import { type EntryDetailsChange, openEntryDetails } from './entry-details-dialog';

@Component({ template: '' })
class TestPage {}

const serverError = { status: 500, statusText: 'Server Error' };
const notFound = { status: 404, statusText: 'Not Found' };

describe('EntryDetailsDialog', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configurePageTests();
    await useFakeDrawings();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  // The dialog as the page opens it, with its requests still open.
  async function open(kind: 'session' | 'activity') {
    const fixture = TestBed.createComponent(TestPage);
    const onChange = vi.fn<(change: EntryDetailsChange) => void>();
    const entry =
      kind === 'session'
        ? { kind, id: legs.id, title: legs.routineName, hasRecording: false }
        : { kind, id: rideDetails.id, title: rideDetails.name, hasRecording: false };
    openEntryDetails(TestBed.inject(RadDialog), { entry, onChange });
    const screen = screenOf(fixture);
    await screen.untilAsked();
    const dialog = () => document.querySelector('app-entry-details-dialog');
    const wordsOf = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    return {
      ...screen,
      onChange,
      dialog,
      title: () => wordsOf(dialog()?.querySelector('h2')),
      text: () => wordsOf(dialog()),
      buttons: () => [...(dialog()?.querySelectorAll('button') ?? [])].map(wordsOf),
      exercises: () => [...(dialog()?.querySelectorAll('section > ul > li') ?? [])].map(wordsOf),
      message: () => wordsOf(dialog()?.querySelector('[role="alert"]')),
      // The element itself: a harness would wait for the request the tap sends.
      async tryAgain() {
        [...dialog()!.querySelectorAll('button')].find((button) => wordsOf(button) === 'Try again')!.click();
        await screen.untilAsked();
      },
    };
  }

  const sessionRequest = () => httpTesting.expectOne(`/api/sessions/${legs.id}`);
  const activityRequest = () => httpTesting.expectOne(`/api/activities/${rideDetails.id}`);
  const exercisesRequest = (archived: boolean) => httpTesting.expectOne(`/api/exercises?archived=${archived}`);
  const saveRequest = () => httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` });
  const deleteRequest = () =>
    httpTesting.expectOne((request) => request.method === 'DELETE' && request.url === `/api/sessions/${legs.id}`);

  async function openSession(session = legs) {
    const screen = await open('session');
    sessionRequest().flush(session);
    exercisesRequest(false).flush([squat]);
    exercisesRequest(true).flush([oldPlank]);
    await screen.settle();
    return screen;
  }

  // AC-2
  it("shows a spinner under the routine's name, then the session, with Delete, Edit and Close", async () => {
    const { dialog, title, text, buttons, exercises, settle } = await open('session');
    const box = document.querySelector('rad-dialog-container')!;
    expect(title()).toBe('Legs');
    expect(document.getElementById(box.getAttribute('aria-labelledby')!)).toBe(dialog()!.querySelector('h2'));
    expect(dialog()!.querySelector('rad-spinner')).not.toBeNull();
    expect(buttons()).toEqual(['Close']);

    sessionRequest().flush(legs);
    exercisesRequest(false).flush([squat]);
    exercisesRequest(true).flush([oldPlank]);
    await settle();

    expect(dialog()!.querySelector('rad-spinner')).toBeNull();
    expect(title()).toBe('Legs');
    expect(text()).toContain('Wednesday, December 16, 2026 · 12:00 PM (Europe/Warsaw) · PPL');
    expect(exercises()).toEqual(['Squat Increase Target: 1 × 10 @ 40 kg 40 kg × 10 “Deep.”', 'Plank Skipped']);
    expect(text()).toContain(english.history.recalculated);
    expect(buttons()).toEqual(['Delete', 'Edit', 'Close']);
  });

  // AC-2 and AC-3
  it.each(['session', 'activity'] as const)('writes all of a %s in Polish', async (kind) => {
    TestBed.inject(TranslocoService).setActiveLang('pl');
    await TestBed.inject(LanguageService).use('pl');
    const { settle, text, buttons } = await open(kind);
    if (kind === 'session') {
      sessionRequest().flush(legs);
      exercisesRequest(false).flush([squat]);
      exercisesRequest(true).flush([oldPlank]);
    } else {
      activityRequest().flush(rideDetails);
    }
    await settle();

    if (kind === 'session') {
      expect(text()).toContain('środa, 16 grudnia 2026 · 12:00 (Europe/Warsaw) · PPL');
      expect(text()).toContain('Cel:');
      expect(text()).toContain(polish.history.recalculated);
      expect(buttons()).toEqual(['Usuń', 'Edytuj', 'Zamknij']);
    } else {
      expect(text()).toContain('środa, 16 grudnia 2026 · 07:00');
      expect(text()).toContain('Dojazd');
      expect(text()).toContain(polish.activities.source.STRAVA_ARCHIVE);
      expect(buttons()).toEqual(['Usuń', 'Zamknij']);
    }
  });

  // AC-3
  it("shows an activity under its name, with its card's values, and with Delete and Close", async () => {
    const { dialog, title, text, buttons, settle } = await open('activity');
    expect(title()).toBe('Morning loop');
    expect(dialog()!.querySelector('rad-spinner')).not.toBeNull();
    // Task 131, AC-6
    expect(buttons()).toEqual(['Close']);
    activityRequest().flush(rideDetails);
    await settle();

    expect(title()).toBe('Morning loop');
    expect(text()).toContain('Wednesday, December 16, 2026 · 7:00 AM');
    expect(text()).toContain('Ride');
    expect(dialog()!.querySelector('rad-badge')?.textContent?.trim()).toBe('Commute');
    expect(
      [...dialog()!.querySelectorAll('dl > div')].map((line) => [...line.children].map((part) => part.textContent)),
    ).toEqual([
      ['Distance', '34.7 km'],
      ['Moving time', '1 h 32 min'],
    ]);
    expect(text()).toContain('Imported from the Strava archive');
    expect(buttons()).toEqual(['Delete', 'Close']);
  });

  // AC-4
  it.each(['the session', 'an exercise list'])(
    'says so when %s fails, and asks again only for that',
    async (failed) => {
      const { settle, message, buttons, tryAgain, exercises } = await open('session');
      const isSession = failed === 'the session';
      const answerSession = (fails: boolean) => sessionRequest().flush(fails ? null : legs, fails ? serverError : {});
      const answerArchived = (fails: boolean) =>
        exercisesRequest(true).flush(fails ? null : [oldPlank], fails ? serverError : {});
      answerSession(isSession);
      exercisesRequest(false).flush([squat]);
      answerArchived(!isSession);
      await settle();
      expect(message()).toBe("Couldn't load the session.");
      expect(buttons()).toEqual(['Try again', 'Close']);

      // Any other request would fail `verify`.
      await tryAgain();
      if (isSession) {
        answerSession(false);
      } else {
        answerArchived(false);
      }
      await settle();
      expect(message()).toBe('');
      expect(exercises()).toHaveLength(2);
      expect(buttons()).toEqual(['Delete', 'Edit', 'Close']);
    },
  );

  // AC-4
  it('says so when the activity fails, and asks for it again', async () => {
    const { settle, message, buttons, tryAgain, text } = await open('activity');
    activityRequest().flush(null, serverError);
    await settle();
    expect(message()).toBe("Couldn't load the activity.");
    expect(buttons()).toEqual(['Try again', 'Close']);

    await tryAgain();
    activityRequest().flush(rideDetails);
    await settle();
    expect(message()).toBe('');
    expect(text()).toContain('34.7 km');
  });

  // Task 124
  describe('of an activity with a recording', () => {
    const recordingRequest = () => httpTesting.expectOne(`/api/activities/${rideDetails.id}/recording`);

    async function openRecorded(details: Partial<typeof rideDetails> = {}) {
      const screen = await open('activity');
      activityRequest().flush({ ...rideDetails, ...details, hasRecording: true });
      await screen.untilAsked();
      const recording = () => screen.dialog()!.querySelector('app-activity-recording')!;
      return { ...screen, recording, chart: () => recording().querySelector('app-recording-line-chart') };
    }

    // AC-1
    it('shows the values at once, then the chart between them and the source', async () => {
      const { dialog, text, recording, chart, settle } = await openRecorded();
      expect(text()).toContain('34.7 km');
      expect(recording().querySelector('rad-spinner')).not.toBeNull();
      expect(chart()).toBeNull();

      recordingRequest().flush(rideRecording);
      await settle();

      expect(recording().querySelector('rad-spinner')).toBeNull();
      expect(chart()).not.toBeNull();
      // Task 125, AC-4: the sport reaches the charts.
      expect(recording().textContent).toContain('96 rpm');
      const source = [...dialog()!.querySelectorAll('p')].find((line) =>
        line.textContent!.includes('Imported from the Strava archive'),
      )!;
      const isBefore = (first: Element, second: Element) =>
        !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(isBefore(dialog()!.querySelector('dl')!, recording())).toBe(true);
      expect(isBefore(recording(), source)).toBe(true);
    });

    // Task 135, AC-12
    it("has the source's average heart rate in the chart's header as among the values", async () => {
      const { dialog, recording, settle } = await openRecorded({ averageHeartRate: 142.5 });
      recordingRequest().flush({ ...rideRecording, averageHeartRate: 142.5 });
      await settle();

      const values = [...dialog()!.querySelectorAll('dl > div')].map((line) => line.textContent);
      expect(values).toContain('Average heart rate143 bpm');
      expect(recording().querySelector('h3')!.textContent!.trim()).toBe('Heart rate: avg 143 bpm');
    });

    // Task 135, AC-16
    it('has its charts open again after the activity was closed', async () => {
      const expanded = (recording: Element) =>
        [...recording.querySelectorAll('[aria-expanded]')].map((button) => button.getAttribute('aria-expanded'));
      const first = await openRecorded();
      recordingRequest().flush(rideRecording);
      await first.settle();
      first.recording().querySelector<HTMLButtonElement>('[aria-expanded]')!.click();
      await first.settle();
      expect(expanded(first.recording())).toEqual(['false', 'true', 'true', 'true']);

      await first.clickButton('Close');
      await first.settle();
      expect(first.dialog()).toBeNull();
      const second = await openRecorded();
      recordingRequest().flush(rideRecording);
      await second.settle();
      expect(expanded(second.recording())).toEqual(['true', 'true', 'true', 'true']);
    });

    // Task 136, AC-11
    it('has its average lines on again after the activity was closed', async () => {
      const ride = { ...rideRecording, averageHeartRate: 124, averagePower: 258 };
      const areOn = (recording: Element) =>
        [...recording.querySelectorAll<HTMLInputElement>('input[role="switch"]')].map(({ checked }) => checked);
      const first = await openRecorded();
      recordingRequest().flush(ride);
      await first.settle();
      expect(areOn(first.recording())).toEqual([true, true]);
      first.recording().querySelector<HTMLInputElement>('input[role="switch"]')!.click();
      await first.settle();
      expect(areOn(first.recording())).toEqual([false, true]);

      await first.clickButton('Close');
      await first.settle();
      const second = await openRecorded();
      recordingRequest().flush(ride);
      await second.settle();
      expect(areOn(second.recording())).toEqual([true, true]);
    });

    // AC-3
    it('keeps the values of one without any recorded value, with nothing under them', async () => {
      const { text, recording, settle } = await openRecorded();
      recordingRequest().flush(recordingWithoutValues);
      await settle();

      expect(text()).toContain('34.7 km');
      expect(recording().textContent!.trim()).toBe('');
    });

    // AC-4: any other request would fail `verify`.
    it('tries a failed recording again alone, in its place, with the same buttons under the details', async () => {
      const { dialog, text, recording, chart, settle, tryAgain } = await openRecorded();
      recordingRequest().flush(null, serverError);
      await settle();

      expect(text()).toContain('34.7 km');
      expect(recording().textContent).toContain("Couldn't load the chart.");
      expect(
        [...dialog()!.querySelectorAll('rad-dialog-footer button')].map((button) => button.textContent!.trim()),
      ).toEqual(['Delete', 'Close']);

      await tryAgain();
      recordingRequest().flush(rideRecording);
      await settle();
      expect(chart()).not.toBeNull();
    });
  });

  // Task 124, AC-2: an API older than the field leaves it out. A request for the recording would fail `verify`.
  it.each([false, null, undefined])('asks for no recording when `hasRecording` is %s', async (hasRecording) => {
    const { dialog, text, settle } = await open('activity');
    activityRequest().flush({ ...rideDetails, hasRecording });
    await settle();

    expect(text()).toContain('34.7 km');
    expect(dialog()!.querySelector('app-activity-recording')).toBeNull();
  });

  // AC-5
  it.each(['session', 'activity'] as const)(
    'says a %s that is gone is no longer there, with only Close',
    async (kind) => {
      const { settle, message, buttons, onChange } = await open(kind);
      if (kind === 'session') {
        sessionRequest().flush(null, notFound);
        exercisesRequest(false).flush([squat]);
        exercisesRequest(true).flush([oldPlank]);
      } else {
        activityRequest().flush(null, notFound);
      }
      await settle();

      expect(message()).toBe('This entry is no longer in your history.');
      expect(buttons()).toEqual(['Close']);
      expect(onChange.mock.calls).toEqual([['notFound']]);
    },
  );

  it('returns to the details when the editor or the question is cancelled', async () => {
    const { settle, clickButton, dialog, onChange } = await openSession();

    for (const button of ['Edit', 'Delete']) {
      await clickButton(button);
      expect(document.querySelectorAll('rad-dialog-container')).toHaveLength(2);
      await clickButton('Cancel');
      await settle();
      expect(document.querySelectorAll('rad-dialog-container')).toHaveLength(1);
      expect(dialog()).not.toBeNull();
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  // Marks the squat to decrease in the editor, and saves.
  async function saveDecrease({ clickButton }: Pick<Awaited<ReturnType<typeof openSession>>, 'clickButton'>) {
    await clickButton('Edit');
    const option = [...document.querySelectorAll('app-session-editor-dialog rad-form-input-radio')].find((radio) =>
      radio.textContent?.includes('Decrease'),
    );
    option!.querySelector('input')!.click();
    await clickButton('Save');
  }

  const conflict = (session = markedLegs('KEEP', 5)) =>
    [
      { status: 409, title: 'The session was saved since this version.', reason: 'STALE_VERSION', session },
      { status: 409, statusText: 'Conflict' },
    ] as const;

  it('shows the saved session after an edit, and tells the page', async () => {
    const screen = await openSession();
    await saveDecrease(screen);
    saveRequest().flush(markedLegs('DECREASE', 4));
    await screen.settle();

    expect(document.querySelector('app-session-editor-dialog')).toBeNull();
    expect(screen.exercises()[0]).toContain('Squat Decrease');
    expect(document.body.textContent).toContain(english.history.editor.saved);
    expect(screen.onChange.mock.calls).toEqual([['changed']]);
  });

  // AC-32 (task 121)
  it.each([
    ['en', 'Weight lifted: 4520.5 kg'],
    ['pl', 'Podniesiony ciężar: 4520,5 kg'],
  ] as const)('writes the weight lifted in %s', async (language, line) => {
    TestBed.inject(TranslocoService).setActiveLang(language);
    await TestBed.inject(LanguageService).use(language);
    const { text } = await openSession({ ...legs, weightLifted: 4520.5 });

    expect(text()).toContain(line);
  });

  // AC-32 (task 121)
  it.each([0, null, undefined])('has no line for a weight lifted of %s', async (weightLifted) => {
    const { text } = await openSession({ ...legs, weightLifted });

    expect(text()).toContain('PPL');
    expect(text()).not.toContain('Weight lifted');
  });

  // AC-32 (task 121)
  it('shows the weight lifted of the saved session after an edit', async () => {
    const screen = await openSession({ ...legs, weightLifted: 400 });
    expect(screen.text()).toContain('Weight lifted: 400 kg');
    await saveDecrease(screen);
    saveRequest().flush({ ...markedLegs('DECREASE', 4), weightLifted: 425 });
    await screen.settle();

    expect(screen.text()).toContain('Weight lifted: 425 kg');
  });

  // AC-10
  it('after a 409 on saving, saves over the other version', async () => {
    const screen = await openSession();
    await saveDecrease(screen);
    saveRequest().flush(...conflict());
    await screen.settle();
    await screen.clickButton('Save mine over it');
    const again = saveRequest();
    expect((again.request.body as SessionRequest).version).toBe(5);
    again.flush(markedLegs('DECREASE', 6));
    await screen.settle();

    expect(screen.exercises()[0]).toContain('Squat Decrease');
    expect(screen.onChange.mock.calls).toEqual([['changed']]);
  });

  // AC-10
  it('after a 409 on saving, shows the other version when asked', async () => {
    const screen = await openSession();
    await saveDecrease(screen);
    saveRequest().flush(...conflict());
    await screen.settle();
    await screen.clickButton(english.history.editor.showOther);
    await screen.settle();

    expect(document.querySelector('app-session-editor-dialog')).toBeNull();
    expect(screen.exercises()[0]).toContain('Squat Keep');
    expect(screen.onChange.mock.calls).toEqual([['changed']]);
  });

  // AC-10
  it('after a 409 on deleting, shows the other version, which a second delete then deletes', async () => {
    const screen = await openSession();
    const confirmDelete = async () => {
      await screen.clickButton('Delete');
      document.querySelector<HTMLButtonElement>('app-delete-session-dialog rad-button:last-of-type button')!.click();
      await screen.untilAsked();
    };
    await confirmDelete();
    deleteRequest().flush(...conflict());
    await screen.settle();
    expect(screen.exercises()[0]).toContain('Squat Keep');
    expect(document.body.textContent).toContain(english.history.deleteDialog.errors.conflict);

    await confirmDelete();
    const deletion = deleteRequest();
    expect(deletion.request.params.get('version')).toBe('5');
    deletion.flush(null, { status: 204, statusText: 'No Content' });
    await screen.settle();
    expect(document.querySelector('rad-dialog-container')).toBeNull();
    expect(screen.onChange.mock.calls).toEqual([['changed'], ['deleted']]);
  });

  // AC-10
  it('closes when the session turns out to be deleted while saving', async () => {
    const screen = await openSession();
    await saveDecrease(screen);
    saveRequest().flush(null, notFound);
    await screen.settle();

    expect(document.querySelector('rad-dialog-container')).toBeNull();
    expect(document.body.textContent).toContain(english.history.deletedElsewhere);
    expect(screen.onChange.mock.calls).toEqual([['deleted']]);
  });

  // Task 131
  describe('deleting an activity', () => {
    const question = () => document.querySelector('app-delete-activity-dialog');
    const wordsOf = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const activityDeletion = () =>
      httpTesting.expectOne({ method: 'DELETE', url: `/api/activities/${rideDetails.id}` });

    async function askToDelete(label = 'Delete') {
      const screen = await open('activity');
      activityRequest().flush(rideDetails);
      await screen.settle();
      await screen.clickButton(label);
      return {
        ...screen,
        // The element itself: a harness would wait for the request the tap sends.
        async confirm() {
          question()!.querySelector<HTMLButtonElement>('rad-button:last-of-type button')!.click();
          await screen.untilAsked();
        },
      };
    }

    // AC-7
    it.each([
      [
        'en',
        'Delete',
        'Delete the activity?',
        'Morning loop, Dec 16, 2026. It is deleted only from Workouterr, not from Strava or Garmin Connect. ' +
          'A later sync or import can bring it back.',
      ],
      [
        'pl',
        'Usuń',
        'Usunąć aktywność?',
        'Morning loop, 16 gru 2026. Zniknie tylko z Workouterr, a nie ze Stravy ani z Garmin Connect. ' +
          'Późniejsza synchronizacja lub import może ją przywrócić.',
      ],
    ] as const)('asks first, with its name and date (%s)', async (language, label, title, description) => {
      TestBed.inject(TranslocoService).setActiveLang(language);
      await TestBed.inject(LanguageService).use(language);
      await askToDelete(label);

      expect(wordsOf(question()!.querySelector('h2'))).toBe(title);
      const box = question()!.closest('rad-dialog-container')!;
      expect(box.getAttribute('role')).toBe('alertdialog');
      expect(wordsOf(document.getElementById(box.getAttribute('aria-describedby')!))).toBe(description);
    });

    // AC-8: a request would fail `verify`.
    it('returns to the details when cancelled', async () => {
      const { clickButton, settle, text, onChange } = await askToDelete();
      await clickButton('Cancel');
      await settle();

      expect(question()).toBeNull();
      expect(text()).toContain('34.7 km');
      expect(onChange).not.toHaveBeenCalled();
    });

    // AC-9
    it('closes both dialogs once it is deleted, says so and tells the page', async () => {
      const { confirm, settle, onChange } = await askToDelete();
      await confirm();
      activityDeletion().flush(null, { status: 204, statusText: 'No Content' });
      await settle();

      expect(document.querySelector('rad-dialog-container')).toBeNull();
      expect(document.body.textContent).toContain('Activity deleted.');
      expect(onChange.mock.calls).toEqual([['deleted']]);
    });

    // AC-10
    it.each([
      ['unreachable', { status: 0, statusText: 'Unknown Error' }],
      ['serverError', serverError],
    ] as const)('says why it failed (%s), and can be tried again', async (reason, failure) => {
      const { confirm, settle, onChange } = await askToDelete();
      await confirm();
      activityDeletion().flush(null, failure);
      await settle();
      expect(wordsOf(question()!.querySelector('[role="alert"]'))).toBe(english.activities.deleteDialog.errors[reason]);
      expect(onChange).not.toHaveBeenCalled();

      await confirm();
      activityDeletion().flush(null, { status: 204, statusText: 'No Content' });
      await settle();
      expect(document.querySelector('rad-dialog-container')).toBeNull();
      expect(onChange.mock.calls).toEqual([['deleted']]);
    });
  });
});
