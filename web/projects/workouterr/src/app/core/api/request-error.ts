import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';

// What a failed request shows, as a key the page puts under its own translations (`settings.unreachable`).
export type RequestErrorKind = 'unreachable' | 'serverError';

// A 401 shows nothing: the login has ended and the login page replaces this one. Nor does a 426: the "new version"
// dialog already covers the page. A lost connection asks to check it; anything else (a 400 the form should have
// caught, a 5xx, a response the contract doesn't allow) can only be tried again later. Callers that expect a status of
// their own (a 404, a 409) check it first.
// Whether the request failed with the given status: for the statuses a caller handles itself.
export function isStatus(error: unknown, status: HttpStatusCode): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status === status;
}

export function requestErrorKind(error: unknown): RequestErrorKind | null {
  if (!(error instanceof HttpErrorResponse)) {
    return 'serverError';
  }
  switch (error.status) {
    case 0:
      return 'unreachable';
    case HttpStatusCode.Unauthorized:
    case HttpStatusCode.UpgradeRequired:
      return null;
    default:
      return 'serverError';
  }
}

// Whether a 400 Problem Details names the given request field: for the checks only the API can make (a wrong password,
// an address it refuses). Its keys are the request's property names, compared ignoring case (`Password`, `password`).
export function isFieldRejected(error: unknown, field: string): boolean {
  if (!isStatus(error, HttpStatusCode.BadRequest)) {
    return false;
  }
  const errors: unknown = (error.error as { errors?: unknown } | null)?.errors;
  return (
    typeof errors === 'object' &&
    errors !== null &&
    Object.keys(errors).some((key) => key.toLowerCase() === field.toLowerCase())
  );
}
