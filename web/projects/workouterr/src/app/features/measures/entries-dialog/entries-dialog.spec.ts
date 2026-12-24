import { HttpTestingController } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import type { BodyEntryKind } from '../body-api';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { EntriesDialog, type EntriesDialogData, type EntryView } from './entries-dialog';

@Component({ template: '' })
class TestPage {}

const entryOf = (id: string, entry: string, date: string, ftpResults: EntryView['ftpResults'] = []): EntryView => ({
  id,
  parts: [entry],
  entry,
  date,
  ftpResults,
});
const newer = entryOf('5c1d0a2e-0000-4000-8000-000000000001', '82 kg', 'Dec 16');
const older = entryOf('5c1d0a2e-0000-4000-8000-000000000002', '84 kg', 'Dec 9');

describe('EntriesDialog', () => {
  beforeEach(() => configurePageTests());

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  async function open(kind: BodyEntryKind = 'weights') {
    const fixture = TestBed.createComponent(TestPage);
    const entries = signal<readonly EntryView[]>([newer, older]);
    const entryDeleted = vi.fn<() => void>();
    TestBed.inject(RadDialog).open<unknown, EntriesDialogData>(EntriesDialog, {
      data: { kind, entries, entryDeleted },
    });
    const screen = screenOf(fixture);
    await screen.settle();
    const dialog = () => document.querySelector('app-entries-dialog');
    return {
      ...screen,
      entries,
      entryDeleted,
      dialog,
      rows: () => [...dialog()!.querySelectorAll('li')].map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
    };
  }

  it.each([
    { kind: 'weights', title: 'Last added weights' },
    { kind: 'measures', title: 'Last added measures' },
    { kind: 'ftp', title: 'Last added FTP results' },
  ] as const)('is titled "$title" for $kind', async ({ kind, title }) => {
    const { dialog } = await open(kind);

    expect(dialog()!.querySelector('h2')?.textContent?.trim()).toBe(title);
  });

  it('follows the entries while it is open, and closes on Close', async () => {
    const { dialog, rows, entries, clickButton, settle } = await open();
    expect(rows()).toEqual([expect.stringContaining('82 kg'), expect.stringContaining('84 kg')]);

    entries.set([older]);
    await settle();
    expect(rows()).toEqual([expect.stringContaining('84 kg')]);

    await clickButton('Close');
    await settle();
    expect(dialog()).toBeNull();
  });

  it('tells the page of a delete, not of a cancelled one', async () => {
    const { clickIconButton, clickButton, settle, entryDeleted } = await open();

    await clickIconButton('Delete 82 kg, Dec 16');
    await clickButton('Cancel');
    await settle();
    expect(entryDeleted).not.toHaveBeenCalled();

    await clickIconButton('Delete 82 kg, Dec 16');
    await clickButton('Delete');
    TestBed.inject(HttpTestingController)
      .expectOne({ method: 'DELETE', url: `/api/body/weights/${newer.id}` })
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(entryDeleted).toHaveBeenCalledOnce();
  });

  // Task 83, AC-16
  const lowerFtp = { id: '5c1d0a2e-0000-4000-8000-0000000000f1', watts: '256 W' };
  const higherFtp = { id: '5c1d0a2e-0000-4000-8000-0000000000f2', watts: '265 W' };
  it.each([
    { language: 'en', ftpResults: [], description: '82 kg, Dec 16.' },
    {
      language: 'en',
      ftpResults: [higherFtp],
      description: '82 kg, Dec 16. The FTP result of that day will be deleted too: 265 W.',
    },
    {
      language: 'en',
      ftpResults: [lowerFtp, higherFtp],
      description: '82 kg, Dec 16. The FTP results of that day will be deleted too: 256 W, 265 W.',
    },
    { language: 'pl', ftpResults: [], description: '82 kg, Dec 16.' },
    {
      language: 'pl',
      ftpResults: [higherFtp],
      description: '82 kg, Dec 16. Wynik FTP z tego dnia też zostanie usunięty: 265 W.',
    },
    {
      language: 'pl',
      ftpResults: [lowerFtp, higherFtp],
      description: '82 kg, Dec 16. Wyniki FTP z tego dnia też zostaną usunięte: 256 W, 265 W.',
    },
  ] as const)(
    'names the $ftpResults.length FTP results that go too, in $language, and deletes those',
    async ({ language, ftpResults, description }) => {
      await TestBed.inject(LanguageService).use(language);
      const { entries, clickIconButton, clickButton, settle, entryDeleted } = await open();
      entries.set([entryOf(newer.id, newer.entry, newer.date, ftpResults), older]);
      await settle();
      const [deleteText, cancelText] = language === 'en' ? ['Delete', 'Cancel'] : ['Usuń', 'Anuluj'];
      const confirmation = () => document.querySelector('app-delete-entry-dialog');

      await clickIconButton(`${deleteText} 82 kg, Dec 16`);
      expect(confirmation()!.querySelector('p')!.textContent!.trim()).toBe(description);
      // What a screen reader says as the dialog opens.
      expect(confirmation()!.closest('[role="alertdialog"]')!.getAttribute('aria-describedby')).toBe(
        confirmation()!.querySelector('p')!.id,
      );
      await clickButton(cancelText);
      await settle();
      TestBed.inject(HttpTestingController).expectNone({ method: 'DELETE' });

      await clickIconButton(`${deleteText} 82 kg, Dec 16`);
      await clickButton(deleteText);
      const query = ftpResults.map(({ id }) => `ftpResultIds=${id}`).join('&');
      TestBed.inject(HttpTestingController)
        .expectOne({ method: 'DELETE', url: `/api/body/weights/${newer.id}${query && `?${query}`}` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await settle();
      expect(entryDeleted).toHaveBeenCalledOnce();
    },
  );

  it('takes the focus when a row leaves with it', async () => {
    const { dialog, entries, settle } = await open();
    dialog()!.querySelector<HTMLButtonElement>('li button')!.focus();

    entries.set([older]);
    await settle();

    expect(document.activeElement).toBe(dialog()!.querySelector('ul'));
  });
});
