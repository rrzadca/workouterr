import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  AddBodyMeasuresResponse,
  type AddBodyMeasuresRequest,
  type AddBodyWeightRequest,
  AddBodyWeightResponse,
  type AddFtpResultRequest,
  AddFtpResultResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';

// The kinds of entry with a list on the page, where one can be deleted, as the API's paths name them. The API deletes
// measures too, for older clients.
export type BodyEntryKind = 'weights' | 'ftp';

// The body endpoints that change something; what the page shows is its own `httpResource`. Each rejects with the
// HttpErrorResponse (or the zod error for an answer the contract doesn't allow).
@Injectable({ providedIn: 'root' })
export class BodyApi {
  private readonly http = inject(HttpClient);

  async addWeight(request: AddBodyWeightRequest) {
    return AddBodyWeightResponse.parse(await firstValueFrom(this.http.post('/api/body/weights', request)));
  }

  async addMeasures(request: AddBodyMeasuresRequest) {
    return AddBodyMeasuresResponse.parse(await firstValueFrom(this.http.post('/api/body/measures', request)));
  }

  async addFtp(request: AddFtpResultRequest) {
    return AddFtpResultResponse.parse(await firstValueFrom(this.http.post('/api/body/ftp', request)));
  }

  // `ftpResultIds`: only for a weight, the FTP results the user was told go with it. The API deletes no other.
  async delete(kind: BodyEntryKind, id: string, ftpResultIds: readonly string[] = []) {
    await firstValueFrom(this.http.delete(`/api/body/${kind}/${id}`, { params: { ftpResultIds } }));
  }
}
