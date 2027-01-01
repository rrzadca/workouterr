import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  type GarminEarlierRecordingsFailure,
  GarminEarlierRecordingsProblem,
  type GarminStatusResponse,
  type GarminWeightImportFailure,
  GarminWeightImportProblem,
  GetGarminStatusResponse,
  ImportGarminWeightsResponse,
  StartGarminEarlierRecordingsResponse,
  SyncGarminResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { conflictProblem, requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';

// The account's Garmin connection (`project-scope.md`, Garmin), made by the owner on the server: `connection` is null
// for everyone else, and the Settings card stays hidden.
@Injectable({ providedIn: 'root' })
export class GarminService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);

  // How often a sync or a start has changed the state.
  private changes = 0;

  readonly status = httpResource(() => (this.auth.currentUser() ? '/api/garmin/connection' : undefined), {
    parse: GetGarminStatusResponse.parse,
  });

  // Asks Garmin for new activities now and keeps the state the API answers with, a sync that failed included. Rejects
  // only when the request itself fails.
  async sync() {
    this.keep(SyncGarminResponse.parse(await firstValueFrom(this.http.post('/api/garmin/sync', null))));
  }

  // Finds the Strava archive's activities in Garmin, whose recordings the API then downloads in the background, and answers
  // how far they are. Rejects with the request's error; nothing changed then (`earlierRecordingsFailure` says why).
  async startEarlierRecordings() {
    const status = StartGarminEarlierRecordingsResponse.parse(
      await firstValueFrom(this.http.post('/api/garmin/earlier-recordings', null)),
    );
    this.keep(status);
    return status.connection?.earlierRecordings ?? null;
  }

  // Reads the state again. A request of its own, as a resource whose `reload()` fails loses its value, which would take
  // the card off the page: here a failed one keeps what is shown.
  async refresh() {
    const changesBefore = this.changes;
    const userId = this.auth.currentUser()?.id;
    try {
      const status = GetGarminStatusResponse.parse(await firstValueFrom(this.http.get('/api/garmin/connection')));
      // An answer from before a sync or a start would undo it, and one from before a logout isn't this user's.
      if (this.changes === changesBefore && this.auth.currentUser()?.id === userId) {
        this.status.set(status);
      }
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
    }
  }

  // Stores Garmin's weights in place of the account's on the same days, and answers how many. Rejects with the request's error; no weight
  // changed then (`weightImportFailure` says why).
  async importWeights() {
    return ImportGarminWeightsResponse.parse(await firstValueFrom(this.http.post('/api/garmin/weights/import', null)));
  }

  private keep(status: GarminStatusResponse) {
    this.changes++;
    this.status.set(status);
  }
}

// A failed start of the earlier activities' recordings, like `weightImportFailure`.
export function earlierRecordingsFailure(error: unknown): GarminEarlierRecordingsFailure | RequestErrorKind | null {
  return conflictProblem(error, GarminEarlierRecordingsProblem)?.reason ?? requestErrorKind(error);
}

// A failed import of the weights: a 409 carrying the API's reason, else any request's failure (null: nothing to show, as
// for a 401).
export function weightImportFailure(error: unknown): GarminWeightImportFailure | RequestErrorKind | null {
  return conflictProblem(error, GarminWeightImportProblem)?.reason ?? requestErrorKind(error);
}
