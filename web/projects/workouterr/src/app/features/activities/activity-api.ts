import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

// The changes of a stored activity; the pages read the activities themselves.
@Injectable({ providedIn: 'root' })
export class ActivityApi {
  private readonly http = inject(HttpClient);

  // Deletes the activity with its recording. One that is gone already counts as deleted. Rejects with the request's error.
  async delete(id: string) {
    await firstValueFrom(this.http.delete(`/api/activities/${id}`));
  }
}
