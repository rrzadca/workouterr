import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  type CreateDemoRequest,
  CreateDemoResponse,
  type CurrentUserResponseOutput,
  type DeleteAccountRequest,
  GetCurrentUserResponse,
  type LoginRequest,
  LoginResponse,
  type RegisterRequest,
  RegisterResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { isUnreachable } from '../api/request-error';
import { OfflineStore } from '../offline/offline-store';

// Set on the auth calls, whose 401 means "not logged in" or "wrong password" rather than "the login has ended".
export const handlesUnauthorized = new HttpContextToken(() => false);

// Who is logged in on this device. The login itself is the HttpOnly cookie the API sets, out of the app's reach: the
// app learns about it by asking /api/auth/me, and about its end from a 401. A login that ends while this device holds
// session data the API hasn't stored keeps the page and the user (`loginExpired`), and the app asks to log in again over
// it (project scope, Accounts → expired login). Whoever logs in, the device keeps only their data: another user's is
// deleted, never sent to the wrong account. The device remembers who the API last said is logged in, so a load without
// a connection (a reload offline, the service worker serving the app) goes on as that user, and their stored session
// opens; the API's first answer to a later request (a 401) says whether the login still holds.
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly store = inject(OfflineStore);

  private readonly authContext = new HttpContext().set(handlesUnauthorized, true);
  // The /api/auth/me request in flight, shared by every caller until it settles. Overlapping navigations would
  // otherwise each ask, and a cancelled navigation's late answer could overwrite a login made since.
  private currentUserRequest: Promise<CurrentUserResponseOutput | null> | null = null;

  // `undefined` until the API has been asked, `null` when nobody is logged in.
  private readonly user = signal<CurrentUserResponseOutput | null | undefined>(undefined);
  readonly currentUser = this.user.asReadonly();
  readonly isLoggedIn = computed(() => !!this.user());
  // The login ended while unsent session data waited: `currentUser` stays (the data is theirs) until someone logs in.
  private readonly expired = signal(false);
  readonly loginExpired = this.expired.asReadonly();

  // Asks the API until it answers, then not again this load: login, logout and 401s keep `currentUser` up to date.
  // Only a 401 means nobody is logged in. When the API can't be reached, the user this device remembers stands in for
  // the answer (for this load: a 401 later ends it). Without one, or on any other failure (a server error), it rejects
  // and leaves the user unknown, so the next call asks again: a working login cookie must not be taken for a logged-out
  // device.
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
    await this.setUser(null);
    await this.router.navigateByUrl('/login');
  }

  private async fetchCurrentUser(): Promise<CurrentUserResponseOutput | null> {
    let user: CurrentUserResponseOutput | null;
    try {
      user = GetCurrentUserResponse.parse(
        await firstValueFrom(this.http.get('/api/auth/me', { context: this.authContext })),
      );
    } catch (error) {
      if (isUnreachable(error)) {
        return this.rememberedUserOrThrow(error);
      }
      if (!(error instanceof HttpErrorResponse && error.status === HttpStatusCode.Unauthorized)) {
        throw error;
      }
      user = null;
    }
    await this.setUser(user);
    return user;
  }

  // The user this device remembers, as the current one; rejects with the request's error without one. Their stored data
  // is all the device holds (another user's login deleted the rest), so nothing needs deleting.
  private async rememberedUserOrThrow(error: unknown) {
    const remembered = await this.store.readRememberedUser();
    if (!remembered) {
      throw error;
    }
    this.user.set(remembered);
    return remembered;
  }

  // Rejects with the HttpErrorResponse: 401 for a wrong email or password, others when the API can't answer.
  async login(credentials: LoginRequest) {
    const response = await firstValueFrom(
      this.http.post('/api/auth/login', credentials, { context: this.authContext }),
    );
    await this.setUser(LoginResponse.parse(response));
  }

  // Redeems an invite; the API logs the new user in. Rejects with the HttpErrorResponse: 404 when the invite is gone
  // (used, expired, replaced), 429 after too many failed attempts.
  async register(registration: RegisterRequest) {
    const response = await firstValueFrom(
      this.http.post('/api/auth/register', registration, { context: this.authContext }),
    );
    await this.setUser(RegisterResponse.parse(response));
  }

  // Creates a demo account (the login page's "Demo" button) and logs the visitor in to it: a new one on every call, so
  // visitors never share data. Rejects with the HttpErrorResponse: 429 after too many demos from this network.
  async createDemo(request: CreateDemoRequest) {
    const response = await firstValueFrom(this.http.post('/api/auth/demo', request, { context: this.authContext }));
    await this.setUser(CreateDemoResponse.parse(response));
  }

  // Leaves `currentUser` in place when the request fails: the cookie is still there, so the device is still logged in.
  async logout() {
    await firstValueFrom(this.http.post('/api/auth/logout', null, { context: this.authContext }));
    await this.showLoggedOut();
  }

  // Deletes the account with everything in it; the API logs every device out, this one included. This device then
  // forgets the user's stored session data, unsent changes too (they have no account to go to), and shows the login
  // page. Rejects with the HttpErrorResponse, leaving everything as it was: 400 for a wrong password (on `password`),
  // 429 after too many failed attempts.
  async deleteAccount(request: DeleteAccountRequest) {
    await firstValueFrom(this.http.post('/api/account/delete', request));
    const userId = this.user()?.id;
    if (userId) {
      await this.store.forgetUser(userId);
    }
    await this.showLoggedOut();
  }

  // A change made from an email's link (a password reset, a confirmed email change) logged out every device, maybe
  // this one too: forget who is logged in, so the next guard asks the API again.
  forgetCurrentUser() {
    this.user.set(undefined);
  }

  // The API answered 401 to a logged-in request: the login expired, or ended elsewhere (password change, logout of all
  // devices). With unsent session data the page stays and `loginExpired` turns true; otherwise the login page shows.
  async loginEnded() {
    const userId = this.user()?.id;
    if (this.expired()) {
      return;
    }
    if (userId && (await this.store.hasUnsent(userId))) {
      this.expired.set(true);
      return;
    }
    await this.showLoggedOut();
  }

  // Someone is known to be logged in (or nobody): the device keeps only their stored data, deleted before anything can
  // read it, and remembers them for a load without a connection.
  private async setUser(user: CurrentUserResponseOutput | null) {
    if (user) {
      await this.store.keepOnlyUser(user.id);
    }
    await this.store.rememberUser(user);
    this.user.set(user);
    this.expired.set(false);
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
