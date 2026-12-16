import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import * as zod from 'zod';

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

// Whether the request never reached the API: no connection (status 0), or Caddy answering for an API that is down or
// being deployed (502, 503, 504). What works offline keeps its data on the device then, and sends it later.
export function isUnreachable(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status === 0 ||
      error.status === HttpStatusCode.BadGateway ||
      error.status === HttpStatusCode.ServiceUnavailable ||
      error.status === HttpStatusCode.GatewayTimeout)
  );
}

// The body of a 409 the caller expects (a Problem Details that lists what stands in the way), parsed with its schema
// from the contract; null for any other failure, so the caller handles that as usual.
export function conflictProblem<Problem>(error: unknown, schema: zod.ZodType<Problem>): Problem | null {
  if (!isStatus(error, HttpStatusCode.Conflict)) {
    return null;
  }
  const problem = schema.safeParse(error.error);
  return problem.success ? problem.data : null;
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
