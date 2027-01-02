import { HttpTestingController } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { RadCardHarness } from '@rrzadca/radinf-ui/card/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import type { SettingsResponse } from '@workouterr/api-client';
import { AuthService } from '../../../core/auth/auth';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { AccountSettingsService } from '../account-settings';
import { BodyDetailsCard } from './body-details-card';

const withoutDetails: SettingsResponse = { displayName: 'Rad', theme: null, restTimerSound: true, language: 'en' };
const storedDetails = {
  heightCm: 178.5,
  gender: 'MAN',
  birthYear: 1985,
  restingHeartRate: 58,
  maxHeartRate: 188,
} as const;
const withDetails: SettingsResponse = { ...withoutDetails, ...storedDetails };
const resting = 'Resting heart rate (bpm)';
const maximum = 'Maximum heart rate (bpm)';
const restingError = 'Enter a whole number from 30 to 100.';
const maximumError = 'Enter a whole number from 120 to 230.';
const heightError = 'Enter a height from 100 to 250 cm, with at most 1 decimal.';
// Today is in 2026.
const birthYearError = 'Enter a year from 1900 to 2010.';

describe('BodyDetailsCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  // Logged in, then the card, with the account's settings answered.
  async function render(settings: SettingsResponse) {
    const loading = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;
    const fixture = TestBed.createComponent(BodyDetailsCard);
    fixture.detectChanges();
    httpTesting.expectOne('/api/settings').flush(settings);
    const screen = screenOf(fixture);
    await screen.settle();
    const genders = () => TestbedHarnessEnvironment.loader(fixture).getHarness(RadFormInputRadioGroupHarness);
    return {
      ...screen,
      card: await TestbedHarnessEnvironment.loader(fixture).getHarness(RadCardHarness),
      element: fixture.nativeElement as HTMLElement,
      gender: async () => (await (await genders()).getCheckedRadio())?.getLabel(),
      genderOptions: async () => Promise.all((await (await genders()).getRadios()).map((radio) => radio.getLabel())),
      pickGender: async (label: string) => (await genders()).checkRadio({ label }),
      save: () => screen.clickButton('Save'),
      expectSave: () => httpTesting.expectOne({ method: 'PATCH', url: '/api/settings/body-details' }),
      expectNoSave: () => httpTesting.expectNone({ method: 'PATCH' }),
    };
  }

  // AC-20
  it('shows the stored details', async () => {
    const { typed, gender, genderOptions, element } = await render(withDetails);

    expect(await typed('Height (cm)')).toBe('178.5');
    expect(await gender()).toBe('Man');
    expect(await genderOptions()).toEqual(['Woman', 'Man', 'Not given']);
    expect(await typed('Year of birth')).toBe('1985');
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Body details');
    expect(element.textContent).toContain('Your height is used to work out your BMI');
    // Task 91, AC-25
    expect(await typed(resting)).toBe('58');
    expect(await typed(maximum)).toBe('188');
    // Task 102, AC-7
    expect(element.textContent).toContain('to estimate your fitness and form on the Progress page');
    expect(element.textContent).not.toContain('Nothing uses');
  });

  // Task 134, AC-4
  it('is collapsed at first, and keeps what was typed when collapsed again', async () => {
    const { card, type, typed } = await render(withDetails);
    expect(await card.isExpanded()).toBe(false);

    await card.toggle();
    expect(await card.isExpanded()).toBe(true);
    await type('Height (cm)', '181');
    await card.toggle();
    expect(await card.isExpanded()).toBe(false);
    await card.toggle();

    expect(await typed('Height (cm)')).toBe('181');
  });

  // Task 102, AC-7
  it('names fitness and form, the lines of the Progress page, in Polish too', async () => {
    // Before the card: the specs' texts stay as first rendered.
    await TestBed.inject(LanguageService).use('pl');
    const { element } = await render({ ...withDetails, language: 'pl' });

    expect(element.textContent).toContain('do szacowania kondycji i formy na stronie Postęp');
  });

  // AC-20; `withoutDetails` is also an answer of an API older than the fields (AC-12; task 91, AC-17).
  it.each([
    ['fields the API left out', withoutDetails],
    [
      'nulls',
      { ...withoutDetails, heightCm: null, gender: null, birthYear: null, restingHeartRate: null, maxHeartRate: null },
    ],
  ])('is empty without details: %s', async (_, settings) => {
    const { typed, gender } = await render(settings);

    expect(await typed('Height (cm)')).toBe('');
    expect(await gender()).toBe('Not given');
    expect(await typed('Year of birth')).toBe('');
    expect(await typed(resting)).toBe('');
    expect(await typed(maximum)).toBe('');
  });

  // AC-20: a comma too, as the iPad's Polish keyboard has no point.
  it('sends all of them, and shows what the API kept', async () => {
    const { type, typed, pickGender, gender, save, expectSave, settle } = await render(withoutDetails);

    await type('Height (cm)', ' 180,0 ');
    await pickGender('Woman');
    await type('Year of birth', '1990');
    await type(resting, ' 60 ');
    await type(maximum, '185');
    await save();
    const request = expectSave();
    const sent = { heightCm: 180, gender: 'WOMAN', birthYear: 1990, restingHeartRate: 60, maxHeartRate: 185 };
    expect(request.request.body).toEqual(sent);
    request.flush({ ...withoutDetails, ...sent });
    await settle();

    expect(await typed('Height (cm)')).toBe('180');
    expect(await gender()).toBe('Woman');
    expect(await typed('Year of birth')).toBe('1990');
    expect(await typed(resting)).toBe('60');
    expect(await typed(maximum)).toBe('185');
  });

  // AC-20
  it.each([
    { label: 'Height (cm)', accepted: ['100', '250', '178.5'], error: heightError },
    { label: 'Year of birth', accepted: ['1900', '2010'], error: birthYearError },
    // Task 91, AC-25
    { label: resting, accepted: ['30', '100'], error: restingError },
    { label: maximum, accepted: ['120', '230'], error: maximumError },
  ])('accepts the limits of "$label"', async ({ label, accepted }) => {
    const { type, fieldError, save, expectSave, settle } = await render(withoutDetails);

    for (const text of accepted) {
      await type(label, text);
      await save();
      expect(await fieldError(label), text).toBeNull();
      expectSave().flush(withoutDetails);
      await settle();
    }
  });

  // AC-20
  it.each([
    { label: 'Height (cm)', refused: ['99.9', '250.1', '178.55', '1.80 m', '-180'], error: heightError },
    { label: 'Year of birth', refused: ['1899', '2011', '1985.5', '85', 'x'], error: birthYearError },
    // Task 91, AC-25
    { label: resting, refused: ['29', '101', '60.5', '-60', 'x'], error: restingError },
    { label: maximum, refused: ['119', '231', '185,5', 'x'], error: maximumError },
  ])('refuses a value outside the limits of "$label", and sends nothing', async ({ label, refused, error }) => {
    const { type, fieldError, save, expectNoSave } = await render(withDetails);

    for (const text of refused) {
      await type(label, text);
      await save();
      expect(await fieldError(label), text).toBe(error);
    }
    expectNoSave();
  });

  // AC-21
  it.each([
    { cleared: 'height', label: 'Height (cm)', field: 'heightCm' },
    { cleared: 'gender', label: null, field: 'gender' },
    { cleared: 'year of birth', label: 'Year of birth', field: 'birthYear' },
    // Task 91, AC-25
    { cleared: 'resting heart rate', label: resting, field: 'restingHeartRate' },
    { cleared: 'maximum heart rate', label: maximum, field: 'maxHeartRate' },
  ])('clears the $cleared, and keeps the others', async ({ label, field }) => {
    const { type, pickGender, save, expectSave, settle, typed, gender } = await render(withDetails);
    const body: Partial<SettingsResponse> = { ...storedDetails, [field]: null };

    if (label === null) {
      await pickGender('Not given');
    } else {
      await type(label, '');
    }
    await save();
    const request = expectSave();
    expect(request.request.body).toEqual(body);
    request.flush({ ...withoutDetails, ...body });
    await settle();

    expect(await typed('Height (cm)')).toBe(body.heightCm === null ? '' : '178.5');
    expect(await gender()).toBe(body.gender === null ? 'Not given' : 'Man');
    expect(await typed('Year of birth')).toBe(body.birthYear === null ? '' : '1985');
    expect(await typed(resting)).toBe(body.restingHeartRate === null ? '' : '58');
    expect(await typed(maximum)).toBe(body.maxHeartRate === null ? '' : '188');
  });

  // AC-22
  it('keeps what was typed when the save fails, and says why', async () => {
    const { type, typed, pickGender, gender, save, expectSave, settle, alert } = await render(withDetails);

    await type('Height (cm)', '181');
    await pickGender('Woman');
    await save();
    expectSave().error(new ProgressEvent('error'));
    await settle();

    expect(alert()).toContain("Couldn't reach Workouterr.");
    expect(await typed('Height (cm)')).toBe('181');
    expect(await gender()).toBe('Woman');
  });

  // AC-22: the API has the last word, as its year can differ from this device's.
  it.each([
    { field: 'BirthYear', label: 'Year of birth', other: 'Height (cm)', error: birthYearError },
    { field: 'HeightCm', label: 'Height (cm)', other: 'Year of birth', error: heightError },
    { field: 'RestingHeartRate', label: resting, other: maximum, error: restingError },
    { field: 'MaxHeartRate', label: maximum, other: resting, error: maximumError },
  ])('shows on its field that the API refused $field', async ({ field, label, other, error }) => {
    const { save, expectSave, settle, fieldError, alert } = await render(withDetails);

    await save();
    expectSave().flush({ errors: { [field]: ['Refused.'] } }, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(await fieldError(label)).toBe(error);
    expect(await fieldError(other)).toBeNull();
    expect(alert() ?? '').not.toContain('Something went wrong');
  });

  it('keeps what is being typed when another setting is saved', async () => {
    const { type, typed, settle } = await render(withDetails);

    await type('Height (cm)', '181');
    const saved = TestBed.inject(AccountSettingsService).update({ language: 'pl' });
    httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' }).flush({ ...withDetails, language: 'pl' });
    await saved;
    await TestBed.inject(LanguageService).use('pl');
    await settle();

    // The specs' labels stay as first rendered.
    expect(await typed('Height (cm)')).toBe('181');
  });

  it('writes the height with a comma in Polish', async () => {
    const { typed } = await render({ ...withDetails, language: 'pl' });

    expect(await typed('Height (cm)')).toBe('178,5');
  });
});
