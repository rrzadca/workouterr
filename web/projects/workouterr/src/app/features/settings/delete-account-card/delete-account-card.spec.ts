import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { RadToastHarness } from '@rrzadca/radinf-ui/toast/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../../public/i18n/en.json';
import { AuthService } from '../../../core/auth/auth';
import { OfflineStore } from '../../../core/offline/offline-store';
import { appIcons } from '../../../core/icons';
import { DeleteAccountCard } from './delete-account-card';

@Component({ template: '' })
class EmptyPage {}

const user = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' };

describe('DeleteAccountCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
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
          { path: 'login', component: EmptyPage },
          { path: 'settings', component: EmptyPage },
        ]),
        provideRadIcons(appIcons),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // Logged in as `user` on /settings, with a session in progress stored on the device; the dialog open.
  async function openDialog() {
    const login = TestBed.inject(AuthService).login({ email: user.email, password: 'Correct-horse-1' });
    httpTesting.expectOne('/api/auth/login').flush(user);
    await login;
    await TestBed.inject(Router).navigateByUrl('/settings');
    await TestBed.inject(OfflineStore).writeLiveSession({
      userId: user.id,
      session: {
        id: '3b000000-0000-4000-8000-000000000001',
        version: 0,
        startedAt: '2026-11-22T17:00:00Z',
        timeZone: 'Europe/Warsaw',
        finishedAt: null,
        routineId: '7a1c2b3d-0000-4000-8000-000000000001',
        routineName: 'Legs',
        planName: null,
        planEntryId: null,
        exercises: [],
      },
      start: null,
      prefills: [],
      unsaved: true,
    });

    const fixture = TestBed.createComponent(DeleteAccountCard);
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    // The dialog and toasts open in an overlay outside the card.
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    await (await loader.getHarness(RadButtonHarness.with({ text: 'Delete account' }))).click();
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    const passwordField = await dialog.getHarness(RadFormFieldHarness.with({ label: 'Confirm with your password' }));

    // IndexedDB and the navigation answer over several promises, on real timers.
    async function settle() {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await fixture.whenStable();
    }

    return {
      documentLoader,
      dialog,
      passwordField,
      password: await passwordField.getHarness(RadFormInputTextHarness),
      submit: async () => (await dialog.getHarness(RadButtonHarness.with({ text: 'Delete forever' }))).click(),
      settle,
    };
  }

  it("deletes the account, forgets the device's data and shows the login page", async () => {
    const { documentLoader, dialog, password, submit } = await openDialog();
    expect(await dialog.getTitleText()).toBe('Delete your account?');

    await password.setValue('Correct-horse-1');
    await submit();
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/account/delete' });
    expect(request.request.body).toEqual({ password: 'Correct-horse-1' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    // The toast comes last, once the device's data is gone and the login page shows; however long that takes.
    const toast = await vi.waitFor(() => documentLoader.getHarness(RadToastHarness));

    expect(await toast.getMessage()).toBe('Your account was deleted.');
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
    expect(await TestBed.inject(OfflineStore).readLiveSession(user.id)).toBeNull();
    expect(await TestBed.inject(OfflineStore).readRememberedUser()).toBeNull();
    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);
  });

  it('asks for the password without sending anything', async () => {
    const { passwordField, submit } = await openDialog();

    await submit();

    expect(await passwordField.getErrors()).toEqual(['Enter your password.']);
  });

  it('shows a wrong password on its field and keeps everything', async () => {
    const { passwordField, password, submit, settle } = await openDialog();

    await password.setValue('Not-the-password');
    await submit();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/account/delete' })
      .flush(
        { status: 400, errors: { Password: ['Incorrect password.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();

    expect(await passwordField.getErrors()).toEqual(['Wrong password.']);
    expect(TestBed.inject(Router).url).toBe('/settings');
    expect(TestBed.inject(AuthService).currentUser()).toEqual(user);
    expect(await TestBed.inject(OfflineStore).readLiveSession(user.id)).not.toBeNull();
  });

  it('says so after too many attempts', async () => {
    const { dialog, password, submit, settle } = await openDialog();

    await password.setValue('Correct-horse-1');
    await submit();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/account/delete' })
      .flush(null, { status: 429, statusText: 'Too Many Requests' });
    await settle();

    expect(await (await dialog.host()).text()).toContain('Too many attempts');
  });
});
