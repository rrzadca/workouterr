import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  type AcceptTermsRequest,
  AcceptTermsResponse,
  type CreateDemoRequest,
  CreateDemoResponse,
  type CurrentUserResponseOutput,
  type DeleteAccountRequest,
  GetCurrentUserResponse,
  type LoginRequest,
  LoginResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';

// Set on the auth calls, whose 401 means "not logged in" or "wrong password" rather than "the login has ended".
export const handlesUnauthorized = new HttpContextToken(() => false);

// Who is logged in on this device. The login itself is the HttpOnly cookie the API sets, out of the app's reach: the
// app learns about it by asking /api/auth/me, and about its end from a 401, which always shows the login page (project
// scope, Tech stack and hosting → Auth). Nothing of the user is kept on the device: the session lives on the server.
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly authContext = new HttpContext().set(handlesUnauthorized, true);
  // The /api/auth/me request in flight, shared by every caller until it settles. Overlapping navigations would
  // otherwise each ask, and a cancelled navigation's late answer could overwrite a login made since.
  private currentUserRequest: Promise<CurrentUserResponseOutput | null> | null = null;

  // `undefined` until the API has been asked, `null` when nobody is logged in.
  private readonly user = signal<CurrentUserResponseOutput | null | undefined>(undefined);
  readonly currentUser = this.user.asReadonly();
  readonly isLoggedIn = computed(() => !!this.user());

  // Asks the API until it answers, then not again this load: login, logout and 401s keep `currentUser` up to date.
  // Only a 401 means nobody is logged in. Any other failure (the API can't be reached, a server error) rejects and leaves
  // the user unknown, so the next call asks again (the guards show `/unreachable`): a working login cookie must not be
  // taken for a logged-out device.
  async loadCurrentUser(): Promise<CurrentUserResponseOutput | null> {
    const knownUser = this.user();
    if (knownUser !== undefined) {
      return knownUser;
    }
    // Cleared once settled, so a failure leaves the next call free to ask again.
    this.currentUserRequest ??= this.fetchCurrentUser().finally(() => (this.currentUserRequest = null));
    return this.currentUserRequest;
  }

  // Nobody is logged in on this device any more: forget the user and show the login page.
  private async showLoggedOut() {
    this.user.set(null);
    await this.router.navigateByUrl('/login');
  }

  private async fetchCurrentUser(): Promise<CurrentUserResponseOutput | null> {
    let user: CurrentUserResponseOutput | null;
    try {
      user = GetCurrentUserResponse.parse(
        await firstValueFrom(this.http.get('/api/auth/me', { context: this.authContext })),
      );
    } catch (error) {
      if (!(error instanceof HttpErrorResponse && error.status === HttpStatusCode.Unauthorized)) {
        throw error;
      }
      user = null;
    }
    this.user.set(user);
    return user;
  }

  // Rejects with the HttpErrorResponse: 401 for a wrong email or password, others when the API can't answer.
  async login(credentials: LoginRequest) {
    const response = await firstValueFrom(
      this.http.post('/api/auth/login', credentials, { context: this.authContext }),
    );
    this.user.set(LoginResponse.parse(response));
  }

  // Creates a demo account (the login page's "Demo" button) and logs the visitor in to it: a new one on every call, so
  // visitors never share data. Rejects with the HttpErrorResponse: 429 after too many demos from this network.
  async createDemo(request: CreateDemoRequest) {
    const response = await firstValueFrom(this.http.post('/api/auth/demo', request, { context: this.authContext }));
    this.user.set(CreateDemoResponse.parse(response));
  }

  // Records that the user accepted the given version of the terms and privacy policy (the consent page, after login),
  // and keeps the user the API answers with, which now holds it: `isConsentDue` lets the app's pages in. Rejects with
  // the HttpErrorResponse, leaving the user as it was.
  async acceptTerms(version: string) {
    const body: AcceptTermsRequest = { version };
    const response = await firstValueFrom(this.http.post('/api/account/terms', body));
    this.user.set(AcceptTermsResponse.parse(response));
  }

  // Leaves `currentUser` in place when the request fails: the cookie is still there, so the device is still logged in.
  async logout() {
    await firstValueFrom(this.http.post('/api/auth/logout', null, { context: this.authContext }));
    await this.showLoggedOut();
  }

  // Deletes the account with everything in it; the API logs every device out, this one included, so the login page
  // shows. Rejects with the HttpErrorResponse, leaving everything as it was: 400 for a wrong password (on `password`),
  // 429 after too many failed attempts.
  async deleteAccount(request: DeleteAccountRequest) {
    await firstValueFrom(this.http.post('/api/account/delete', request));
    await this.showLoggedOut();
  }

  // A change made from an email's link (a password reset, a confirmed email change) logged out every device, maybe
  // this one too: forget who is logged in, so the next guard asks the API again.
  forgetCurrentUser() {
    this.user.set(undefined);
  }

  // The API answered 401 to a logged-in request: the login expired, or ended elsewhere (password change, logout of all
  // devices): the login page shows. A change whose save got the 401 is lost; the session itself is on the server.
  async loginEnded() {
    await this.showLoggedOut();
  }
}

// For a service that holds a user's data in memory: follows the logged-in user's ID (`currentUser`'s, undefined while
// nobody is known) and says when it is another user's than the last one seen, so the service forgets what it holds.
// Nobody logged in is no switch: the user who logs in next may be the same.
export function userSwitchDetector() {
  let lastUserId: string | undefined;
  return (userId: string | undefined) => {
    const switched = !!userId && !!lastUserId && userId !== lastUserId;
    lastUserId = userId ?? lastUserId;
    return switched;
  };
}
