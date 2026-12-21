# Invites, registration and email verification

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- Invites and registration (`Features/Registration/`): `InviteService.CreateAsync` (the CLI's `invite create`) refuses
  a registered address and, in one transaction, replaces any earlier invite for it (unique `normalized_email`; an
  invite created for it at the same moment is refused), stores an `Invite` with the SHA-256 of a random 32-byte
  base64url token, valid 7 days, and sends the `INVITE` email with `{Email:AppUrl}/register?invite=<token>` in the
  invite's language; a failed send rolls it all back, so the earlier link still works. It answers
  `InviteCreation.Created` or `Refused` with an `InviteRefusal`. The token is never printed or logged. `GET /api/auth/invites/{token}` (`GetInvite`) answers the invite's email; `POST
  /api/auth/register` (`Register`: email, password, optional display name, invite token) is rate limited
  (`AuthAction.Register`, keyed by the email sent) and redeems it with `InviteService.RedeemAsync` (an
  `InviteRedemption`): in one transaction, it deletes the invite (`ExecuteDelete`: of
  two redemptions at once, the second deletes nothing) and creates the account verified, in the invite's language,
  then logs the user in (`ReplacesCurrentLogin`). Both answer one 404 for an unknown, used, replaced or expired invite,
  or one sent with another email. Both kinds of registration take an optional `AcceptedTermsVersion` (the date the
  terms and privacy policy the form showed took effect): `UserCreationService` stores it on the user with the creation
  time (`User.AcceptedTermsVersion`, `User.TermsAcceptedAt`), null when it is left out (older clients, the CLI).
  `RegistrationOptions.RequireInvite` (`Registration:RequireInvite`, default on):
  while on, a request without an invite token is a 400 on `InviteToken`. `ExpiredInvitesJob` (`expired-invites`)
  deletes invites past their expiry.
- Open registration and email verification (`Features/Registration/OpenRegistrationService`): with `RequireInvite` off,
  `Register` without a token answers 202 with no body whatever the address: a new one gets an unverified account
  (in the request's `language`, English when left out) and the `VERIFY_EMAIL` email; a verified account's address
  gets `REGISTRATION_ATTEMPT` (the account is untouched, the password hashed anyway for the timing); an unverified
  account is deleted and registered again in one transaction, so whoever reads the inbox sets the password. A malformed address is a 400 on `Email` (before
  anything is looked up: `[EmailAddress]` on `RegisterRequest`, published as a `pattern` by `EmailAddressTransformer`).
  The answer's timing still differs between a verified address and a new one (`project-scope.md`, a known
  trade-off). Every attempt counts towards the limit (`AuthAction.Register`, no `SucceededAsync`), as each
  sends an email. The link is `{Email:AppUrl}/verify-email?user=<id>&token=<token>`: Identity's email confirmation
  token from `EmailVerificationTokenProvider` (Data Protection, 24 hours, its own options so the reset token can get
  another lifespan), base64url-encoded again. `POST /api/auth/verify-email` (`VerifyEmail`: user ID, token) answers
  204, again for a link already used, or one 404 for an unknown user or an altered or expired token, and logs nobody
  in. `POST /api/auth/resend-verification` (`ResendVerification`: email) always answers 202 and queues a new link only
  for an unverified account (`AuthAction.ResendVerification`, every request counted). Login refuses an unverified
  account with the wrong-password answer (`RequireConfirmedEmail`). `User.CreatedAt` (set by `UserCreationService`;
  accounts older than the column got the migration's time) drives `UnverifiedAccountsJob` (`unverified-accounts`),
  which deletes unverified accounts 7 days after creation, with everything they own (cascade). `UserCreationService`
  takes `emailConfirmed` (true for the CLI and invites) and answers an address taken at the same moment (Identity's
  `UserNameIndex`) as `DuplicateUserName`, like one taken earlier; `UserCreationService.IsAddressTaken` tells both
  apart from Identity's other refusals.
