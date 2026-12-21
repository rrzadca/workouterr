import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { TrackedMetrics } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { appIcons } from '../../../core/icons';
import type { SetValues } from '../services/session-changes';
import { MetricSteppers } from './metric-steppers';

@Component({
  imports: [MetricSteppers],
  template: `<app-metric-steppers
    limits="set"
    label="Set 1"
    [metrics]="metrics()"
    [values]="values()"
    [weightStep]="2"
    [timeStep]="5"
    (valuesChange)="values.set($event)"
  />`,
})
class Host {
  readonly metrics = signal<TrackedMetrics>('WEIGHT_TIME');
  readonly values = signal<SetValues>({ weight: 32, reps: null, timeSeconds: 45 });
}

describe('MetricSteppers', () => {
  beforeEach(() => {
    // English, whatever language another spec file left on this device (LanguageService reads it).
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRadIcons(appIcons)],
    });
  });

  async function render(metrics: TrackedMetrics) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.metrics.set(metrics);
    await fixture.whenStable();
    return { fixture, loader: TestbedHarnessEnvironment.loader(fixture) };
  }

  async function fieldValues(metrics: TrackedMetrics) {
    const { loader } = await render(metrics);
    const fields = await loader.getAllHarnesses(RadFormInputTextHarness);
    return Promise.all(fields.map((field) => field.getValue()));
  }

  it('shows a stepper per tracked value', async () => {
    expect(await fieldValues('WEIGHT_TIME')).toEqual(['32', '45 s']);
    expect(await fieldValues('TIME')).toEqual(['45 s']);
  });

  it('steps a weight and time set by the exercise’s steps', async () => {
    const { fixture, loader } = await render('WEIGHT_TIME');

    await (await loader.getHarness(RadButtonHarness.with({ ariaLabel: 'More: Set 1, weight' }))).click();
    await (await loader.getHarness(RadButtonHarness.with({ ariaLabel: 'More: Set 1, time' }))).click();

    expect(fixture.componentInstance.values()).toEqual({ weight: 34, reps: null, timeSeconds: 50 });
  });
});
