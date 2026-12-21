// Over HTTPS, like production: the login cookie is Secure, and WebKit on Linux (CI) keeps no Secure cookie from plain
// http://localhost (WebKit on macOS does). `ng serve --ssl` makes a self-signed certificate, accepted in the config.
export const appUrl = 'https://localhost:4201';

// The API, and the CLI the fixtures run, send email to the end-to-end Mailpit (../deploy/compose.e2e.yaml), with links
// to the app above. Every SMTP setting is named: the CLI runs in the Production environment, whose host is Brevo's.
export const e2eEmailSettings = {
  Email__Host: 'localhost',
  Email__Port: '1026',
  Email__UseStartTls: 'false',
  Email__AppUrl: appUrl,
};
