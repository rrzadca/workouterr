import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { configurePageTests, openDialog } from '../../../core/testing/page.testing';
import { AddFtpDialog } from './add-ftp-dialog';

@Component({ template: '' })
class EmptyPage {}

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

  // Task 78, AC-13
  it.each(['265', ' 265 '])('sends "%s" as the number 265, dated today', async (typed) => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog);

    await dialog.type('FTP (W)', typed);
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne({ method: 'POST', url: '/api/body/ftp' });
    expect(request.request.body).toEqual({ date: '2026-12-17', watts: 265 });
    request.flush({ id: '5c1d0a2e-0000-4000-8000-000000000001', date: '2026-12-17', watts: 265 });
    await dialog.settle();
    expect(dialog.closedWith).toEqual([true]);
  });

  it('says which value to enter', async () => {
    await openDialog(EmptyPage, AddFtpDialog);

    expect(document.body.textContent).toContain("Your final FTP, not the test's average power.");
  });

  it('sends an earlier date once picked', async () => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog);

    await dialog.type('FTP (W)', '250');
    await dialog.pickDate('2026-12-01');
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne('/api/body/ftp');
    expect(request.request.body).toEqual({ date: '2026-12-01', watts: 250 });
  });

  // AC-13
  it.each(['', '49', '601', '250.5', '250,5', '250 W', 'abc', '-250'])('refuses "%s" on the field', async (typed) => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog);

    await dialog.type('FTP (W)', typed);
    await dialog.clickButton('Save');

    expect(await dialog.fieldError('FTP (W)')).toBe('Enter a whole number from 50 to 600 W.');
    expect(dialog.closedWith).toEqual([]);
  });

  // `max` keeps the picker from later dates, not the keyboard.
  it.each(['2026-12-18', ''])('refuses the date "%s"', async (date) => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog);
    expect(dialog.dateInput().value).toBe('2026-12-17');
    expect(dialog.dateInput().max).toBe('2026-12-17');

    await dialog.type('FTP (W)', '250');
    await dialog.pickDate(date);
    await dialog.clickButton('Save');

    expect(document.body.textContent).toContain("Enter today's date or an earlier one.");
    expect(dialog.dateInput().getAttribute('aria-invalid')).toBe('true');
  });

  // AC-13
  it('stays open with the typed FTP when the save fails, and can be tried again', async () => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog);
    await dialog.type('FTP (W)', '265');
    await dialog.clickButton('Save');

    httpTesting.expectOne('/api/body/ftp').error(new ProgressEvent('error'));
    await dialog.settle();

    expect(dialog.alert()).toContain("Couldn't reach Workouterr.");
    expect(await dialog.typed('FTP (W)')).toBe('265');
    expect(dialog.closedWith).toEqual([]);
    await dialog.clickButton('Save');
    httpTesting.expectOne('/api/body/ftp').flush(null, { status: 500, statusText: 'Server error' });
    await dialog.settle();
    expect(dialog.alert()).toContain('Something went wrong on our side.');
  });

  it('asks before throwing a typed FTP away, not when nothing changed', async () => {
    const dialog = await openDialog(EmptyPage, AddFtpDialog);
    await dialog.type('FTP (W)', '250');
    await dialog.clickButton('Cancel');
    expect(document.querySelector('app-discard-changes-dialog')).not.toBeNull();
    expect(dialog.closedWith).toEqual([]);

    await dialog.clickButton('Keep editing');
    await dialog.type('FTP (W)', '');
    await dialog.clickButton('Cancel');
    expect(dialog.closedWith).toEqual([undefined]);
  });
});
