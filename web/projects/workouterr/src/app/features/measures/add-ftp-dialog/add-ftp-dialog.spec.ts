import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, openDialog } from '../../../core/testing/page.testing';
import { AddFtpDialog } from './add-ftp-dialog';

@Component({ template: '' })
class EmptyPage {}

const today = '2026-12-17';
const weightInvalid = 'Enter a weight from 20 to 400 kg, with at most 2 decimals.';

describe('AddFtpDialog', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  const expectLookUp = (date: string) => httpTesting.expectOne(`/api/body/weights?date=${date}`);

  // `weightKg`: today's weight, which the form asks for as it opens; null for a day without a weighing.
  async function open(weightKg: number | null = null) {
    const dialog = await openDialog(EmptyPage, AddFtpDialog, () => expectLookUp(today).flush({ weightKg }));
    return {
      ...dialog,
      // Picks a date and answers with its weight.
      async pickDateWith(date: string, dateWeightKg: number | null) {
        const picked = dialog.pickDate(date);
        await dialog.untilAsked();
        expectLookUp(date).flush({ weightKg: dateWeightKg });
        await picked;
        await dialog.settle();
      },
    };
  }

  // The weight's own input, for what happens while a look-up is open, when the harnesses would wait for its answer.
  const weightInput = () => document.querySelector<HTMLInputElement>('app-add-ftp-dialog input[inputmode="decimal"]')!;
  function typeWeightAtOnce(text: string) {
    weightInput().value = text;
    weightInput().dispatchEvent(new Event('input', { bubbles: true }));
    TestBed.tick();
  }

  // Task 78, AC-13, and task 83, AC-10
  it.each([
    { ftp: '265', weight: '82,1' },
    { ftp: ' 265 ', weight: ' 82.1 ' },
  ])('sends "$ftp" and "$weight" as numbers in one request, dated today', async ({ ftp, weight }) => {
    const dialog = await open();

    await dialog.type('FTP (W)', ftp);
    await dialog.type('Weight (kg)', weight);
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne({ method: 'POST', url: '/api/body/ftp' });
    expect(request.request.body).toEqual({ date: today, watts: 265, weightKg: 82.1 });
    request.flush({ id: '5c1d0a2e-0000-4000-8000-000000000001', date: today, watts: 265 });
    await dialog.settle();
    expect(dialog.closedWith).toEqual([true]);
  });

  it('says which values to enter', async () => {
    await open();

    expect(document.body.textContent).toContain("Your final FTP, not the test's average power.");
    expect(document.body.textContent).toContain('Your weight that day. Also saved as a weighing.');
  });

  it('sends an earlier date once picked', async () => {
    const dialog = await open();

    await dialog.type('FTP (W)', '250');
    await dialog.pickDateWith('2026-12-01', 83);
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne('/api/body/ftp');
    expect(request.request.body).toEqual({ date: '2026-12-01', watts: 250, weightKg: 83 });
  });

  // AC-13
  it.each(['', '49', '601', '250.5', '250,5', '250 W', 'abc', '-250'])('refuses "%s" on the field', async (typed) => {
    const dialog = await open(82.1);

    await dialog.type('FTP (W)', typed);
    await dialog.clickButton('Save');

    expect(await dialog.fieldError('FTP (W)')).toBe('Enter a whole number from 50 to 600 W.');
    expect(dialog.closedWith).toEqual([]);
  });

  // Task 83, AC-10
  it.each(['', '19.99', '400.01', '82.355', '82 kg', 'abc'])('refuses the weight "%s" on the field', async (typed) => {
    const dialog = await open();

    await dialog.type('FTP (W)', '265');
    await dialog.type('Weight (kg)', typed);
    await dialog.clickButton('Save');

    expect(await dialog.fieldError('Weight (kg)')).toBe(weightInvalid);
    expect(dialog.closedWith).toEqual([]);
  });

  // `max` keeps the picker from later dates, not the keyboard. Task 83: neither is looked up.
  it.each(['2026-12-18', ''])('refuses the date "%s"', async (date) => {
    const dialog = await open(82.1);
    expect(dialog.dateInput().value).toBe(today);
    expect(dialog.dateInput().max).toBe(today);

    await dialog.type('FTP (W)', '250');
    await dialog.pickDate(date);
    await dialog.clickButton('Save');

    expect(document.body.textContent).toContain("Enter today's date or an earlier one.");
    expect(dialog.dateInput().getAttribute('aria-invalid')).toBe('true');
    expect(await dialog.typed('Weight (kg)')).toBe('');
  });

  // Task 78, AC-13, and task 83, AC-10
  it('stays open with everything typed when the save fails, and can be tried again', async () => {
    const dialog = await open(82.1);
    await dialog.type('FTP (W)', '265');
    await dialog.type('Weight (kg)', '81,9');
    await dialog.pickDateWith('2026-12-01', 83);
    await dialog.clickButton('Save');

    httpTesting.expectOne('/api/body/ftp').error(new ProgressEvent('error'));
    await dialog.settle();

    expect(dialog.alert()).toContain("Couldn't reach Workouterr.");
    expect(await dialog.typed('FTP (W)')).toBe('265');
    expect(await dialog.typed('Weight (kg)')).toBe('81,9');
    expect(dialog.dateInput().value).toBe('2026-12-01');
    expect(dialog.closedWith).toEqual([]);
    await dialog.clickButton('Save');
    httpTesting.expectOne('/api/body/ftp').flush(null, { status: 500, statusText: 'Server error' });
    await dialog.settle();
    expect(dialog.alert()).toContain('Something went wrong on our side.');
  });

  // Task 83, AC-11
  it("fills in the date's weight, and empties it for a date without one", async () => {
    const dialog = await open(82.1);
    expect(await dialog.typed('Weight (kg)')).toBe('82.1');

    await dialog.pickDateWith('2026-12-01', 83.25);
    expect(await dialog.typed('Weight (kg)')).toBe('83.25');

    await dialog.pickDateWith('2026-11-30', null);
    expect(await dialog.typed('Weight (kg)')).toBe('');
    expect(await dialog.fieldError('Weight (kg)')).toBeNull();
  });

  // Task 83, AC-11
  it('writes a filled-in weight in Polish, and sends it as a number', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const dialog = await open(82.1);
    expect(await dialog.typed('Waga (kg)')).toBe('82,1');

    await dialog.type('FTP (W)', '265');
    await dialog.clickButton('Zapisz');

    const request = httpTesting.expectOne('/api/body/ftp');
    expect(request.request.body).toEqual({ date: today, watts: 265, weightKg: 82.1 });
  });

  // Plan, Q1: a quick Save would otherwise store the other day's weight.
  it("empties a filled-in weight as soon as the date changes, before the new date's answer", async () => {
    const dialog = await open(82.1);

    const picked = dialog.pickDate('2026-12-01');
    await dialog.untilAsked();
    expect(weightInput().value).toBe('');

    expectLookUp('2026-12-01').flush({ weightKg: 83 });
    await picked;
    await dialog.settle();
    expect(await dialog.typed('Weight (kg)')).toBe('83');
  });

  // Task 83, AC-12
  it.each([
    { start: null, typed: '81' },
    { start: 82.1, typed: '81.9' },
  ])('never replaces "$typed", typed over $start, with the weight of another date', async ({ start, typed }) => {
    const dialog = await open(start);
    await dialog.type('Weight (kg)', typed);

    await dialog.pickDateWith('2026-12-01', 83);
    expect(await dialog.typed('Weight (kg)')).toBe(typed);

    await dialog.pickDateWith('2026-11-30', null);
    expect(await dialog.typed('Weight (kg)')).toBe(typed);
  });

  // Task 83, AC-12
  it('never replaces a weight typed before the answer comes', async () => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog, () => {
      typeWeightAtOnce('81');
      expectLookUp(today).flush({ weightKg: 82.1 });
    });

    expect(await dialog.typed('Weight (kg)')).toBe('81');
  });

  // Task 83, AC-12
  it('fills in the next date after a typed weight is emptied', async () => {
    const dialog = await open(82.1);
    await dialog.type('Weight (kg)', '81');
    await dialog.type('Weight (kg)', '');
    expect(await dialog.typed('Weight (kg)')).toBe('');

    await dialog.pickDateWith('2026-12-01', 83);

    expect(await dialog.typed('Weight (kg)')).toBe('83');
  });

  // Task 83, AC-12
  it('has the weight of the second of two dates picked quickly', async () => {
    const dialog = await open(82.1);

    const first = dialog.pickDate('2026-12-01');
    await dialog.untilAsked();
    const firstLookUp = expectLookUp('2026-12-01');
    const second = dialog.pickDate('2026-12-02');
    await dialog.untilAsked();
    expect(firstLookUp.cancelled).toBe(true);
    expectLookUp('2026-12-02').flush({ weightKg: 84 });
    await Promise.all([first, second]);
    await dialog.settle();

    expect(await dialog.typed('Weight (kg)')).toBe('84');
  });

  // The message of a Save that came before the answer must not vanish from a field still empty.
  it('keeps the message of an empty weight when the date turns out to have none', async () => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog, () => {
      document.querySelector<HTMLButtonElement>('app-add-ftp-dialog button[type="submit"]')!.click();
      TestBed.tick();
      expectLookUp(today).flush({ weightKg: null });
    });

    expect(await dialog.fieldError('Weight (kg)')).toBe(weightInvalid);
  });

  // Task 83, AC-20
  it.each([
    { failure: 'unreachable', status: 0 },
    { failure: 'a server error', status: 500 },
  ])('leaves the weight empty without a message when the look-up fails ($failure)', async ({ status }) => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog, () => {
      const lookUp = expectLookUp(today);
      if (status === 0) {
        lookUp.error(new ProgressEvent('error'));
      } else {
        lookUp.flush(null, { status, statusText: 'Server error' });
      }
    });
    expect(await dialog.typed('Weight (kg)')).toBe('');
    expect(dialog.alert()).toBeUndefined();
    expect(await dialog.fieldError('Weight (kg)')).toBeNull();

    await dialog.type('FTP (W)', '265');
    await dialog.type('Weight (kg)', '82');
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne('/api/body/ftp');
    expect(request.request.body).toEqual({ date: today, watts: 265, weightKg: 82 });
  });

  it('asks before throwing a typed FTP away, not when nothing changed', async () => {
    const dialog = await open();
    await dialog.type('FTP (W)', '250');
    await dialog.clickButton('Cancel');
    expect(document.querySelector('app-discard-changes-dialog')).not.toBeNull();
    expect(dialog.closedWith).toEqual([]);

    await dialog.clickButton('Keep editing');
    await dialog.type('FTP (W)', '');
    await dialog.clickButton('Cancel');
    expect(dialog.closedWith).toEqual([undefined]);
  });

  // Task 83, AC-13
  it('closes without asking with only a filled-in weight', async () => {
    const dialog = await open(82.1);

    await dialog.clickButton('Cancel');

    expect(document.querySelector('app-discard-changes-dialog')).toBeNull();
    expect(dialog.closedWith).toEqual([undefined]);
  });

  // Task 83, AC-13
  it('asks before throwing away a typed weight, or another date', async () => {
    const dialog = await open(82.1);
    await dialog.type('Weight (kg)', '81.9');
    await dialog.clickButton('Cancel');
    expect(document.querySelector('app-discard-changes-dialog')).not.toBeNull();

    await dialog.clickButton('Keep editing');
    await dialog.type('Weight (kg)', '');
    await dialog.pickDateWith('2026-12-01', 83);
    await dialog.clickButton('Cancel');
    expect(document.querySelector('app-discard-changes-dialog')).not.toBeNull();
    expect(dialog.closedWith).toEqual([]);
  });
});
