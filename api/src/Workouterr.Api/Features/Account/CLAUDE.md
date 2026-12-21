# Account

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- Password and email changes (`Features/Account/`): `PasswordService` and `EmailChangeService`, with their own token
  providers like the verification link's (`PasswordResetTokenProvider`, 1 hour; `EmailChangeTokenProvider`, 24
  hours; `AccountServices`). An email's link carries Identity's token base64url-encoded again (`Email/LinkToken`, also
  used by the verification link). `POST /api/auth/forgot-password` (`RequestPasswordReset`) always answers 202 and
  queues `PASSWORD_RESET` (`{Email:AppUrl}/reset-password?user=<id>&token=<token>`) for any account, verified or not
  (`AuthAction.PasswordReset`, every request counted); `POST /api/auth/reset-password` (`ResetPassword`) sets the new
  password (400 on `NewPassword` for Identity's rules), marks the address verified (the link came by email) and logs
  nobody in, or answers one 404 for an unknown user or an altered, used or expired token. `/api/account` (tag
  `Account`, logged in): `POST /password` (`ChangePassword`: current password, 400 on `CurrentPassword` when wrong;
  `AuthAction.ChangePassword`, failures counted) then `RefreshSignInAsync`, which rewrites this request's login with
  the new stamp, so only the other devices are logged out. `POST /email` (`ChangeEmail`: new address and the password,
  400 on `Password` or `NewEmail`; `AuthAction.ChangeEmail`, every request counted) stores `User.PendingEmail` and
  answers the settings; `POST /email/resend` (`ResendEmailChange`, every request counted) and `DELETE /email`
  (`CancelEmailChange`). A registered address gets no link, with the same answers. `POST
  /api/auth/confirm-email-change` (`ConfirmEmailChange`, no login) checks the token against the pending address (its
  purpose names it, so an earlier pending address's link fails; cancelling clears the address), moves it to `Email`
  and `UserName`, which changes the security stamp (every device logs in again), and queues `EMAIL_CHANGED` (`{email}`)
  to the old address; one 404 otherwise. Every reset, change and confirmation changes the stamp, so a pending email
  link sent before a password change stops working. `SettingsResponse.pendingEmail` is optional.
- Account deletion (`Features/Account/AccountDeletionService`): `POST /api/account/delete` (`DeleteAccount`: the
  password, 400 on `Password` when wrong; `AuthAction.DeleteAccount`, failures counted; a POST, as a DELETE shouldn't
  carry a body) deletes the user's row with one `ExecuteDelete`, and the database cascades to everything linked to it
  (logins, so every device is logged out; exercises, routines, plans, sessions, the Strava connection and uploads), in
  one statement. Any table holding a user's data must cascade from the user: `AccountDeletionTests` finds every table
  the model links to `users` and fails until its rows are counted there. Strava is revoked first, best effort
  (`RevokeBeforeAccountDeletionAsync`: unlike a disconnect, a Strava that can't be reached, answers with an error or
  takes longer than `RevokeBeforeDeletionTimeLimit` (10 s) doesn't stop the deletion). The rate limiter's rows are
  keyed by the email, not the user, so the service removes them apart: `AuthRateLimiter.ForgetEmailAsync`, every
  action's. The endpoint then signs this browser out (its cookie); the log line carries the user ID only.
  `ExpiredDemoUsersJob` deletes each expired demo user through the same service.
