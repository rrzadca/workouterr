import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { configurePageTests, openDialog } from '../../../core/testing/page.testing';
import { AddWeightDialog } from './add-weight-dialog';

@Component({ template: '' })
class EmptyPage {}

describe('AddWeightDialog', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  // Task 71, AC-22
  it.each(['82,4', '82.4', ' 82.40 '])('sends "%s" as the number 82.4, dated today', async (typed) => {
    const dialog = await openDialog(EmptyPage, AddWeightDialog);

    await dialog.type('Weight (kg)', typed);
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne({ method: 'POST', url: '/api/body/weights' });
    expect(request.request.body).toEqual({ date: '2026-12-17', weightKg: 82.4 });
    request.flush({ id: '5c1d0a2e-0000-4000-8000-000000000001', date: '2026-12-17', weightKg: 82.4 });
    await dialog.settle();
    expect(dialog.closedWith).toEqual([true]);
  });

  it('sends an earlier date once picked', async () => {
    const dialog = await openDialog(EmptyPage, AddWeightDialog);

    await dialog.type('Weight (kg)', '82');
    await dialog.pickDate('2026-12-01');
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne('/api/body/weights');
    expect(request.request.body).toEqual({ date: '2026-12-01', weightKg: 82 });
  });

  // AC-24
  it.each(['', '19.99', '400.01', '82.355', '82 kg', '-82'])('refuses "%s" on the field', async (typed) => {
    const dialog = await openDialog(EmptyPage, AddWeightDialog);

    await dialog.type('Weight (kg)', typed);
    await dialog.clickButton('Save');

    expect(await dialog.fieldError('Weight (kg)')).toBe('Enter a weight from 20 to 400 kg, with at most 2 decimals.');
    expect(dialog.closedWith).toEqual([]);
  });

  // `max` keeps the picker from later dates, not the keyboard.
  it.each(['2026-12-18', ''])('refuses the date "%s"', async (date) => {
    const dialog = await openDialog(EmptyPage, AddWeightDialog);
    expect(dialog.dateInput().value).toBe('2026-12-17');
    expect(dialog.dateInput().max).toBe('2026-12-17');

    await dialog.type('Weight (kg)', '82');
    await dialog.pickDate(date);
    await dialog.clickButton('Save');

    expect(document.body.textContent).toContain("Enter today's date or an earlier one.");
    expect(dialog.dateInput().getAttribute('aria-invalid')).toBe('true');
  });

  // AC-24
  it('stays open with the typed weight when the save fails, and can be tried again', async () => {
    const dialog = await openDialog(EmptyPage, AddWeightDialog);
    await dialog.type('Weight (kg)', '82,4');
    await dialog.clickButton('Save');

    httpTesting.expectOne('/api/body/weights').error(new ProgressEvent('error'));
    await dialog.settle();

    expect(dialog.alert()).toContain("Couldn't reach Workouterr.");
    expect(await dialog.typed('Weight (kg)')).toBe('82,4');
    expect(dialog.closedWith).toEqual([]);
    await dialog.clickButton('Save');
    httpTesting.expectOne('/api/body/weights').flush(null, { status: 500, statusText: 'Server error' });
    await dialog.settle();
    expect(dialog.alert()).toContain('Something went wrong on our side.');
  });

  it('asks before throwing a typed weight away, not when nothing changed', async () => {
    const dialog = await openDialog(EmptyPage, AddWeightDialog);
    await dialog.type('Weight (kg)', '82');
    await dialog.clickButton('Cancel');
    expect(document.querySelector('app-discard-changes-dialog')).not.toBeNull();
    expect(dialog.closedWith).toEqual([]);

    await dialog.clickButton('Keep editing');
    await dialog.type('Weight (kg)', '');
    await dialog.clickButton('Cancel');
    expect(dialog.closedWith).toEqual([undefined]);
  });
});
