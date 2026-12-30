# Server setup

How the production server was built, so it can be built again from nothing. One Hetzner Cloud VPS in the EU runs
the Compose stack from `deploy/compose.yaml`; the domain stays at OVH and its DNS zone points at the server.

| Piece        | Choice                                                                    |
|--------------|---------------------------------------------------------------------------|
| Provider     | Hetzner Cloud, location Falkenstein, Nuremberg (Germany) or Helsinki      |
| Server type  | CPX02 (x86, 1 vCPU, 1 GB RAM, 20 GB disk) plus a 1 GB swap file          |
| Image        | Ubuntu 26.04 LTS                                                          |
| First boot   | `deploy/cloud-init.yaml`                                                  |
| Login        | `deploy` by SSH key; no root login, no passwords                          |
| Firewall     | Hetzner Cloud Firewall: TCP 22, 80, 443, UDP 443, ICMP                    |
| Updates      | `unattended-upgrades`, kernel updates reboot at 04:00 UTC                 |
| Logs         | Containers log to journald, kept 14 days (at most 1 GB)                   |
| App folder   | `/home/deploy/workouterr` (`compose.yaml`, `.env`)                        |

**Why so small:** nothing is built on the server; the images are built on the Mac or in GitHub Actions and only loaded and run here.
At idle Ubuntu with Docker, PostgreSQL, the API and Caddy use about 500–600 MB, which serves a single user. The swap
file absorbs short spikes. When it gets tight, Rescale with "CPU and RAM only" keeps the disk at 20 GB, so the server
can be scaled back down later. (The Arm types and the larger x86 ones were unavailable or expensive when it was
ordered in November 2026.)

**x86 on an Arm Mac:** `api.Dockerfile` cross-compiles, and the deploy script builds for `linux/amd64`.

**Why a cloud firewall and not `ufw`:** Docker publishes container ports by writing its own iptables rules, ahead of
`ufw`'s, so `ufw` can't block a published port. Hetzner's firewall filters before traffic reaches the server.

## 1. SSH key

The Mac's key is `~/.ssh/id_ed25519`. Without one: `ssh-keygen -t ed25519`, with a passphrase.

## 2. Hetzner Cloud

In the [Cloud Console](https://console.hetzner.cloud), in a project for Workouterr:

1. **Firewall** (Firewalls → Create Firewall), named `workouterr`. Inbound rules, each from any IPv4 and IPv6:
   TCP 22 (SSH), TCP 80 (Let's Encrypt and the redirect to HTTPS), TCP 443 (HTTPS), UDP 443 (HTTP/3), ICMP (ping).
   Outbound: none, which allows everything.
2. **Server** (Servers → Add Server):
   - Location and type from the table; image Ubuntu 26.04.
   - Networking: public IPv4 and IPv6.
   - SSH keys: add the public key (`cat ~/.ssh/id_ed25519.pub`). The server doesn't use it (cloud-init sets the keys),
     but without one Hetzner emails a root password.
   - Firewalls: `workouterr`.
   - Cloud config: `deploy/cloud-init.yaml` with the key under `ssh_authorized_keys` replaced by the same public key.
     The edited copy is not committed.
   - Name: `workouterr`.
3. Note the server's IPv4 and IPv6 addresses. cloud-init needs a few minutes after the server shows as running.

### Without cloud config at creation

A server created without the cloud config gets it afterwards: the file goes into cloud-init's own config folder, and
`cloud-init clean` makes the next boot count as the first one, so everything above runs once. The first boot also
creates new SSH host keys, hence the `ssh-keygen -R`.

Settings in that folder are cloud-init's weakest source: Hetzner's vendor data overrides them, and user data (the
"Cloud config" field) overrides both. A list such as `runcmd` is replaced, not merged, which is why the file has
none. A user that already exists is skipped, so on a server where `deploy` was created earlier, joining the docker
group needs `sudo usermod -aG docker deploy` and a new login.

```sh
# On the Mac: a copy with your public key, outside the repo
sed "s|ssh-ed25519 AAAA...replace-with-your-public-key|$(cat ~/.ssh/id_ed25519.pub)|" deploy/cloud-init.yaml \
  > ~/workouterr-cloud-init.yaml
scp ~/workouterr-cloud-init.yaml root@<IPv4 address>:/etc/cloud/cloud.cfg.d/99-workouterr.cfg
ssh root@<IPv4 address> 'cloud-init schema -c /etc/cloud/cloud.cfg.d/99-workouterr.cfg && cloud-init clean --logs --reboot'

# A few minutes later: forget the old host key, then log in as deploy
ssh-keygen -R <IPv4 address>
ssh deploy@<IPv4 address> 'cloud-init status --wait --long'
```

Running it again later (root is locked out by then) goes through `deploy`:
`scp` the copy to `deploy@<IPv4 address>:/tmp/99-workouterr.cfg`, then
`sudo install -o root -g root -m 644 /tmp/99-workouterr.cfg /etc/cloud/cloud.cfg.d/99-workouterr.cfg` and the same
`schema` and `clean` commands with `sudo`.

After the reboot root can't log in over SSH. If `deploy` can't either (a wrong key), the Hetzner console's web
terminal (Console button) still logs in as root with a password; Rescue → Reset root password sets one if needed.

## 3. DNS at OVH

The domain's zone is in the OVH Control Panel → Web Cloud → Domain names → the domain → DNS zone.

1. Check what the zone already holds, so nothing in use is overwritten:
   `dig +short A <domain>`, `dig +short AAAA <domain>`, `dig +short MX <domain>`, `dig +short TXT <domain>`. If the
   bare domain already serves a site or mail, use a subdomain (e.g. `workouterr.<domain>`).
2. Add (or replace) for the chosen name: an `A` record with the IPv4 address and an `AAAA` record with the IPv6
   address. A TTL of 300 seconds while setting up makes mistakes cheap to fix; raise it to 3600 later. Hetzner shows
   the IPv6 network (`…::/64`); the server's own address in it is `…::1` (`ssh workouterr 'ip -6 addr'`).

`workouterr.app` itself is the app's name. Its zone came with OVH's hosting page: `A` records on the bare domain and
`www`, and a `TXT` record `1|www.workouterr.app` (OVH's marker for an attached hosting plan). The bare domain's `A`
now points at the server, `www` and the marker are deleted, and the `MX` and SPF records for OVH's mail stay as they
are.
3. Check from the Mac once the zone has refreshed (minutes, sometimes up to an hour):
   `dig +short A <name>` and `dig +short AAAA <name>` print the server's addresses.

Caddy asks Let's Encrypt for a certificate the first time the stack starts with `WORKOUTERR_DOMAIN` set, so the
records must resolve before that.

## 4. SSH alias on the Mac

In `~/.ssh/config`, so `ssh workouterr` (and the deploy script) finds the server:

```
Host workouterr
  HostName <IPv4 address>
  User deploy
  IdentityFile ~/.ssh/id_ed25519
```

The first `ssh workouterr` asks to trust the server's host key; answer `yes`.

## 5. Check the server

```sh
ssh workouterr 'cloud-init status --long'          # status: done, no errors
ssh workouterr 'docker compose version'             # Docker Compose version v…
ssh workouterr 'sudo sshd -T | grep -E "^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication) "'
                                                    # permitrootlogin no, the other two no
ssh -o PubkeyAuthentication=no workouterr           # Permission denied (publickey).
ssh root@<IPv4 address>                             # Permission denied (publickey).
ssh workouterr 'systemctl is-active unattended-upgrades'   # active
ssh workouterr 'swapon --show && free -h'           # /swapfile 1024M; about 700 MB available before the stack
ssh workouterr 'docker info --format {{.LoggingDriver}}'   # journald
ssh workouterr 'systemd-analyze cat-config systemd/journald.conf | grep -E "^(Storage|MaxRetentionSec|SystemMaxUse)="'
                                                    # persistent, 14day, 1G
nc -z -v -w 5 <IPv4 address> 8080                   # Operation timed out: the firewall drops it
dig +short A workouterr.app; dig +short AAAA workouterr.app   # the server's two addresses
```

A closed port on a server with no firewall answers "Connection refused" at once; a timeout means the firewall dropped
the packet before it arrived.

If cloud-init reports an error, `ssh workouterr 'sudo cat /var/log/cloud-init-output.log'` shows each command's output.

## 6. Secrets

`~/workouterr/.env` (in `deploy`'s home) holds the values from `deploy/.env.example`. It is created on the server, so
the database password never passes through the Mac (the Strava credentials are added in section 11, Brevo's in
section 12):

```sh
ssh workouterr 'mkdir -p ~/workouterr && umask 077 \
  && printf "POSTGRES_PASSWORD=%s\nWORKOUTERR_DOMAIN=%s\n" "$(openssl rand -hex 32)" <name> > ~/workouterr/.env \
  && ls -l ~/workouterr/.env'   # -rw------- 1 deploy deploy …
```

`umask 077` makes the new file `600` (owner read and write only). A hex password has no characters that need quoting
in the connection string. Keep a copy of the file in a password manager: the password is fixed into the database when
its volume is first created.

## 7. Deploying

`deploy/deploy.sh` (from `deploy/`) deploys the current commit; nothing is built on the server. The script:

1. Refuses a dirty working tree, checks for `GITHUB_PACKAGES_TOKEN`, Docker and the SSH alias.
2. Runs every check: `dotnet format --verify-no-changes`, `dotnet build`, the OpenAPI check, `dotnet test`, then
   `npm ci`, ESLint, Prettier, the API client check, `npm run build`, the unit tests and the end-to-end tests
   (`npm run e2e`, unless `--skip-e2e`). A failure stops it before anything leaves the Mac.
3. Builds both images for `linux/amd64` (`DOCKER_DEFAULT_PLATFORM`), with the same tags as a local build.
4. Streams them with `docker save | gzip | ssh workouterr 'gunzip | docker load'` (about 150 MB) and copies
   `compose.yaml` into `~/workouterr`.
5. On the server: `docker compose run --rm migrations`, then `docker compose up -d --wait --no-build`, then
   `docker image prune -f` (the replaced images, now untagged). The server has no source: `up --no-build`
   ignores the `build:` sections in `compose.yaml`, and `run` (no such flag) builds only when an image is missing.
6. `curl https://<domain>/api/health` must answer `{"status":"Healthy"}`. The domain comes from the server's `.env`,
   and the request goes to the server's address from the SSH config (`curl --resolve`), so a stale DNS cache can't
   send the check to another machine.

After a DNS change, caches (the router's too) keep the old record until its TTL runs out. Then the browser reaches
the old address, while public resolvers (`dig @1.1.1.1 workouterr.app`) already give the new one. `server: Kestrel`
in the response headers (`curl -sI https://workouterr.app/api/health`) shows the request reached this server.

The first deploy is also when Caddy gets its Let's Encrypt certificate (DNS must resolve, section 3).

### Automatic deploy from GitHub Actions

`.github/workflows/ci.yml` runs the same checks as the script on every pull request into main (jobs `API`,
`Web` and `End to end (1/4)` to `(4/4)`, which each run a quarter of the end-to-end tests and keep the Playwright
report of a failed run as the `playwright-report-<number>` artifact). A merge into main runs them again on main, then
the `Deploy` job:

1. Builds both images on the runner (already `linux/amd64`) and pushes them to GHCR as
   `ghcr.io/rrzadca/workouterr-{api,caddy}:<commit SHA>`. The packages are private (made so by hand
   once, setup step 5): the Caddy image bundles radinf-ui.
2. On the server, logs in to GHCR with the job's own `GITHUB_TOKEN` (it expires when the job ends) into a throwaway
   Docker config, pulls the images and tags them `workouterr-api` / `workouterr-caddy`, the names `compose.yaml` and
   `deploy.sh` use. No registry credential stays on the server.
3. Copies `compose.yaml`, runs the migrations, `up -d --wait --no-build`, prunes, and checks `/api/health`, as in
   steps 5 and 6 above.
4. Deletes all but the last 10 versions of each image in GHCR.

The run is under Actions → CI; a failed check stops it before anything is pushed. `deploy.sh` still works from the
Mac, and both leave the server in the same state. A rollback is a revert merged into main; re-running an old run's
`Deploy` job also works while its images are among the last 10, but the migrations only go forward, so an older API
then runs against the newer schema.

One-time setup, from the Mac:

```sh
# 1. A key only for CI, without a passphrase (a runner can't type one), allowed to log in as deploy
ssh-keygen -t ed25519 -N '' -C workouterr-github-actions -f ~/.ssh/workouterr-github-actions
ssh workouterr 'cat >> ~/.ssh/authorized_keys' < ~/.ssh/workouterr-github-actions.pub

# 2. The production environment: only main may deploy to it, and only its jobs see its secrets
gh api -X PUT repos/rrzadca/workouterr/environments/production --input - <<'EOF'
{"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
EOF
gh api -X POST repos/rrzadca/workouterr/environments/production/deployment-branch-policies -f name=main -f type=branch

# 3. Its secrets: the key, the server's address and its host key (from the Mac's known_hosts, already trusted)
address=$(ssh -G workouterr | awk '/^hostname /{print $2}')
gh secret set DEPLOY_SSH_KEY --env production < ~/.ssh/workouterr-github-actions
gh secret set DEPLOY_SSH_HOST --env production --body "$address"
ssh-keygen -F "$address" | grep -v '^#' | gh secret set DEPLOY_SSH_KNOWN_HOSTS --env production
```

4. radinf-ui's package (github.com/users/rrzadca/packages/npm/radinf-ui/settings) → Manage Actions access → add
   `workouterr` with Read, so the workflow's token can install it.
5. After the first deploy, make both packages private. The images' `org.opencontainers.image.source` label links
   them to this repository, and a package linked to a public repository is created public. For each of
   `workouterr-api` and `workouterr-caddy`: github.com/users/rrzadca/packages/container/<name>/settings → Danger
   Zone → Change visibility → Private (the API has no call for this). They stay linked, so the workflow's token
   still pushes, pulls and deletes versions. Check: `gh api /user/packages/container/<name> --jq .visibility`
   prints `private` (needs `gh auth refresh -h github.com -s read:packages` once).
6. Branch protection on main, once the checks have run on a pull request, so GitHub knows their names:

```sh
gh api -X PUT repos/rrzadca/workouterr/branches/main/protection --input - <<'EOF'
{"required_status_checks": {"strict": false, "contexts": ["API", "Web",
   "End to end (1/4)", "End to end (2/4)", "End to end (3/4)", "End to end (4/4)"]},
 "enforce_admins": true, "required_pull_request_reviews": null, "restrictions": null}
EOF
```

`enforce_admins` applies the rule to the owner too, so nothing reaches main (and the server) without passing the
checks. To replace the CI key: generate a new one, swap the line in `~/.ssh/authorized_keys` and set
`DEPLOY_SSH_KEY` again.

## 8. First user

The API's CLI runs in a one-off `api` container; `-t` gives it a terminal, so the password is asked for with hidden
input:

```sh
ssh -t workouterr 'cd ~/workouterr && docker compose run --rm api user create <email>'
```

## 9. Uptime check

A free external monitor (UptimeRobot) requests `https://workouterr.app/api/health` every 5 minutes and emails when it
fails: a non-200 means the API or the database is down, a timeout means the server or Caddy is. Monitor type Keyword
(`Healthy`, alert when it is missing), alert contact the owner's email. A plain HTTP(s) monitor would only check for a
200, which another server answering for the domain (the old hosting, after a DNS change) gives too. The endpoint returns only `{"status":"Healthy"}`, so nothing personal leaves the
server.

## 10. Logs and errors

The API writes one JSON object per log line to its console; Docker's journald log driver (`/etc/docker/daemon.json`)
hands every container's output to the system journal, which keeps 14 days and at most 1 GB
(`/etc/systemd/journald.conf.d/00-workouterr.conf`). The journal belongs to the server, so the logs outlive the
containers each deploy replaces. Both files come from `deploy/cloud-init.yaml`, which also puts `deploy` in the
`systemd-journal` group: without it, `journalctl` shows a user only their own entries.

There is no external error tracker: the error log is the tracker. The API logs every unhandled exception at `Error`,
and the Angular app sends the errors nothing in it caught to `POST /api/client-errors`, which logs them the same way
(category `Workouterr.ClientErrors`). A line carries the user's ID (`UserId` in `Scopes`) when someone is logged in,
never an email.

```sh
# The last hour, as the API wrote it (-o cat: the message only, without journald's own prefix)
ssh workouterr 'journalctl CONTAINER_NAME=workouterr-api-1 --since "1 hour ago" -o cat'
# Follow new lines as they arrive (Ctrl+C stops)
ssh workouterr 'journalctl CONTAINER_NAME=workouterr-api-1 -f -o cat'
# Errors of the last 7 days, API and app, one compact line each; `fromjson?` skips any line that isn't JSON
ssh workouterr "journalctl CONTAINER_NAME=workouterr-api-1 --since -7d -o cat \
  | jq -cR 'fromjson? | select(.LogLevel == \"Error\" or .LogLevel == \"Critical\")
            | {Timestamp, Category, Message, Exception, UserId: ([.Scopes[]? | .UserId? // empty] | first)}'"
# Caddy and PostgreSQL log to the journal too
ssh workouterr 'journalctl CONTAINER_NAME=workouterr-caddy-1 --since today -o cat'
# How much disk the journal uses
ssh workouterr 'journalctl --disk-usage'
```

`--since` takes `today`, `yesterday`, `"2026-11-23 18:00"` or relative times (`-2h`, `-7d`); `-u` and `-p` filter
by unit and priority. Times print in the server's zone (UTC), the same as the JSON's `Timestamp`.

### Switching a server built before this

Servers built before the logs task use Docker's `local` driver and journald's defaults. A new log driver only
applies to containers created after Docker restarts, so the stack is recreated (a few seconds of downtime; the
`local` logs of the old containers go with them):

```sh
ssh workouterr 'sudo apt-get install -y jq && sudo usermod -aG systemd-journal deploy \
  && echo "{ \"log-driver\": \"journald\" }" | sudo tee /etc/docker/daemon.json \
  && sudo mkdir -p /etc/systemd/journald.conf.d \
  && printf "[Journal]\nStorage=persistent\nMaxRetentionSec=14day\nSystemMaxUse=1G\n" \
     | sudo tee /etc/systemd/journald.conf.d/00-workouterr.conf \
  && sudo systemctl restart systemd-journald docker \
  && cd ~/workouterr && docker compose up -d --force-recreate --wait'
```

The group applies from the next SSH login. Then the two log checks under "Check the server".

## 11. Strava

Finished sessions upload to the owner's Strava account (`project-scope.md`, Strava). The Strava API app belongs to
the owner's Strava account (creating one needs a Strava subscription), at https://www.strava.com/settings/api:

| Field                          | Value                                                              |
|--------------------------------|--------------------------------------------------------------------|
| Application name               | Workouterr                                                         |
| Category                       | Training                                                           |
| Website                        | https://workouterr.app                                             |
| Authorization Callback Domain  | `workouterr.app` (Strava also always accepts `localhost`)          |
| Mode                           | Single player: only the owner's Strava account can connect         |

The Client ID and Client Secret are kept in the password manager. The app's callback is `/settings/strava` on the
origin it runs on, and Strava checks only its host against the callback domain: `https://workouterr.app` in production;
`localhost` (any port: `http://localhost:4200` under `npm start`, `https://localhost` for the local stack) is accepted
whatever the domain is set to, so local runs keep working.

Locally the credentials are .NET user secrets (`api/CLAUDE.md`, Commands). On the server they are `STRAVA_CLIENT_ID`
and `STRAVA_CLIENT_SECRET` in `~/workouterr/.env`, which `compose.yaml` hands to the API as `Strava__ClientId` and
`Strava__ClientSecret`; left out, the API runs without Strava and the Settings card stays hidden. Add them once,
from the Mac (zsh; `read -s` keeps the secret off the screen, and `printf`, a shell builtin, keeps it out of the
process list; `>>` appends, so the file stays `600`):

```zsh
read "STRAVA_CLIENT_ID?Client ID: "; read -s "STRAVA_CLIENT_SECRET?Client secret: "; echo
printf "STRAVA_CLIENT_ID=%s\nSTRAVA_CLIENT_SECRET=%s\n" "$STRAVA_CLIENT_ID" "$STRAVA_CLIENT_SECRET" \
  | ssh workouterr 'cat >> ~/workouterr/.env && ls -l ~/workouterr/.env'   # -rw------- 1 deploy deploy …
unset STRAVA_CLIENT_SECRET
ssh workouterr 'cd ~/workouterr && docker compose up -d --wait'   # recreates the API with the new environment
```

Then connect Strava in the app's Settings on the iPad. The tokens are encrypted with the API's Data Protection keys,
kept in the `data-protection-keys` volume: losing the volume (a rebuilt server) only means connecting again.

### Testing an upload by hand

Without the app, with `curl` (zsh; `read -s` keeps the secret off the screen and out of the history):

```zsh
# 1. In a browser; approve, then copy `code` from the address bar of the page that fails to load (nothing listens
#    on port 9999, so the URL stays; plain localhost would reach the local stack and lose the code)
#    https://www.strava.com/oauth/authorize?client_id=<id>&response_type=code&redirect_uri=http://localhost:9999/exchange_token&approval_prompt=force&scope=activity:write

# 2. The code for an access token (6 hours)
read "STRAVA_CLIENT_ID?Client ID: "; read -s "STRAVA_CLIENT_SECRET?Client secret: "; echo; read "STRAVA_CODE?Code: "
STRAVA_TOKENS=$(curl -s -X POST https://www.strava.com/oauth/token --form-string client_id="$STRAVA_CLIENT_ID" \
  --form-string client_secret="$STRAVA_CLIENT_SECRET" --form-string code="$STRAVA_CODE" \
  --form-string grant_type=authorization_code)
STRAVA_ACCESS_TOKEN=$(jq -r .access_token <<< "$STRAVA_TOKENS")

# 3. Upload a strength-training JSON file, then poll until "Your activity is ready."
STRAVA_UPLOAD=$(curl -s -X POST https://www.strava.com/api/v3/uploads -H "Authorization: Bearer $STRAVA_ACCESS_TOKEN" \
  --form-string data_type=json --form-string sport_type=WeightTraining --form-string name="Test" \
  --form-string external_id=<unique> -F file=@session.json)
curl -s -H "Authorization: Bearer $STRAVA_ACCESS_TOKEN" \
  https://www.strava.com/api/v3/uploads/$(jq -r .id_str <<< "$STRAVA_UPLOAD") | jq
```

What the first test (14 December 2026) showed:
- The iPhone app shows the sets per exercise, total sets, reps and volume, and the muscle map drawn from the
  `exercise_type` values. Exercise names come from Strava, in the athlete's language (Polish here); the upload carries
  no names.
- Volume counts only sets with a `weight`: pull-ups without one add reps, not volume. `duration` sets show as time
  ("Plank, 2 sets, 1 min 45 s").
- The start time shows as `start_time` + `utc_offset` (16:00Z + 3600 → 17:00).
- A `start_time` in the future fails processing with only `"Error Processing Data"`.
- Uploading again with the same `external_id` returns the earlier upload (same `id`, its status), not a new one.
- The activity follows the athlete's privacy settings: followers see it in their feed.

The first real session uploaded with `workouterr.app` as the file's `creator.name` (24 December 2026, task 84) was accepted,
but Strava doesn't show the name. Its docs say that names are matched to a list of known devices. A form linked from its
[uploads docs](https://developers.strava.com/docs/uploads/) (Device Mapping) asks for a name to be added, but it names only TCX,
GPX and FIT files, not our JSON; the owner decided not to send it.

## 12. Email

The API sends its emails (password resets, email changes, …; `project-scope.md`, Transactional email) through Brevo's SMTP
relay, as `Workouterr <noreply@workouterr.app>` (`appsettings.json`, `Email`). Brevo's free plan sends 300 emails a
day. Locally and in the API tests Mailpit catches them instead (`api/CLAUDE.md`).

### Brevo account

1. Sign up at https://www.brevo.com with the owner's address; a new account can wait for Brevo's review before it
   may send.
2. Senders, domains & dedicated IPs → Domains → Add a domain: `workouterr.app`. Brevo lists the DNS records that
   authenticate it: a `brevo-code` `TXT` record (proves the domain is ours), DKIM records (`brevo1._domainkey`,
   `brevo2._domainkey`; they sign each email, so receivers can check it came from us unchanged) and a DMARC record.
   Add them as below, then press Authenticate.
3. Senders → Add a sender: `Workouterr`, `noreply@workouterr.app`. On an authenticated domain no confirmation email
   is needed (the address has no mailbox).
4. Transactional → Settings: open tracking and click tracking off. Open tracking adds an invisible image and click
   tracking rewrites links through Brevo; the scope keeps both out.
5. SMTP & API → SMTP: the login (`…@smtp-brevo.com`) and a new SMTP key named `workouterr-production`. Both go in the
   password manager; the key is shown once.

### DNS records at OVH

In the zone (section 3), with a TTL of 300 while setting up:

| Name                         | Type    | Value                                                         |
|------------------------------|---------|---------------------------------------------------------------|
| `workouterr.app`             | `TXT`   | `brevo-code:…`, copied from Brevo                             |
| `brevo1._domainkey`          | `CNAME` | copied from Brevo (`b1.….dkim.brevo.com.`)                    |
| `brevo2._domainkey`          | `CNAME` | copied from Brevo (`b2.….dkim.brevo.com.`)                    |
| `_dmarc`                     | `TXT`   | `v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com`            |
| `workouterr.app` (SPF)       | `TXT`   | `v=spf1 include:mx.ovh.com include:spf.brevo.com -all`        |

- **SPF** names the servers allowed to send for the domain. The zone already has OVH's
  (`v=spf1 include:mx.ovh.com -all`, for its mail service): edit that record and add `include:spf.brevo.com`. A domain
  may have only one SPF record; a second one makes both invalid.
- **DMARC** tells receivers what to do with an email that claims the domain but passes neither SPF nor DKIM for it:
  `p=none` only reports (Brevo collects the reports at `rua`). Once Brevo's reports show only Brevo and OVH sending,
  `p=quarantine` sends forged emails to spam.

Check from the Mac once the zone has refreshed (the local resolver can lag; `@1.1.1.1` asks Cloudflare's):

```sh
dig @1.1.1.1 +short TXT workouterr.app            # brevo-code and the one SPF record
dig @1.1.1.1 +short CNAME brevo1._domainkey.workouterr.app
dig @1.1.1.1 +short TXT _dmarc.workouterr.app
```

### Credentials on the server

`EMAIL_SMTP_USERNAME` and `EMAIL_SMTP_PASSWORD` (the SMTP key) in `~/workouterr/.env`, which `compose.yaml` hands to
the API as `Email__Username` and `Email__Password`; left out, the API runs but every email fails. Add them once, from
the Mac, like Strava's (section 11):

```zsh
read "EMAIL_SMTP_USERNAME?SMTP login: "; read -s "EMAIL_SMTP_PASSWORD?SMTP key: "; echo
printf "EMAIL_SMTP_USERNAME=%s\nEMAIL_SMTP_PASSWORD=%s\n" "$EMAIL_SMTP_USERNAME" "$EMAIL_SMTP_PASSWORD" \
  | ssh workouterr 'cat >> ~/workouterr/.env && ls -l ~/workouterr/.env'   # -rw------- 1 deploy deploy …
unset EMAIL_SMTP_PASSWORD
ssh workouterr 'cd ~/workouterr && docker compose up -d --wait'   # recreates the API with the new environment
```

### Test email

```sh
ssh workouterr 'cd ~/workouterr && docker compose run --rm api email test <address> [--language pl]'
```

It prints "Sent the test email." once Brevo has accepted it, or the reason it couldn't (exit code 1). In the inbox
(Gmail: ⋮ → Show original) the headers must read `SPF: PASS`, `DKIM: PASS` with domain `workouterr.app` and
`DMARC: PASS`, and the email must not be in spam.

### Links in emails

The links in emails (a password reset, an email change) start with `Email__AppUrl`, which `compose.yaml` sets to
`https://${WORKOUTERR_DOMAIN}`. There are no invites: accounts come from `user create` (section 8) since
task 60 (2026-12-21), whose migration dropped the `invites` table.

### Contact address

The privacy policy and the terms give `privacy@workouterr.app` for privacy requests and complaints
(`web/projects/workouterr/src/app/features/legal/legal-details.ts`), so the address must receive mail. The domain's
`MX` records still point at OVH's mail (section 3), so OVH can forward it: OVH Control Panel → Web Cloud → Emails →
`workouterr.app` → Redirection → Add a redirection from `privacy@workouterr.app` to the owner's inbox (a copy is not
kept at OVH). Check it by sending a message to the address from another account. Brevo only sends, so it is not
involved.

## 13. Security headers and dependency updates

Caddy sets the security headers (`deploy/Caddyfile`; the reasons are in its comments and in `project-scope.md`,
Operations → Production hardening), so they ship with the Caddy image and nothing on the server changes. After a
deploy that touches them:

```sh
curl -sI https://workouterr.app/ | grep -i -E '^(content-security-policy|strict-transport-security|x-content-type-options|referrer-policy|cross-origin-opener-policy|permissions-policy|server):'
```

Six lines, none of them `server`. A new third-party origin (a font, an image, an API the browser calls) needs its
CSP directive first, or the browser refuses it: the console names the directive.

Dependencies, once a month and whenever the vulnerability checks fail a deploy or a pull request (both scripts run in
`deploy.sh` and CI):

```sh
(cd api && dotnet list package --outdated --highest-minor)   # then raise the versions in the .csproj files
(cd web && npm outdated; npm update && npm audit)          # majors (the Latest column) are upgrades of their own
api/scripts/check-vulnerable-packages.sh && web/scripts/check-vulnerable-packages.sh
```

A new .NET patch also means `global.json` and the SDK image in `deploy/api.Dockerfile` (newest on
https://dotnet.microsoft.com/download/dotnet/10.0); the runtime image (`aspnet:10.0`) and `postgres:18` follow their
tags at every build, and the server's packages update themselves (`unattended-upgrades`).

## 14. Garmin

New Garmin activities show in the week (`project-scope.md`, Garmin). Nothing is configured: the owner's API key goes into
the database, encrypted, through the API's CLI.

1. Create a key at https://connect.garmin.com/app/settings/personalApiToken, for a year, and keep it in the password
   manager: Garmin shows it once.
2. From the Mac (`-t` gives the prompt a terminal, so the key stays off the screen):

   ```zsh
   ssh -t workouterr 'cd ~/workouterr && docker compose run --rm api garmin connect <email>'
   ```

The API syncs within a minute, then every 10 minutes; Settings shows a Garmin card with the last sync.

**Every year**: Garmin emails about a week before the key ends. Create a new one, run the same command, and delete the old
one in Garmin Connect. A key that ended stops the syncs, and the card says so; activities of the last 14 days, or since the
last good sync, arrive once it is replaced. Losing the `data-protection-keys` volume also means running it again.

To stop: `garmin disconnect <email>` in the same way (`--delete-activities` also deletes what was stored), then delete the
key in Garmin Connect. Before going back to an API from before task 65, disconnect with `--delete-activities`: that API
can't export Garmin activities.

## 15. Garmin watch

The owner's watch logs in with a token of its own (`project-scope.md`, Garmin watch). The database keeps only its hash.

1. On the Mac, make the token into a file outside the repository, readable by you only. The watch app is built with it:

   ```zsh
   (umask 077 && openssl rand -hex 32 > ~/.workouterr-watch-token)
   ```

2. Give it to the server. It goes in through the pipe (`-T`: no terminal), so it is in no command line, and the command
   doesn't print it, as the journal keeps what a command prints for 14 days:

   ```zsh
   ssh workouterr 'cd ~/workouterr && docker compose run --rm -T api watch token <email>' < ~/.workouterr-watch-token
   ```

   Sessions started on the watch get the time zone `Europe/Warsaw`; `--time-zone <IANA name>` sets another.

3. Check it. `-H @-` reads the header from the pipe, so the token isn't in the process list:

   ```zsh
   print -r -- "Authorization: Bearer $(<~/.workouterr-watch-token)" | curl -sS -H @- https://workouterr.app/api/watch/session
   ```

   The answer names the upcoming routine, the session in progress, or `NO_ACTIVE_PLAN`. A 401 means the server doesn't
   know the token.

4. Make the key that signs the app, once. Keep it, so later builds are signed with the same one:

   ```zsh
   (umask 077 && openssl genrsa 4096 | openssl pkcs8 -topk8 -nocrypt -outform DER -out ~/.workouterr-watch-key.der)
   ```

5. Build the app, from `watch/` (it needs Java and Garmin's Connect IQ SDK):

   ```zsh
   scripts/build.sh watch
   ```

6. Copy it: connect the watch over USB, stop Garmin Express's background service, which otherwise keeps the watch to itself
   (`pkill -f 'Garmin Express Service'`), and with OpenMTP copy `watch/build/watch/workouterr.prg` into the watch's
   `GARMIN/APPS` folder. Unplug it: Workouterr is among the watch's apps. An update goes the same way, over the old
   file, with no unsent sets on the watch.

The built file holds the token: whoever has it can log sets in the owner's name. Don't share it.

The token lasts until it is replaced (steps 1, 2, 5 and 6) or revoked. **When the watch is lost**,
revoke it: `docker compose run --rm api watch revoke <email>`, in the same way over SSH.

## Rebuilding

The server holds no state that the repo or the password manager can't restore, apart from the database itself, which
has no backup (Operations in `project-scope.md`): a new server starts with an empty database. To start over: create a
new server as above, point the DNS records at it, recreate `.env`, and deploy.
