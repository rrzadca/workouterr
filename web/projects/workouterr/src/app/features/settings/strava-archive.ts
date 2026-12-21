import { HttpClient, HttpErrorResponse, HttpStatusCode, httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import {
  GetStravaArchiveResponse,
  ImportStravaArchiveResponse,
  type StravaArchiveImportFailure,
  StravaArchiveImportProblem,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';

const archivePath = '/api/activities/strava-archive';

// The API's limit (`StravaArchiveEndpoints.MaxFileBytes`): a larger file is refused here, before it is sent.
export const maxArchiveFileBytes = 5 * 1024 * 1024;

// Why an import failed: the API's reason for a refused file (with its row for BAD_ROW), or any request's failure.
export type ArchiveImportFailure =
  { reason: StravaArchiveImportFailure; row: number | null } | { reason: RequestErrorKind; row: null };

// The Strava archive the user imported (`project-scope.md`, Strava → Archive import): its last import and how many
// activities are stored. Loaded for a logged-in account that isn't a demo (the API refuses demos), once the Strava
// card's section reads it.
@Injectable({ providedIn: 'root' })
export class StravaArchiveService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);

  private readonly canImport = computed(() => {
    const user = this.auth.currentUser();
    return user != null && user.isDemo !== true;
  });

  readonly archive = httpResource(() => (this.canImport() ? archivePath : undefined), {
    parse: GetStravaArchiveResponse.parse,
  });

  // Sends the file with the device's time zone (the file's times are UTC; its activities are dated on this clock) and
  // keeps what the API answers. Rejects with the request's error, leaving the archive as it was.
  async import(file: File, timeZone: string) {
    const form = new FormData();
    form.append('file', file);
    form.append('timeZone', timeZone);
    // The browser sets the multipart boundary; the client version header comes from the interceptor.
    const response = ImportStravaArchiveResponse.parse(await firstValueFrom(this.http.post(archivePath, form)));
    this.archive.set(response);
  }

  // Deletes every imported activity and the last import. Rejects with the request's error.
  async deleteAll() {
    await firstValueFrom(this.http.delete(archivePath));
    this.archive.set({ lastImport: null, activityCount: 0 });
  }
}

// A failed import: a 400 carrying the API's reason, else any request's failure (null: nothing to show, as for a 401).
export function archiveImportFailure(error: unknown): ArchiveImportFailure | null {
  if (error instanceof HttpErrorResponse && error.status === HttpStatusCode.BadRequest) {
    const problem = StravaArchiveImportProblem.safeParse(error.error);
    if (problem.success) {
      return { reason: problem.data.reason, row: problem.data.row ?? null };
    }
  }
  const kind = requestErrorKind(error);
  return kind ? { reason: kind, row: null } : null;
}
