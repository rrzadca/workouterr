import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import type { ActivePlanResponse, SettingsResponse } from '@workouterr/api-client';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { RadTooltipHarness } from '@rrzadca/radinf-ui/tooltip/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { OfflineStore } from '../../core/offline/offline-store';
import { appIcons } from '../../core/icons';
import { ThemeService } from '../../core/theme/theme';
import { SidebarState } from '../sidebar-toggle/sidebar-state';
import { Shell } from './shell';

@Component({ template: '' })
class EmptyPage {}

describe('Shell', () => {
  let httpTesting: HttpTestingController;
  let orientationChangeListener: ((event: { matches: boolean }) => void) | undefined;

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService reads the system theme from it, and the shell listens for the iPad turning
    // to landscape: keep that listener, so a test can turn it.
    orientationChangeListener = undefined;
    window.matchMedia = vi.fn((query: string) => ({
      matches: false,
      addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
        if (query === '(orientation: landscape)') {
          orientationChangeListener = listener;
        }
      },
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: EmptyPage },
          { path: 'exercises', component: EmptyPage },
        ]),
        provideRadIcons(appIcons),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  const defaultSettings: SettingsResponse = { displayName: null, theme: null, restTimerSound: true, language: 'en' };

  // Logs in the way the guard would have, then shows the shell, which starts loading the account's settings.
  async function renderLoading() {
    const auth = TestBed.inject(AuthService);
    const loading = auth.loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;
    await TestBed.inject(Router).navigateByUrl('/');

    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    // The sidebar's icon-only buttons, found by their accessible name.
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const button = (ariaLabel: string) => loader.getHarness(RadButtonHarness.with({ ariaLabel }));
    // A save's answer reaches the page through a promise: let it run, then render.
    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
    return {
      fixture,
      element,
      loader,
      button,
      settle,
      settingsRequest: httpTesting.expectOne('/api/settings'),
      activePlanRequest: httpTesting.expectOne('/api/plans/active'),
    };
  }

  // The shell once the account's settings (and its active plan: none by default) have arrived.
  async function render(settings: SettingsResponse = defaultSettings, activePlan: ActivePlanResponse | null = null) {
    const { settingsRequest, activePlanRequest, ...rendered } = await renderLoading();
    settingsRequest.flush(settings);
    if (activePlan) {
      activePlanRequest.flush(activePlan);
    } else {
      activePlanRequest.flush(null, { status: 204, statusText: 'No Content' });
    }
    await rendered.fixture.whenStable();
    return rendered;
  }

  it('shows the logged-in user and the home link as the current page', async () => {
    const { element } = await render();

    expect(element.querySelector('nav')?.textContent).toContain('me@example.com');
    expect(element.querySelector('a[aria-current="page"]')?.textContent).toContain('Home');
  });

  it('names the active plan under the user, or says there is none', async () => {
    const planId = '5c1d0a2e-0000-4000-8000-000000000001';
    const entry = { id: '5c1d0a2e-0000-4000-8000-0000000000b1', routineId: '7a1c2b3d-0000-4000-8000-000000000001' };
    const { element } = await render(defaultSettings, {
      plan: { id: planId, name: 'Push / Pull', description: null, isActive: true, isArchived: false, entries: [entry] },
      rotation: { planId, nextEntryId: entry.id, choices: [], lastSession: null },
    });

    expect(element.querySelector('nav')?.textContent).toContain('Push / Pull');
    expect(element.querySelector('nav')?.textContent).not.toContain('No active plan');
  });

  it("names no plan when the active plan can't be loaded, and keeps showing the page", async () => {
    const { fixture, element, settingsRequest, activePlanRequest } = await renderLoading();
    settingsRequest.flush(defaultSettings);
    activePlanRequest.error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(element.querySelector('nav')?.textContent).toContain('me@example.com');
    expect(element.querySelector('nav')?.textContent).not.toContain('Push / Pull');
  });

  it('links to the plans page', async () => {
    const { element } = await render();

    expect(element.querySelector('nav')?.textContent).toContain('No active plan');
    expect(element.querySelector('a[href="/plans"]')?.textContent).toContain('Plans');
  });

  it('shows the display name, and its initial, instead of the email', async () => {
    const { element } = await render({ ...defaultSettings, displayName: 'rad' });

    expect(element.querySelector('nav')?.textContent).toContain('rad');
    expect(element.querySelector('nav')?.textContent).not.toContain('me@example.com');
    expect(element.querySelector('[aria-hidden="true"].rounded-pill')?.textContent?.trim()).toBe('R');
  });

  it("applies the account's theme over this device's copy", async () => {
    localStorage.setItem('workouterr.theme', 'light');

    await render({ ...defaultSettings, theme: 'dark' });

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem('workouterr.theme')).toBe('dark');
  });

  it('switches the theme with the sun / moon button', async () => {
    const { element, button } = await render();
    const logoSources = () => Array.from(element.querySelectorAll('nav img'), (logo) => logo.getAttribute('src'));
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(logoSources()).toEqual(['brand/logo-mark-navy.png', 'brand/logo-word-navy.png']);

    expect(await (await button('Dark theme')).getIcon()).toBe('moon');

    await (await button('Dark theme')).click();

    expect(TestBed.inject(ThemeService).theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(await (await button('Light theme')).getIcon()).toBe('sun');
    expect(logoSources()).toEqual(['brand/logo-mark-teal.png', 'brand/logo-word-teal.png']);

    // Saved on the account, so the other devices get it after login.
    const save = httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' });
    expect(save.request.body).toEqual({ theme: 'dark' });
    save.flush({ ...defaultSettings, theme: 'dark' });
  });

  it('keeps the new theme on this device when saving it fails', async () => {
    const { fixture, button } = await render();

    await (await button('Dark theme')).click();
    httpTesting
      .expectOne({ method: 'PATCH', url: '/api/settings' })
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    await fixture.whenStable();

    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('keeps a theme chosen while the settings are still loading', async () => {
    const { fixture, element, settle, settingsRequest, activePlanRequest } = await renderLoading();
    activePlanRequest.flush(null, { status: 204, statusText: 'No Content' });

    // Clicked directly: the harness would wait for the settings, which are still loading.
    element.querySelector<HTMLButtonElement>('button[aria-label="Dark theme"]')?.click();
    fixture.detectChanges();
    // The settings were read before the tap, so they still hold the old theme.
    settingsRequest.flush({ ...defaultSettings, theme: 'light' });
    await settle();

    expect(document.documentElement.dataset['theme']).toBe('dark');

    httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' }).flush({ ...defaultSettings, theme: 'dark' });
    await settle();

    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('saves only the last of several quick taps, one save at a time', async () => {
    const { button, settle } = await render();

    await (await button('Dark theme')).click();
    await (await button('Light theme')).click();
    // The first tap's answer arrives after the second tap: the screen stays on the second.
    const firstSave = httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' });
    expect(firstSave.request.body).toEqual({ theme: 'dark' });
    firstSave.flush({ ...defaultSettings, theme: 'dark' });
    await settle();

    expect(document.documentElement.dataset['theme']).toBe('light');

    // Sent only once the first save is done, so the account ends with the last tap.
    const secondSave = httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' });
    expect(secondSave.request.body).toEqual({ theme: 'light' });
    secondSave.flush({ ...defaultSettings, theme: 'light' });
    await settle();

    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(localStorage.getItem('workouterr.theme')).toBe('light');
  });

  // jsdom applies no media queries: these check the classes that Tailwind's landscape: / portrait: variants switch on.
  it('shows icons only while the sidebar is narrow in landscape, keeping the links named', async () => {
    const { fixture, element } = await render();
    const nav = () => element.querySelector('nav')!;
    const libraryHeading = () =>
      Array.from(nav().querySelectorAll('span')).find((span) => span.textContent?.trim() === 'Library')!;
    const exercisesLabel = () => element.querySelector('a[href="/exercises"] span')!;
    expect(nav().classList).not.toContain('landscape:w-sidebar-narrow');

    TestBed.inject(SidebarState).toggleWidth();
    await fixture.whenStable();

    expect(nav().classList).toContain('landscape:w-sidebar-narrow');
    expect(libraryHeading().classList).toContain('landscape:hidden');
    // The label is only hidden from sight: a screen reader still reads the link's name.
    expect(exercisesLabel().textContent).toContain('Exercises');
    expect(exercisesLabel().classList).toContain('landscape:sr-only');
    // The portrait panel stays full width.
    expect(nav().classList).toContain('w-sidebar');

    TestBed.inject(SidebarState).toggleWidth();
    await fixture.whenStable();

    expect(nav().classList).not.toContain('landscape:w-sidebar-narrow');
    expect(libraryHeading().classList).not.toContain('landscape:hidden');
    expect(exercisesLabel().classList).not.toContain('landscape:sr-only');
  });

  it('slides the sidebar in over the page in portrait, and closes it', async () => {
    const { fixture, element, button } = await render();
    const sidebar = TestBed.inject(SidebarState);
    const nav = () => element.querySelector('nav')!;
    const backdrop = () => element.querySelector<HTMLElement>('.bg-scrim');
    const open = async () => {
      sidebar.openDrawer();
      await fixture.whenStable();
      expect(nav().classList).not.toContain('portrait:-translate-x-full');
      expect(backdrop()).not.toBeNull();
    };
    const expectClosed = () => {
      expect(sidebar.drawerOpen()).toBe(false);
      expect(nav().classList).toContain('portrait:-translate-x-full');
      expect(nav().classList).toContain('portrait:invisible');
      expect(backdrop()).toBeNull();
    };
    expectClosed();

    await open();
    await (await button('Close menu')).click();
    expectClosed();

    await open();
    backdrop()!.click();
    await fixture.whenStable();
    expectClosed();

    await open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expectClosed();

    // A link opens its page, which the panel would otherwise cover.
    await open();
    element.querySelector<HTMLElement>('a[href="/exercises"]')!.click();
    await fixture.whenStable();
    expectClosed();
  });

  it('closes the portrait panel when the iPad turns to landscape', async () => {
    const { fixture } = await render();
    const sidebar = TestBed.inject(SidebarState);
    sidebar.openDrawer();
    await fixture.whenStable();

    // Turning to portrait leaves it as it is.
    orientationChangeListener!({ matches: false });
    expect(sidebar.drawerOpen()).toBe(true);

    orientationChangeListener!({ matches: true });
    await fixture.whenStable();
    expect(sidebar.drawerOpen()).toBe(false);
  });

  it("names the user on the narrow sidebar's avatar, which keyboard focus reaches", async () => {
    const { fixture, element } = await render();
    const avatar = () => element.querySelector<HTMLElement>('.rounded-pill')!;
    // Wide, the name beside it says it: the avatar stays out of the way.
    expect(avatar().getAttribute('aria-hidden')).toBe('true');
    expect(avatar().hasAttribute('tabindex')).toBe(false);

    TestBed.inject(SidebarState).toggleWidth();
    await fixture.whenStable();

    expect(avatar().hasAttribute('aria-hidden')).toBe(false);
    expect(avatar().getAttribute('role')).toBe('img');
    expect(avatar().getAttribute('aria-label')).toBe('me@example.com');
    expect(avatar().tabIndex).toBe(0);
  });

  it('names each icon in a tooltip while the sidebar is narrow', async () => {
    const { fixture, loader } = await render();
    const tooltip = (text: string) => loader.getHarness(RadTooltipHarness.with({ text }));
    const linkTooltips = async () =>
      Promise.all(
        (await loader.getAllHarnesses(RadTooltipHarness.with({ selector: 'a' }))).map((link) => link.getText()),
      );
    // Wide, the links' labels show: no tooltip repeats them.
    expect(await linkTooltips()).toEqual(['', '', '', '', '', '', '']);

    TestBed.inject(SidebarState).toggleWidth();
    await fixture.whenStable();

    expect(await linkTooltips()).toEqual(['Home', 'History', 'Exercises', 'Routines', 'Plans', 'Charts', 'Settings']);
    const exercises = await tooltip('Exercises');
    await exercises.show();
    expect(await exercises.isOpen()).toBe(true);
    await exercises.hide();
    // The avatar's and a button's tooltips repeat their labels, so they add no description: read the panel instead.
    const avatar = await loader.getHarness(RadTooltipHarness.with({ selector: '.rounded-pill' }));
    await avatar.show();
    expect(document.querySelector('rad-tooltip-panel')?.textContent?.trim()).toBe('me@example.com');
    await avatar.hide();
    const logOut = (await loader.getAllHarnesses(RadTooltipHarness.with({ selector: 'rad-button' }))).at(-1)!;
    await logOut.show();
    expect(document.querySelector('rad-tooltip-panel')?.textContent?.trim()).toBe('Log out');
  });

  it('logs out with the log-out button', async () => {
    const { fixture, button } = await render();
    const logOut = await button('Log out');

    await logOut.click();
    expect(await logOut.isLoading()).toBe(true);
    httpTesting.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    // The device forgets the user in IndexedDB first, which answers on real timers.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();

    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
    expect(await TestBed.inject(OfflineStore).readRememberedUser()).toBeNull();
  });

  describe('when the login ends with session data waiting to be sent', () => {
    const user = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' };
    const someoneElse = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e02', email: 'other@example.com' };
    // IndexedDB answers on real timers.
    const wait = () => new Promise((resolve) => setTimeout(resolve, 20));

    // Logged in with an unsent change on the device, on the exercises page, and then the login ends.
    async function renderExpired() {
      const rendered = await render();
      await TestBed.inject(OfflineStore).writeLiveSession({
        userId: user.id,
        session: {
          id: '3b000000-0000-4000-8000-000000000001',
          version: 1,
          startedAt: '2026-11-28T17:00:00.000Z',
          timeZone: 'Europe/Warsaw',
          finishedAt: null,
          routineId: '7a1c2b3d-0000-4000-8000-000000000001',
          routineName: 'Push day',
          planName: null,
          planEntryId: null,
          exercises: [],
        },
        start: null,
        prefills: [],
        unsaved: true,
      });
      await TestBed.inject(Router).navigateByUrl('/exercises');
      const auth = TestBed.inject(AuthService);
      await auth.loginEnded();
      await rendered.fixture.whenStable();
      // Dialogs render in the CDK's overlay container at the end of <body>, outside the shell's element.
      const documentLoader = TestbedHarnessEnvironment.documentRootLoader(rendered.fixture);
      const dialog = await documentLoader.getHarness(RadDialogHarness);
      const field = async (label: string) =>
        (await dialog.getHarness(RadFormFieldHarness.with({ label }))).getHarness(RadFormInputTextHarness);
      const logIn = async (email: string, answer: typeof user) => {
        await (await field('Email')).setValue(email);
        await (await field('Password')).setValue('correct-horse-battery');
        // A native click: a harness click waits for the page to settle, which includes the login it starts.
        document.querySelector<HTMLButtonElement>('.cdk-overlay-container button[type="submit"]')?.click();
        await wait();
        httpTesting.expectOne('/api/auth/login').flush(answer);
        // Logged in again, the account's settings and plan are asked for again: not what these tests check, but the
        // page settles only once they are answered. They follow IndexedDB's work (another user's data is deleted
        // first), so they are polled for rather than awaited for a fixed time, which a slow CI runner outlasts.
        let settingsAnswered = false;
        let planAnswered = false;
        for (let attempt = 0; attempt < 50 && !(settingsAnswered && planAnswered); attempt++) {
          await wait();
          httpTesting.match('/api/settings').forEach((request) => {
            request.flush(defaultSettings);
            settingsAnswered = true;
          });
          httpTesting.match('/api/plans/active').forEach((request) => {
            request.flush(null, { status: 204, statusText: 'No Content' });
            planAnswered = true;
          });
        }
        await rendered.fixture.whenStable();
      };
      return { ...rendered, auth, documentLoader, dialog, field, logIn };
    }

    it("opens the login form over the page, with the user's email, and stays open on Escape", async () => {
      const { documentLoader, dialog, field } = await renderExpired();

      expect(await dialog.getRole()).toBe('alertdialog');
      expect(await dialog.getTitleText()).toBe('Log in again');
      expect(await dialog.getText()).toContain('The session is kept on this device');
      expect(await (await field('Email')).getValue()).toBe('me@example.com');
      expect(TestBed.inject(Router).url).toBe('/exercises');

      await dialog.close();
      expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(1);
    });

    it('closes once the same user logs in, on the same page, the data kept', async () => {
      const { documentLoader, auth, logIn } = await renderExpired();

      await logIn('me@example.com', user);

      expect(auth.loginExpired()).toBe(false);
      expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);
      expect(TestBed.inject(Router).url).toBe('/exercises');
      expect(await TestBed.inject(OfflineStore).hasUnsent(user.id)).toBe(true);
    });

    it("warns that another user's login deletes the data, deletes it, and opens the start page", async () => {
      const { dialog, field, logIn } = await renderExpired();

      await (await field('Email')).setValue('other@example.com');
      expect(await dialog.getText()).toContain('Logging in as someone else deletes');
      await logIn('other@example.com', someoneElse);

      expect(TestBed.inject(Router).url).toBe('/');
      expect(await TestBed.inject(OfflineStore).readLiveSession(user.id)).toBeNull();
    });
  });
});
