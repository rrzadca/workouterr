import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { GetGarminStatusResponse, SyncGarminResponse } from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth';

// The account's Garmin connection (`project-scope.md`, Garmin), made by the owner on the server: `connection` is null
// for everyone else, and the Settings card stays hidden.
@Injectable({ providedIn: 'root' })
export class GarminService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);

  readonly status = httpResource(() => (this.auth.currentUser() ? '/api/garmin/connection' : undefined), {
    parse: GetGarminStatusResponse.parse,
  });

  // Asks Garmin for new activities now and keeps the state the API answers with, a sync that failed included. Rejects
  // only when the request itself fails.
  async sync() {
    this.status.set(SyncGarminResponse.parse(await firstValueFrom(this.http.post('/api/garmin/sync', null))));
  }
}
