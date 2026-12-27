---
task: 112
status: draft
---

# 112. Import the weights with a button

## Why

Task 111 built the import of the weights from Garmin as a command for the server, with a backup by hand before it. The owner found that way
didn't work for them and asked for a button on the Garmin card in Settings instead, which overrides all the existing weights
(2026-12-27).

## Today

- **The import** (`GarminWeightImport`, task 111) is deployed and has never run in production: the server's journal of 2026-12-27 has no run
  of the command. So the first tap on the button is also the first import of real data. The answer's format was checked with the
  owner's key; the storing was tested only against `FakeGarmin`.
- **Its rules**: everything Garmin has, one weight per date (the last of the day), one decimal, 20–400 kg, all or nothing. A date that Garmin
  doesn't have **keeps** the app's weights.
- **The Garmin card** shows only for the connected account: the last sync, "Sync now", a failed sync, a key that must be replaced. The
  import has no endpoint.
- **The Measures page** asks for its data on every visit, so it shows imported weights without more work.
- **A copy of the weights** can be had in Settings: "Export" holds them all (`bodyWeights`), but the app can't import it back.

## Behaviour

Written for the recommended answers below.

- The Garmin card has a second part, "Weights", with a line on what it does and the button **Import weights**.
- The button opens a dialog: all weights in Workouterr are deleted and replaced by Garmin's, and this can't be undone. **Cancel**,
  Escape and a tap outside change nothing; **Replace weights** starts the import.
- While it runs, the button shows that it is working and can't be tapped again. Then the card says how many weights were imported, and
  how many weighings were left out, if any. The message goes when the page is left.
- **Afterwards the app has exactly Garmin's weights**: one per date, by task 111's rules. Every other weight is gone, also one typed on a
  date that Garmin doesn't have.
- **FTP results stay.** One on a date without a weight in Garmin loses its W/kg and leaves the FTP chart, until a weight is added for that date.
- **All or nothing**: when Garmin can't be reached, refuses the key, asked for a pause, or sends something that can't be read, no weight
  changes and the card says why.
- **Garmin without any usable weight** changes nothing either: an empty answer never empties the app.
- With a key that must be replaced, the button isn't there, like "Sync now".
- Another import can be run at any time, with the same result: Garmin's weights only. Weights typed since are deleted again.
- The command `garmin import-weights` is gone.

## Acceptance criteria

- **AC-1** Given weights on dates Garmin has and on dates it doesn't, when the import runs, then exactly Garmin's weights are left.
  _(API test)_
- **AC-2** Given task 111's cases (last of the day, local date, one decimal, the limits, `AddedAt`), then they hold for the button's import.
  _(API test, moved from the command's)_
- **AC-3** Given FTP results on a date with and without a weight in Garmin, then both stay; the first has the W/kg of Garmin's weight, the
  second none. _(API test)_
- **AC-4** Given an answer without weighings, or with none inside the limits, then nothing changes and the answer says why. _(API test)_
- **AC-5** Given Garmin failing (500, 429, a timeout), a refused key, a paused connection or an unreadable weighing, then nothing changes,
  the answer names the reason, and the connection's row is as before. _(API test)_
- **AC-6** Given an account that isn't connected, then 404 and Garmin isn't asked; without a login, 401. _(API test)_
- **AC-7** Given another user's weights on the same dates, then they are untouched. _(API test)_
- **AC-8** Given a second import, then the weights are the same. _(API test)_
- **AC-9** Then the logs have the user's ID and counts, and no email, key, token, date or weight. _(API test)_
- **AC-10** Given the dialog, when it is cancelled, then nothing is sent; when confirmed, one request is, and the button is busy until the answer.
  _(web unit test)_
- **AC-11** Given an import that worked, then the card shows the counts; given each reason of AC-4 and AC-5, or no connection to Workouterr,
  then its own message, in both languages. _(web unit test)_
- **AC-12** Given a key that must be replaced, then there is no import button; given no connection, no card. _(web unit test)_
- **AC-13** The API's document only gains the new endpoint and its types. _(contract check)_
- **AC-14** On production, the owner downloads the export, taps the button and sees Garmin's weights on the Measures page. _(manual: needs
  the real key and history)_

## Out of scope

- A regular sync of the weights.
- Undoing an import, or importing the export's file.
- Sending weights to Garmin; body fat and the scale's other values.

## Decisions

From the owner (2026-12-27):

- A button on the Garmin card in Settings starts the import, in place of the command on the server.
- It overrides the existing weights (how far: Q1).

Found while writing, with no choice left:

- **An answer without weights changes nothing.** With Q1 a), it would otherwise delete everything.
- **The import still never writes the connection**, so a failed one doesn't stop or delay the activity sync.

## Open questions

### Q1. What happens to a weight on a date that Garmin doesn't have?

- **a) It is deleted too**: the app then has exactly Garmin's weights. A weight typed on such a date is gone for good, and an FTP result on that
  date loses its W/kg.
- **b) It stays**, as in task 111: only dates that Garmin has are replaced.

Recommendation: a), because "override all existing weights" says so. Choose b) if some weights were only ever typed into Workouterr and
should stay.

### Q2. What does the dialog say before the import?

- **a) A fixed warning**, that all weights are replaced and it can't be undone, with the advice to download the export first. One request to
  Garmin, one endpoint.
- **b) The counts first** (added, replaced, deleted), as the command did: Garmin is asked twice, and the dialog waits for it.

Recommendation: a), because with Q1 a) every weight goes whatever the counts are. With Q1 b), the counts say more, but a) still does.

### Q3. Does the command stay?

- **a) Removed**, with its steps in `docs/server-setup.md`: one way to import, one set of rules.
- **b) Kept**: two ways, which must both follow Q1.

Recommendation: a), because it was made for a single run that the button now does.

### Q4. How is task 111 closed?

- **a) Ticked as built**, its check on production (its AC-18) replaced by AC-14 here.
- **b) Left open** until the button has been used.

Recommendation: a), because its code is merged and is what the button runs, and an open 111 would be picked again by `/next-task`.

## Scope changes

To `project-scope.md`, when built:

- **Garmin → The weights, once**: the button and its dialog in place of the command, what is deleted, and an answer without weights.
- **Garmin → Garmin card**: the import of the weights.
- **Body measures**: "one-time import" becomes the import from the Garmin card.
