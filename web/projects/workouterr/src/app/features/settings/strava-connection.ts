import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpStatusCode, httpResource } from '@angular/common/http';
import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import {
  AuthorizeStravaResponse,
  type ConnectStravaRequest,
  ConnectStravaResponse,
  GetStravaStatusResponse,
  StravaConnectProblem,
  UpdateStravaConnectionResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { requestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';

// Sends the browser to another site. A token so specs can replace it: jsdom can't navigate away.
export const navigateAway = new InjectionToken<(url: string) => void>('navigateAway', {
  factory: () => {
    const document = inject(DOCUMENT);
    return (url) => document.location.assign(url);
  },
});

// What the Strava card says: connected (after the callback), or why the last action failed, as a key under
// `settings.strava.notices`.
export type StravaNotice =
  | 'connected'
  | 'denied'
  | 'invalidState'
  | 'missingScope'
  | 'codeRejected'
  | 'athleteTaken'
  | 'stravaUnreachable'
  | 'unreachable'
  | 'serverError';

const noticeByReason = {
  INVALID_STATE: 'invalidState',
  MISSING_SCOPE: 'missingScope',
  CODE_REJECTED: 'codeRejected',
  ATHLETE_TAKEN: 'athleteTaken',
} as const satisfies Record<StravaConnectProblem['reason'], StravaNotice>;

// The account's Strava connection (`project-scope.md`, Strava → Connection). Loaded when someone is logged in; the
// Settings card reads it, the Routines page asks whether there is one (`connected`), and `/settings/strava` (where Strava
// sends the browser back) completes a connection.
@Injectable({ providedIn: 'root' })
export class StravaConnectionService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly navigate = inject(navigateAway);

  // `available: false` when the server has no Strava app configured: the card stays hidden.
  readonly status = httpResource(() => (this.auth.currentUser() ? '/api/strava/connection' : undefined), {
    parse: GetStravaStatusResponse.parse,
  });

  // Whether there is a connection, whatever its auto-upload or `needsReconnect`; false while that isn't known.
  readonly connected = computed(() => this.status.hasValue() && !!this.status.value().connection);

  // Set by the callback (shown once by the card when Settings opens) and by the card's own actions.
  readonly notice = signal<StravaNotice | null>(null);

  // Strava's page for this user (with a state only this user can bring back); the browser leaves the app.
  async connect() {
    const response = AuthorizeStravaResponse.parse(await firstValueFrom(this.http.post('/api/strava/authorize', null)));
    this.navigate(response.url);
  }

  // The callback's query string: `code`, `state` and `scope` when the athlete allowed it, `error` when they didn't.
  // Never rejects: the outcome becomes the notice.
  async completeConnection(query: { code?: string; state?: string; scope?: string; error?: string }) {
    if (query.error || !query.code || !query.state) {
      this.notice.set('denied');
      return;
    }
    const request: ConnectStravaRequest = { code: query.code, state: query.state, scope: query.scope ?? '' };
    try {
      const response = await firstValueFrom(this.http.post('/api/strava/connection', request));
      this.status.set(ConnectStravaResponse.parse(response));
      this.notice.set('connected');
    } catch (error) {
      this.notice.set(connectFailure(error));
    }
  }

  // Rejects with the request's error, leaving the status as it was.
  async setAutoUpload(autoUpload: boolean) {
    const response = await firstValueFrom(this.http.patch('/api/strava/connection', { autoUpload }));
    this.status.set(UpdateStravaConnectionResponse.parse(response));
  }

  // Revokes the app at Strava and forgets the connection. Rejects with the request's error (a 502 when Strava can't
  // be reached: the connection stays).
  async disconnect() {
    await firstValueFrom(this.http.delete('/api/strava/connection'));
    this.status.set({ available: true, connection: null });
  }
}

// A failed Strava request: the API's 502 means Strava itself couldn't be reached; anything else is any request's
// failure (null: nothing to show).
export function stravaRequestFailure(error: unknown): StravaNotice | null {
  if (error instanceof HttpErrorResponse && error.status === HttpStatusCode.BadGateway) {
    return 'stravaUnreachable';
  }
  return requestErrorKind(error);
}

function connectFailure(error: unknown): StravaNotice {
  if (error instanceof HttpErrorResponse) {
    const problem = StravaConnectProblem.safeParse(error.error);
    if (problem.success) {
      return noticeByReason[problem.data.reason];
    }
  }
  return stravaRequestFailure(error) ?? 'serverError';
}
