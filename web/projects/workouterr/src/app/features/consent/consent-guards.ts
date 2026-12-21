import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth';
import { isConsentDue } from './consent-due';

// The app's pages, behind `requireLogin` (listed after it): an account with consent due goes to the consent page,
// which returns to the page asked for (`next`). Nobody logged in, or an API that can't say, is `requireLogin`'s to
// answer, and its redirect wins as it comes first.
export const requireConsent: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  let user;
  try {
    user = await auth.loadCurrentUser();
  } catch {
    return true;
  }
  return user && isConsentDue(user) ? router.createUrlTree(['/consent'], { queryParams: { next: state.url } }) : true;
};

// The consent page itself: only while consent is due. Logged out goes to the login page, nothing to accept to the start
// page; an API that can't say, to the "can't reach" page, as from the login page.
export const requireConsentDue: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  let user;
  try {
    user = await auth.loadCurrentUser();
  } catch {
    return router.parseUrl('/unreachable');
  }
  if (!user) {
    return router.parseUrl('/login');
  }
  return isConsentDue(user) ? true : router.parseUrl('/');
};
