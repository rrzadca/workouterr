import type { Resource } from '@angular/core';

export type LoadState = 'loading' | 'loaded' | 'failed';

// Several requests as one: one failed fails them all. A request keeps its error while it is sent again, so what the page
// shows for a failure stays until the answer.
export function loadState(...requests: Resource<unknown>[]): LoadState {
  if (requests.some((request) => request.error())) {
    return 'failed';
  }
  return requests.every((request) => request.hasValue()) ? 'loaded' : 'loading';
}
