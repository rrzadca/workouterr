# Email

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- Email (`Features/Email/`): a feature composes an email with `EmailTemplates.Compose` (template, the recipient's
  language, address, placeholder values; `ComposeWithLink` for the templates whose one placeholder is `{link}`, built
  with `EmailOptions.AppLink`) and sends it with `IEmailSender`; `SmtpEmailSender` (MailKit) sends plain
  text over SMTP, one connection per email, to the server in `EmailOptions` (`Email:*`: Brevo in `appsettings.json`,
  Mailpit in Development; checked when the first email is sent, so the API starts without it). `Email:AppUrl` is the
  app's address, the start of every link in an email (the production domain, `http://localhost:4200` in Development). The texts are in
  `email-templates.json` (embedded): one entry per `EmailTemplate`, subject and body as `TranslatedText` (every
  language required), placeholders in braces (`{displayName}`) that `Compose` fills, failing on a missing or extra
  value; `EmailTemplatesTests` checks every template is there once with the same placeholders in every language. The
  log line names the template only. A failure leaves `SendAsync` as `EmailNotSentException`: the original's type and
  redacted message, without the original (an SMTP refusal can quote the address, and a logged exception writes out
  its inner ones). An endpoint whose answer must not show whether it sent an email (open registration, resending the
  verification) queues it instead (`EmailQueue`, in memory): `EmailQueueWorker` (hosted service) sends after the
  response, in order, and logs a failure without retrying. API tests send to the `Mailpit` container
  (`factory.Mailpit`), each to its own address, and read the emails back with `MessagesToAsync`, or
  `WaitForMessagesToAsync` for queued ones (`ApiFactory` keeps the worker running); Mailpit refuses
  `Mailpit.RefusedAddress` (it accepts example.com only).
