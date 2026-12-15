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

const mailpitApi = 'http://localhost:8026/api/v1';

/** The text of the latest email Mailpit caught for `address`. */
export async function latestEmailTo(address: string): Promise<string> {
  const search = (await (
    await fetch(`${mailpitApi}/search?query=${encodeURIComponent(`to:"${address}"`)}`)
  ).json()) as { messages: { ID: string }[] };
  // Mailpit lists the newest first.
  const latest = search.messages[0];
  if (!latest) {
    throw new Error('No email reached Mailpit for that address.');
  }
  const message = (await (await fetch(`${mailpitApi}/message/${latest.ID}`)).json()) as { Text: string };
  return message.Text;
}
