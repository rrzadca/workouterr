import { HttpTestingController } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import type { BodyEntryKind } from '../body-api';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { EntriesDialog, type EntriesDialogData, type EntryView } from './entries-dialog';

@Component({ template: '' })
class TestPage {}

const entryOf = (id: string, entry: string, date: string): EntryView => ({ id, parts: [entry], entry, date });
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

  it('takes the focus when a row leaves with it', async () => {
    const { dialog, entries, settle } = await open();
    dialog()!.querySelector<HTMLButtonElement>('li button')!.focus();

    entries.set([older]);
    await settle();

    expect(document.activeElement).toBe(dialog()!.querySelector('ul'));
  });
});
