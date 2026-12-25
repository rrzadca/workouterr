import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import type { Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { appIcons } from '../icons';

// What the specs of the Measures and Progress pages, their cards and their dialogs share.

// Thursday 17 December 2026, noon on this device.
export const thursday = new Date(2026, 11, 17, 12);

export function configurePageTests() {
  // Only the date is faked, so promises and timers still run.
  vi.useFakeTimers({ toFake: ['Date'], now: thursday });
  localStorage.clear();
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  TestBed.configureTestingModule({
    imports: [
      TranslocoTestingModule.forRoot({
        langs: { en: english, pl: polish },
        translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
        preloadLangs: true,
      }),
    ],
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
  });
}

// Drives what is on the page and in its dialogs, which render at the end of <body>.
export function screenOf(fixture: ComponentFixture<unknown>) {
  const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
  const field = (label: string) => documentLoader.getHarness(RadFormFieldHarness.with({ label }));

  // An answer resolves over several promises.
  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  return {
    settle,
    // For an answer or a tap after which the page makes a request: the page isn't stable until that is answered,
    // so nothing here waits for it to be.
    async untilAsked() {
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
    },
    async clickButton(text: string | RegExp) {
      await (await documentLoader.getHarness(RadButtonHarness.with({ text }))).click();
    },
    async clickIconButton(ariaLabel: string | RegExp) {
      await (await documentLoader.getHarness(RadButtonHarness.with({ ariaLabel }))).click();
    },
    async type(label: string, text: string) {
      await (await (await field(label)).getHarness(RadFormInputTextHarness)).setValue(text);
    },
    async typed(label: string) {
      return (await (await field(label)).getHarness(RadFormInputTextHarness)).getValue();
    },
    async fieldError(label: string) {
      return (await (await field(label)).getErrors()).at(0) ?? null;
    },
    dateInput: () => document.querySelector<HTMLInputElement>('input[type="date"]')!,
    async pickDate(date: string) {
      const input = document.querySelector<HTMLInputElement>('input[type="date"]')!;
      input.value = date;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      await fixture.whenStable();
    },
    alert: () => document.querySelector('rad-dialog-container [role="alert"], [role="alert"]')?.textContent?.trim(),
  };
}

// Where the page has the footer, one entry for each it has: a page that scrolls in its own box ends that box with it
// (task 89, AC-4).
export function footerPlacesIn(page: HTMLElement) {
  return [...page.querySelectorAll('app-page-footer')].map((footer) =>
    footer.parentElement?.classList.contains('overflow-y-auto') && !footer.nextElementSibling
      ? 'last in the scrolling box'
      : 'elsewhere',
  );
}

// Opens a dialog as the page does, over the spec's empty page. `closedWith` holds what each close answered.
// `whileOpening`: answers what the dialog asks for as it opens, as it isn't stable until then.
export async function openDialog(page: Type<unknown>, dialog: Type<unknown>, whileOpening?: () => void) {
  const fixture = TestBed.createComponent(page);
  const closedWith: unknown[] = [];
  TestBed.inject(RadDialog)
    .open(dialog)
    .closed.subscribe((result) => closedWith.push(result));
  const screen = screenOf(fixture);
  if (whileOpening) {
    await screen.untilAsked();
    whileOpening();
    await screen.settle();
  } else {
    await fixture.whenStable();
  }
  return { ...screen, closedWith };
}
