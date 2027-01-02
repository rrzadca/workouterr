---
task: 134
status: approved
---

# 134. Expandable settings cards

## Why

Settings is a long page, and most visits need one card of it. The owner asked on 2027-01-02 for a shorter page, where each card opens when it is needed. Preferences stays open, as the card used most, and "Delete account"
stays as it is.

## Today

The page (`/settings`) stacks up to seven cards in one column:

| Card           | Shown to                                     | Today                 | After this task       |
| -------------- | -------------------------------------------- | --------------------- | --------------------- |
| Preferences    | everyone                                     | always open           | expandable, open      |
| Body details   | everyone                                     | always open           | expandable, collapsed |
| Password       | everyone but demos                           | expandable, collapsed | unchanged             |
| Strava         | everyone, when the server has Strava         | expandable, collapsed | also opens by itself  |
| Garmin         | the account connected on the server          | always open           | expandable, collapsed, also opens by itself |
| Your data      | everyone                                     | expandable, collapsed | unchanged             |
| Delete account | everyone but demos                           | always open           | unchanged             |

- **How a card expands.** `rad-card` of radinf-ui does it: a 44 px button with an arrow at the right of the header. A collapsed card keeps its header (the title, and the description where the header has one). What is under it
  stays on the page, hidden, and can't be reached by the keyboard or a screen reader.
- **Garmin is always open on purpose**, so that a key that must be replaced, or a failed sync, is seen.
- **Strava hides its messages.** The request to reconnect is inside the collapsed card. So is the outcome of connecting: the browser comes back from Strava's page to a collapsed card that says nothing.
- **That outcome also stays too long.** It is kept until the card's next action or a reload of the app, so it shows again on later visits to Settings.
- **Two links lead to Settings for one field of Body details**: the BMI's tile on Measures without a height, and the fitness chart's hint on Progress without a resting heart rate. Both open the top of the page.

## Behaviour

- Settings opens with Preferences expanded and every other card collapsed to its header. "Delete account" has no arrow and is always whole.
- The arrow expands or collapses a card. Several can be open at once.
- What is typed in a card is still there after collapsing and expanding it. Leaving the page drops it, as today.
- The Garmin card opens by itself when its key must be replaced, its last sync failed, or a sync or an import of the weights just failed.
- The Strava card opens by itself when it must be reconnected, when the browser has just come back from Strava's page (connected or not), or when one of its actions failed.
- A card that opened by itself can be collapsed, and stays so until the next visit or a new problem. It never collapses by itself, also once the problem is gone.
- The BMI's tile and the fitness chart's hint open Settings with Body details expanded, in view, its title focused. Coming back from Strava's page does the same with the Strava card.
- Strava's outcome shows on one visit: it is gone once the user leaves Settings.
- Each visit starts the same, whatever was open before.

## Acceptance criteria

- **AC-1** Given a regular user with every card, when Settings opens with nothing wrong, then Preferences is expanded and Body details, Password, Strava, Garmin and Your data are collapsed. _(web unit test)_
- **AC-2** Given the same page, then "Delete account" has no button to collapse it, and its own button can be used. _(web unit test)_
- **AC-3** Given a demo, then Preferences is expanded, Body details and Your data are collapsed, and there is no Password or Delete account card. _(web unit test)_
- **AC-4** Given Preferences or Body details, when its arrow is tapped twice, then it is back as it was, and something typed in it and not saved is still there. _(web unit tests)_
- **AC-5** Given a Garmin key that must be replaced, or a failed last sync, when Settings opens, then the Garmin card is expanded with its message. _(web unit test)_
- **AC-6** Given a collapsed Garmin card, when a sync or an import that was running fails, then the card expands with the message. _(web unit test)_
- **AC-7** Given a Garmin card that opened by itself, when the user collapses it and its state is read again with the same problem, then it stays collapsed. _(web unit test)_
- **AC-8** Given a Garmin card that opened for a failed sync, when a new sync succeeds, then the message goes and the card stays expanded. _(web unit test)_
- **AC-9** Given a Strava connection that must be renewed, when Settings opens, then the Strava card is expanded with "reconnect". _(web unit test)_
- **AC-10** Given the browser comes back from Strava's page, connected, declined or refused, then the Strava card is expanded with the outcome, in view, its title focused. _(web unit test)_
- **AC-11** Given that outcome was shown, when the user leaves Settings and returns, then the outcome is gone and the card is collapsed. _(web unit test)_
- **AC-12** Given no height, when the BMI's tile is tapped, then Settings opens with Body details expanded, in view, its title focused; the same for the fitness chart's hint without a resting heart rate. On the iPad and on a
  phone, with the top bar still in place. _(end-to-end; web unit tests for the two links)_
- **AC-13** Given cards expanded or collapsed by the user, when they leave Settings and return by the sidebar, then the page is as in AC-1. _(end-to-end)_
- **AC-14** Given Settings opened from the sidebar, then only Preferences is expanded; when Body details is expanded and a height saved, then the height is there after a reload. _(end-to-end)_
- **AC-15** Given every card expanded, then each control is still 44 px high, the three new arrows too. _(end-to-end: the existing check of the control sizes, with the Garmin card added)_

## Out of scope

- Tapping the whole header to expand a card. Only the arrow does, as in the three cards that expand today; the rest would be a change in radinf-ui.
- A message that arrives in a collapsed Password, Your data or Body details card, when it was collapsed while its request ran. It is there when the card is expanded again, as today.
- The sections inside the Strava and Garmin cards (the archive, the earlier recordings), which don't collapse on their own.
- Any sign of these problems outside Settings, such as a mark on the sidebar's link.

## Decisions

From the plan (2027-01-02): Preferences is expanded at first and the others collapsed; "Delete account" doesn't change; `rad-card`'s own `expandable` is used.

Settled by the owner (2027-01-02), each as recommended:

- **A card with a problem opens by itself**, instead of a mark in its header, which is easier to miss. These problems are rare, and they stop activities from arriving or sessions from being sent. A session that couldn't be
  uploaded to Strava doesn't open the card: it stays "the last upload" until the next session, and nothing in the card fixes it.
- **The links for a missing height or heart rate lead to Body details**, expanded, in view, its title focused; the way back from Strava's page does the same with the Strava card. Not to the field itself, as Safari on the
  iPad often doesn't show the keyboard when a page moves the cursor by itself.
- **The page doesn't remember which cards were open**, as the short page is the point of the task.

Found while writing this spec (2027-01-02), with no real alternative:

- **Strava's outcome is cleared on leaving Settings.** Without that, the card would open by itself on every later visit, for a connection made long before.
- **The earlier recordings don't open the Garmin card** while their files are downloaded: it can take days and needs nothing from the user. The count is still read every minute while the card is collapsed, so it is right when
  the card is expanded.
- **Body details keeps its explanation inside the card**, not in the header: it is about 50 words, which would take back much of the height this task saves.

## Open questions

None: the owner settled the three on 2027-01-02 (Decisions).

## Scope changes

To apply to `project-scope.md` when built:

- **Non-functional requirements**, at "The settings page stacks its cards in one column": add "Every card but "Delete account" can be expanded and collapsed (task 134, 2027-01-02). Preferences is expanded at first, the others
  collapsed, on every visit; what was open isn't remembered".
- **Accounts → Body details**: add "The card is collapsed at first; the links for a missing height (the BMI) or resting heart rate (the fitness chart) open it".
- **Strava → Connection**: add "The card opens by itself when it must be reconnected, when one of its actions failed, and on the way back from Strava's page, whose outcome shows on that visit only".
- **Garmin → Garmin card**: add "Collapsed at first, it opens by itself when the key must be replaced or a sync or an import failed".
- **Progress → Fitness and form** and **Body measures**: "a link to Settings" and "it opens Settings" become a link to, and opening, Body details in Settings.

## Plan

A small task (web only, no API or schema change), so the plan is here.

**Approach**

- **Preferences**: `[expandable]="true"` is enough, as `rad-card` starts expanded.
- **Cards that open by themselves**: each holds its own `expanded` signal, bound both ways, `[(expanded)]="expanded"`. It is a `linkedSignal` over a `computed` boolean, "needs attention": it becomes true when that does, and
  otherwise keeps its value. As a `computed` passes on only a changed value, reading the same problem again doesn't reopen a card the user collapsed (AC-7).
- **The links**: `/settings#body-details`, with the router's `fragment`. The page reads it and tells the card through an input, so the card doesn't depend on the router. Rejected: a query parameter, which reads like a filter, and
  the router's state, which a link opened in a new tab loses.
- **In view and focused**: one small helper in the settings folder scrolls a card to the top of the page's box and focuses its title, once, after the card is rendered. Body details and Strava use it. The cards above them don't
  change height while the page loads, so the place holds.

**Changes**

- `preferences-card/preferences-card.html`: `expandable`.
- `body-details-card/`: `expandable`, the input, its `expanded`, the focusable title.
- `garmin-card/`: `expandable`, its `expanded`, and the component's comment ("Always open").
- `strava-card/`: its `expanded`, the focusable title, and the notice cleared when the card is destroyed.
- `settings.ts` and `settings.html`: the fragment, and the input.
- `measures/bmi-tile/bmi-tile.html`, `progress/fitness-card/fitness-card.html`: the fragment on the links.
- `e2e/`: a new `settings.spec.ts`. Changed, as they use a card that is now collapsed or expect the address `/settings`: `measures.spec.ts`, `progress.spec.ts`, `garmin-card.spec.ts` and `control-sizes.spec.ts`.
  `page-frame.spec.ts` needs Settings to be higher than the screen, which is checked with the shorter page.
- Docs: `project-scope.md` (above), `settings/CLAUDE.md`, `measures/CLAUDE.md` and `web/CLAUDE.md` (the links), `docs/design/README.md` ("Settings in one column") and `docs/server-setup.md` (the Garmin card's last sync is
  seen once the card is expanded).

**Tests**

| Criterion     | Where                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| AC-1 to AC-3  | `settings.spec.ts`, with Strava and Garmin answering as connected                             |
| AC-4          | `preferences-card.spec.ts`, `body-details-card.spec.ts`                                       |
| AC-5 to AC-8  | `garmin-card.spec.ts`                                                                         |
| AC-9 to AC-11 | `strava-card.spec.ts`                                                                         |
| AC-12         | `bmi-tile.spec.ts`, `fitness-card.spec.ts`; `e2e/measures.spec.ts` and `e2e/progress.spec.ts` |
| AC-13, AC-14  | `e2e/settings.spec.ts`, new                                                                   |
| AC-15         | `e2e/control-sizes.spec.ts`                                                                   |

**Order of work**, each step with its tests first and ending with the unit tests passing:

1. Preferences, Body details and the page's first state (AC-1 to AC-4).
2. Garmin, then Strava (AC-5 to AC-11).
3. The links, the scroll and the focus (AC-12).
4. The end-to-end tests, changed and new (AC-12 to AC-15).
5. The scope and the notes, then `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks.** Nothing to migrate or configure, and a rollback needs nothing. The session screen doesn't change, so `/ipad-check` isn't due. Unit tests run without a layout, so they can only check that the scroll was asked
for; the end-to-end tests check where the card ends up, in Playwright's browser and not on a real iPad.
