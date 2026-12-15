import { Routes } from '@angular/router';
import { requireLoggedOut, requireLogin } from './core/auth/auth-guards';

// Pages load on first visit, each in its own chunk: a logged-in start never downloads the login form, and the other
// way round.
export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((module) => module.Login),
    canActivate: [requireLoggedOut],
  },
  // The invite email's link: /register?invite=<token>.
  {
    path: 'register',
    loadComponent: () => import('./features/register/register').then((module) => module.Register),
    canActivate: [requireLoggedOut],
  },
  // Shown when the API can't say who is logged in; no guard, so it never asks.
  {
    path: 'unreachable',
    loadComponent: () => import('./features/unreachable/unreachable').then((module) => module.Unreachable),
  },
  // Every page after login sits inside the shell, behind one guard.
  {
    path: '',
    loadComponent: () => import('./layout/shell/shell').then((module) => module.Shell),
    canActivate: [requireLogin],
    children: [
      { path: '', loadComponent: () => import('./features/home/home').then((module) => module.Home) },
      {
        path: 'session',
        loadComponent: () => import('./features/session/session').then((module) => module.Session),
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
        path: 'settings',
        loadComponent: () => import('./features/settings/settings').then((module) => module.Settings),
      },
      // Strava's redirect back after its authorization page (the API builds the address from `/settings/strava`).
      {
        path: 'settings/strava',
        loadComponent: () => import('./features/settings/strava-callback').then((module) => module.StravaCallback),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
