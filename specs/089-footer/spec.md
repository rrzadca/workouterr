---
task: 89
status: done
---

# 89. Footer

## Why

The privacy policy and the terms are linked from two places only, the login page and the end of Settings, and nothing
says who owns the app. A footer puts both links and a copyright line with a link to the owner's site, radinf.pl, in the
same place on every page (2026-12-25, the plan task).

## Today

- **The links**: `LegalLinks` shows "Privacy policy" and "Terms of service" under the login page's demo button and under
  the last card in Settings, in the same tab. They are plain text links, lower than the 44 px the scope asks of a control.
- **The consent page** links both texts in its first checkbox, in new tabs, so the ticks stay.
- **The legal pages** end with a link to the other text and start with one back to the app.
- **What scrolls** differs from page to page:

  | Pages                                                      | What scrolls                                        |
  | ---------------------------------------------------------- | --------------------------------------------------- |
  | Login, password, email change, consent, legal, unreachable | the window                                          |
  | Home, Exercises, Routines, Plans, Settings, live session   | the shell's `main`, the page's top bar with it      |
  | Progress, Measures                                         | a box under the top bar, which stays on screen      |
  | History                                                    | the list and the card, each on its own; no page end |

- **From one legal page to the other**: the second one opens scrolled to its end. Seen on 2026-12-25 in WebKit, at an
  iPad's and a phone's size: the router doesn't reset the window's scroll position.
- **radinf.pl** is not ready to be linked. On 2026-12-25 it refused connections over https, and over http showed OVH's
  "under construction" page.

## Behaviour

- The footer holds "Privacy policy", "Terms of service" and "© 2026 radinf.pl", in the language on screen. The year is the
  current one.
- It shows on every page: before login, after it, the live session and the consent page included, the legal pages, and the
  page for an unreachable server.
- It comes after the page's content. On a page that fits the screen it sits at the bottom of the screen; on a longer one it
  is reached by scrolling. It never covers anything.
- History has no page end, so there it is always on screen, under the list and the card, which get that much lower.
- The two legal links open in the same tab, as today. On the live session and the consent page they open in a new one, so a
  tap loses neither a value being typed nor a tick. "radinf.pl" is plain text for now (Q7).
- Each of the two links is at least 44 px tall. On a phone, the copyright line may go under the links.
- The login page, Settings and the legal pages lose the links they have now, so each page has them once. The consent
  page's checkbox keeps its own, as they are part of what is accepted.
- A legal page opens at its top, also from the other one. The browser's Back returns to where the reader was.

## Acceptance criteria

- **AC-1** Given the footer, then it links "Privacy policy" to `/privacy` and "Terms of service" to `/terms`, with
  their Polish titles in Polish; in the same tab, or in a new one where the page asks for it. _(web unit test)_
- **AC-2** Given the footer in any year, then it reads "© <that year> radinf.pl", as plain text. _(web unit test,
  with a set clock)_
- **AC-3** Given the shell, when a page that scrolls in `main` is open, the live session included, then the footer follows
  the page; when Progress, Measures or History is open, then the shell adds none, as the page has its own; and moving
  between the two kinds never leaves two or none. _(web unit test)_
- **AC-4** Given Progress or Measures, then the footer is the last thing in the page's scrolling box; given History, also
  while it loads, is empty or has failed, then the footer is under the list and the card. Each has it once. _(web unit
  test)_
- **AC-5** Given the login, password, email change, consent and unreachable pages, then each has the footer once. _(web
  unit test)_
- **AC-6** Given the login page, Settings or a legal page, then each legal link shows once. _(web unit test and end-to-end)_
- **AC-7** Given a page shorter than the screen, then the footer's bottom edge is at the bottom of the screen; given a
  longer one, then the footer is off screen until the page is scrolled to its end, and covers no content there.
  _(end-to-end: on the login page, Routines without a routine, Exercises, Progress and a legal page; iPad both ways and
  phone)_
- **AC-8** Given an iPad or a phone, then each footer link is at least 44 px tall and nothing is wider than the screen, in
  English and Polish, in the light and the dark theme. _(end-to-end)_
- **AC-9** Given `/privacy` scrolled to its end, when the terms are opened from the footer, then they show from their top;
  when Back is pressed, then the policy is where it was left. _(end-to-end)_
- **AC-10** Given Progress, Measures and the live session, then their layout and scrolling are as before, apart from the
  footer at the end: the live session's rest timer and exercise list still stay on screen. _(the existing end-to-end tests,
  and the iPad checklist after the deploy)_
- **AC-11** Dropped on 2026-12-25 with the link (Q7): `https://radinf.pl` no longer has to answer before the merge. It
  does before "radinf.pl" becomes a link, without a certificate warning.
- **AC-12** Given the live session or the consent page, when a legal link in the footer is tapped, then the text opens in a
  new tab and the page keeps what was typed or ticked. _(end-to-end)_
- **AC-13** Given History with more entries than fit, on an iPad both ways and a phone both ways, then the footer is on
  screen whole, and the list and the card still scroll on their own above it. _(end-to-end)_

## Out of scope

- The site at radinf.pl itself: its content, hosting and certificate.
- The legal texts. They don't change, so `legalVersion` stays and nobody is asked for consent again.
- Emails.
- The scroll position when moving between pages in the shell.

## Decisions

From the plan (2026-12-25):

- The footer is one component, web only. It has the links to `/privacy` and `/terms` and the copyright line with a link to
  https://radinf.pl.

Following from what was found, with no choice left:

- The scroll position on the legal pages is fixed here, as the footer makes going from the end of one text to the other the
  usual way.
- On Progress and Measures the footer goes inside the page's scrolling box. Placed after the page in `main`, it would add a
  second scrollbar around the first.

From the owner's answers (2026-12-25):

- Q1: every page shows the footer, the live session, the consent page and the unreachable page too. Rejected: leaving it out
  where a wrong tap costs something. The new tab on the live session and the consent page follows from this: it keeps
  the tap from costing anything.
- Q2: History shows it too, always on screen under the list and the card. Accepted: about 60 px less for both, more on an
  upright phone. Rejected: letting the whole page scroll, as a long history would push the card out of sight.
- Q3: on every other page it is at the end of the content, or at the bottom of the screen on a short page.
- Q4: it replaces the links on the login page, in Settings and at the end of the legal pages.
- Q5: the line reads "© <current year> radinf.pl", the year from the device's clock.
- Q6: radinf.pl opens in a new tab, once it is a link.
- Q7: built now, merged once https://radinf.pl answers, as the merge deploys. If the site is far off, "radinf.pl" goes live
  as plain text and becomes a link later. Later that day the site still refused connections, so the owner chose the plain
  text.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- Non-functional requirements → Privacy: the public pages `/privacy` and `/terms` are linked from the footer of every
  page, instead of "from the login page and from Settings", and from the consent page's checkbox.
- Non-functional requirements, add: **Footer** (task 89): the links to the privacy policy and the terms, and "© <current
  year> radinf.pl", plain text until https://radinf.pl answers, then a link to it in a new tab. At the end of the page's content, or at the bottom of the
  screen on a short page; on History always on screen. On every page; on the live session and the consent page its legal
  links open in a new tab.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** One component, `PageFooter`, placed by the frames the pages already sit in: the shell, `AuthLayout`, and
the legal and unreachable pages, which have none. In the shell it shows by default, so a new page gets it without doing
anything. A route whose page scrolls in its own box says in its `data` that the page places the footer itself. The
bottom of a short page is plain CSS: the scrolling element becomes a flex column and the footer takes `margin-top:
auto`.

**Changes** (under `web/projects/workouterr/src/app/`)

- `layout/page-footer/`: the component, its template and its spec. It takes over from `features/legal/legal-links/`,
  which is deleted with its spec.
- `public/i18n/en.json`, `pl.json`: the "© {{year}}" text. The links' titles keep their keys under `legalPage`.
- `app.routes.ts`: `data: { ownFooter: true }` on History, Progress and Measures; `data: { legalLinksInNewTab: true }`
  on the live session.
- `layout/shell/`: shows the footer after the outlet unless the open route has `ownFooter`, read when the outlet
  activates a page, and passes `legalLinksInNewTab` on. `main` is a flex column only while the footer shows: as one, it
  would break the full height of the pages that scroll in their own box.
- `features/progress/progress.html`, `features/measures/measures.html`: the footer at the end of the scrolling box.
- `features/history/history.html`: the footer as the last row of the page's column, outside both scrolling areas.
- `layout/auth-layout/`: the footer under the form's column, with an input that the consent page uses to open the legal
  links in a new tab.
- `features/legal/legal-page.*`: the footer after `main`, in place of the link to the other text.
  `features/unreachable/`: the footer after `main`.
- `features/login/`, `features/settings/settings.*`: `LegalLinks` goes.
- `app.config.ts`: `withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })`. It moves only the window, so the
  shell's pages, which scroll inside it, aren't affected.
- `e2e/footer.spec.ts`: AC-6 to AC-9, AC-12 and AC-13. `e2e/legal-links.spec.ts` moves into it.
- `web/CLAUDE.md`: the legal pages' note, and one on the footer and the routes' `data`. `docs/design/README.md`: the
  footer among what isn't in the mockups. `project-scope.md`: the scope changes above.

**Order of work**, each step ending green, its tests first: 1. `PageFooter` (AC-1, AC-2); 2. the shell and the routes
(AC-3), then Progress, Measures and History (AC-4); 3. `AuthLayout`, consent, the legal and the unreachable page, and
the old links go (AC-5, AC-6); 4. the scroll position (AC-9); 5. the other end-to-end tests (AC-7, AC-8, AC-12, AC-13);
6. the notes and the scope; 7. `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e` (AC-10).

**Deploy and risks**: no migration or configuration. The merge doesn't wait for https://radinf.pl:
"radinf.pl" is plain text for now (Q7).

- The shell's `main` holds every page after login, so a mistake there shows everywhere. The existing end-to-end tests of
  History, the charts and the live session cover it.
- The live session's own code doesn't change, but the shell around it does, and it gets the footer: run `/ipad-check`
  after the deploy.
- On a phone held sideways, History's list and card get low. AC-13 shows whether they stay usable.
