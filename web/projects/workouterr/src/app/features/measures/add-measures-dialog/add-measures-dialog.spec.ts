import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { configurePageTests, openDialog } from '../../../core/testing/page.testing';
import { AddMeasuresDialog } from './add-measures-dialog';

@Component({ template: '' })
class EmptyPage {}

describe('AddMeasuresDialog', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  const measures = { chestCm: null, armCm: null, waistCm: null, legCm: null };
  const saved = { id: '5c1d0a2e-0000-4000-8000-000000000001', date: '2026-12-17', ...measures };

  // Task 71, AC-23
  it('sends one value, typed with a comma, and leaves the empty ones out', async () => {
    const dialog = await openDialog(EmptyPage, AddMeasuresDialog);

    await dialog.type('Waist (cm)', '86,5');
    await dialog.clickButton('Save');

    const request = httpTesting.expectOne({ method: 'POST', url: '/api/body/measures' });
    expect(request.request.body).toEqual({ date: '2026-12-17', waistCm: 86.5 });
    request.flush({ ...saved, waistCm: 86.5 });
    await dialog.settle();
    expect(dialog.closedWith).toEqual([true]);
  });

  it('sends all four, with the picked date', async () => {
    const dialog = await openDialog(EmptyPage, AddMeasuresDialog);

    await dialog.type('Chest (cm)', '103.5');
    await dialog.type('Arm (cm)', '36');
    await dialog.type('Waist (cm)', '86.5');
    await dialog.type('Leg (cm)', '58,5');
    await dialog.pickDate('2026-12-10');
    await dialog.clickButton('Save');

    expect(httpTesting.expectOne('/api/body/measures').request.body).toEqual({
      date: '2026-12-10',
      chestCm: 103.5,
      armCm: 36,
      waistCm: 86.5,
      legCm: 58.5,
    });
  });

  // AC-23
  it('says at least one is needed when all are empty, until one is typed', async () => {
    const dialog = await openDialog(EmptyPage, AddMeasuresDialog);
    expect(dialog.alert()).toBeUndefined();

    await dialog.clickButton('Save');
    expect(dialog.alert()).toBe('Enter at least one measure.');
    expect(dialog.closedWith).toEqual([]);

    await dialog.type('Chest (cm)', '38');
    expect(dialog.alert()).toBeUndefined();
  });

  it('says where each is measured', async () => {
    await openDialog(EmptyPage, AddMeasuresDialog);

    for (const hint of [
      'At nipple height, after breathing out, arms down.',
      'Upper arm, relaxed, at its widest. Always the same side.',
      'At the navel.',
      'Thigh, at its widest. Always the same side.',
    ]) {
      expect(document.body.textContent).toContain(hint);
    }
  });

  // AC-24
  it.each(['9.9', '250.1', '86.55', 'x'])('refuses "%s" on its own field', async (typed) => {
    const dialog = await openDialog(EmptyPage, AddMeasuresDialog);

    await dialog.type('Chest (cm)', '38');
    await dialog.type('Leg (cm)', typed);
    await dialog.clickButton('Save');

    expect(await dialog.fieldError('Leg (cm)')).toBe('Enter a value from 10 to 250 cm, with at most 1 decimal.');
    expect(await dialog.fieldError('Chest (cm)')).toBeNull();
  });

  // AC-24
  it('stays open with the typed values when the save fails', async () => {
    const dialog = await openDialog(EmptyPage, AddMeasuresDialog);
    await dialog.type('Chest (cm)', '103,5');
    await dialog.clickButton('Save');

    httpTesting.expectOne('/api/body/measures').error(new ProgressEvent('error'));
    await dialog.settle();

    expect(dialog.alert()).toContain("Couldn't reach Workouterr.");
    expect(await dialog.typed('Chest (cm)')).toBe('103,5');
    expect(dialog.closedWith).toEqual([]);
  });
});
