import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputCheckboxHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../shared/icons';
import { legalVersion } from '../legal/legal-details';
import { Register } from './register';

@Component({ template: '' })
class EmptyPage {}

const inviteToken = 'invite-token-from-the-link';
const inviteUrl = `/api/auth/invites/${inviteToken}`;

describe('Register', () => {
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
          { path: '', component: EmptyPage },
          { path: 'login', component: EmptyPage },
          { path: 'register', component: Register },
        ]),
        provideRadIcons(appIcons),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // Opens the page at `url`, as the invite link does, through the router: the page reads the query string.
  async function open(url = `/register?invite=${inviteToken}`) {
    const harness = await RouterTestingHarness.create(url);
    const element = harness.routeNativeElement!;
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);

    // A registration logs in, which reads IndexedDB (answering on real timers) to keep only the user's own data.
    async function settle() {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await harness.fixture.whenStable();
    }

    return { harness, element, loader, settle };
  }

  // Opens the page with the invite found, and the form's controls.
  async function openForm() {
    const page = await open();
    httpTesting.expectOne(inviteUrl).flush({ email: 'invited@example.com' });
    await page.settle();
    const { loader } = page;
    const nameField = await loader.getHarness(RadFormFieldHarness.with({ label: 'Name' }));
    const passwordField = await loader.getHarness(RadFormFieldHarness.with({ label: 'Password' }));
    return {
      ...page,
      email: await (
        await loader.getHarness(RadFormFieldHarness.with({ label: 'Email' }))
      ).getHarness(RadFormInputTextHarness),
      nameField,
      name: await nameField.getHarness(RadFormInputTextHarness),
      passwordField,
      password: await passwordField.getHarness(RadFormInputTextHarness),
      terms: await loader.getHarness(RadFormInputCheckboxHarness.with({ label: /^I accept the terms of service/ })),
      submitButton: await loader.getHarness(RadButtonHarness.with({ text: 'Create account' })),
    };
  }

  it('fills in the invite’s email and locks it', async () => {
    const { email } = await openForm();

    expect(await email.getValue()).toBe('invited@example.com');
    expect(await email.isReadonly()).toBe(true);
  });

  it('says the invite can’t be used when the API doesn’t know it', async () => {
    const { element, settle } = await open();

    httpTesting.expectOne(inviteUrl).flush({ title: 'Invite not found' }, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(element.textContent).toContain("This invite can't be used");
  });

  it('says the invite can’t be used without asking when the link has no token', async () => {
    const { element } = await open('/register');

    httpTesting.expectNone((request) => request.url.startsWith('/api/auth/invites'));
    expect(element.textContent).toContain("This invite can't be used");
  });

  it('offers to try again when the API can’t be reached', async () => {
    const { loader, element, settle } = await open();
    httpTesting.expectOne(inviteUrl).error(new ProgressEvent('error'));
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Check your connection');

    // A native click: a harness click waits for the page to settle, which includes the lookup it starts.
    element.querySelector<HTMLButtonElement>('rad-button button')!.click();
    // The resource sends the request once its effects run.
    TestBed.tick();
    httpTesting.expectOne(inviteUrl).flush({ email: 'invited@example.com' });
    await settle();

    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Create account' }))).toBeTruthy();
  });

  it('asks for a password of at least 12 characters before sending anything', async () => {
    const { passwordField, password, submitButton } = await openForm();

    await password.setValue('too-short');
    await submitButton.click();

    expect(await passwordField.getErrors()).toEqual(['Use at least 12 characters.']);
    httpTesting.expectNone('/api/auth/register');
  });

  it('asks to accept the terms before sending anything', async () => {
    const { element, password, terms, submitButton } = await openForm();
    await password.setValue('correct-horse-battery');

    await submitButton.click();

    expect(await terms.isInvalid()).toBe(true);
    expect(element.querySelector('#terms-error')?.textContent).toContain('Accept the terms to create your account.');
    httpTesting.expectNone('/api/auth/register');
  });

  it('links to the terms and the privacy policy in a new tab, keeping the form', async () => {
    const { element } = await openForm();

    const links = [...element.querySelectorAll<HTMLAnchorElement>('rad-form-input-checkbox a')];

    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute('href'), link.target])).toEqual([
      ['terms of service', '/terms', '_blank'],
      ['privacy policy', '/privacy', '_blank'],
    ]);
  });

  it('registers with the invite and goes home, logged in', async () => {
    const { name, password, terms, submitButton } = await openForm();
    await name.setValue('Ola');
    await password.setValue('correct-horse-battery');
    await terms.check();

    await submitButton.click();
    const request = httpTesting.expectOne('/api/auth/register');
    expect(request.request.body).toEqual({
      email: 'invited@example.com',
      password: 'correct-horse-battery',
      displayName: 'Ola',
      inviteToken,
      // The language on screen (jsdom's browser speaks English), for a registration without an invite.
      language: 'en',
      // The version of the texts the box links to.
      acceptedTermsVersion: legalVersion,
    });
    request.flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'invited@example.com' });
    // Logging in deletes other users' stored data first: IndexedDB answers on real timers, so wait for the page.
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
  });

  it('says the invite can’t be used when it is gone by the time the form is sent', async () => {
    const { element, password, terms, submitButton, settle } = await openForm();
    await password.setValue('correct-horse-battery');
    await terms.check();

    await submitButton.click();
    httpTesting
      .expectOne('/api/auth/register')
      .flush({ title: 'Invite not found' }, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(element.textContent).toContain("This invite can't be used");
  });

  it('asks to wait after too many failed attempts', async () => {
    const { element, password, terms, submitButton, settle } = await openForm();
    await password.setValue('correct-horse-battery');
    await terms.check();

    await submitButton.click();
    httpTesting
      .expectOne('/api/auth/register')
      .flush({ title: 'Too many failed attempts' }, { status: 429, statusText: 'Too Many Requests' });
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Too many failed attempts.');
  });
});
