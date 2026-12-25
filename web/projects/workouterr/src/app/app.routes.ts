import { Routes } from '@angular/router';
import { requireLoggedOut, requireLogin } from './core/auth/auth-guards';
import { requireConsent, requireConsentDue } from './features/consent/consent-guards';

// Pages load on first visit, each in its own chunk: a logged-in start never downloads the login form, and the other
// way round.
export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((module) => module.Login),
    canActivate: [requireLoggedOut],
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/password-reset/forgot-password/forgot-password').then((module) => module.ForgotPassword),
    canActivate: [requireLoggedOut],
  },
  // The emails' links: no guard, as they may be opened on a device that is logged in (and log it out).
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/password-reset/reset-password/reset-password').then((module) => module.ResetPassword),
  },
  {
    path: 'confirm-email-change',
    loadComponent: () =>
      import('./features/confirm-email-change/confirm-email-change').then((module) => module.ConfirmEmailChange),
  },
  // The privacy policy and the terms: no guard, open to everyone (every page's footer links to them).
  {
    path: 'privacy',
    loadComponent: () => import('./features/legal/legal-page').then((module) => module.LegalPage),
    data: { page: 'privacy' },
  },
  {
    path: 'terms',
    loadComponent: () => import('./features/legal/legal-page').then((module) => module.LegalPage),
    data: { page: 'terms' },
  },
  // After login, while the account hasn't accepted the texts this build shows: outside the shell, so nothing of the
  // user's loads before consent. Only while consent is due; it returns to the page in `next`.
  {
    path: 'consent',
    loadComponent: () => import('./features/consent/consent').then((module) => module.Consent),
    canActivate: [requireConsentDue],
  },
  // Shown when the API can't say who is logged in; no guard, so it never asks.
  {
    path: 'unreachable',
    loadComponent: () => import('./features/unreachable/unreachable').then((module) => module.Unreachable),
  },
  // Every page after login sits inside the shell, behind the login and then the consent (in this order: the first
  // redirect in the list wins, so a logged-out visitor goes to the login page).
  // The shell ends each page with the footer, but not one with `ownFooter`, which doesn't scroll in the shell and places
  // the footer itself.
  {
    path: '',
    loadComponent: () => import('./layout/shell/shell').then((module) => module.Shell),
    canActivate: [requireLogin, requireConsent],
    children: [
      { path: '', loadComponent: () => import('./features/home/home').then((module) => module.Home) },
      {
        path: 'session',
        loadComponent: () => import('./features/session/session').then((module) => module.Session),
        // A tap on the footer's links must not leave a value being typed.
        data: { legalLinksInNewTab: true },
      },
      {
        path: 'history',
        loadComponent: () => import('./features/history/history').then((module) => module.History),
        data: { ownFooter: true },
      },
      {
        path: 'progress',
        loadComponent: () => import('./features/progress/progress').then((module) => module.Progress),
        data: { ownFooter: true },
      },
      {
        path: 'measures',
        loadComponent: () => import('./features/measures/measures').then((module) => module.Measures),
        data: { ownFooter: true },
      },
      {
        path: 'exercises',
        loadComponent: () => import('./features/exercises/exercises').then((module) => module.Exercises),
      },
      {
        path: 'routines',
        loadComponent: () => import('./features/routines/routines').then((module) => module.Routines),
      },
      {
        path: 'plans',
        loadComponent: () => import('./features/plans/plans').then((module) => module.Plans),
      },
      {
        path: 'settings',
        loadComponent: () => import('./features/settings/settings').then((module) => module.Settings),
      },
      // Strava's redirect back after its authorization page (the API builds the address from `/settings/strava`).
      {
        path: 'settings/strava',
        loadComponent: () =>
          import('./features/settings/strava-callback/strava-callback').then((module) => module.StravaCallback),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
