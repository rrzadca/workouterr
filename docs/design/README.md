# Design

Mockups of the V1 web app made in Claude Design, in Polish, with fake data. They are the visual reference for the
Angular app: match their colours, fonts, layout and components, and build the code fresh (Angular templates,
Transloco keys, the app's own state). `project-scope.md` wins wherever the two disagree.

## Files

- `mockups.html`: the original export. Opens in a browser (it is a self-unpacking bundle of React, the screens and
  the assets).
- `tokens.css`: the design tokens, unchanged: palette, light and dark semantic colours (`[data-theme="dark"]`),
  type scale, spacing, control heights, radii, shadows, motion.
- `brand/`: logo files (full logo, mark and wordmark, in navy and teal).
- `components/`: the mockup's component library, compiled to plain `React.createElement` code, one file per
  component (`core/`, `forms/`, `feedback/`, `navigation/`, `workout/`).
- `guidelines/tailwind.config.js`: the mockup's Tailwind mapping of the tokens.
- `screens/`: readable JSX source of every screen. `data.jsx` is the fake data; `kit.jsx` holds the formatting
  helpers and small shared pieces (modal, set line, metric steppers, previous-numbers strip).

## Differences from the mockups

- **History as weeks** (task 121). The mockup's list of sessions beside the chosen one (`HistoryScreen.jsx`) is a card with a
  row per week, drawn as the start page's week card, and the details are in a dialog. From that screen only the session's
  details still apply.
- **Touch sizes.** The mockups are Mac density (28 px controls, 13 px body text). The app uses controls at least
  44 px tall: every button, input of one line and select is exactly 44 px, except on the login page. Body text is
  15–16 px and set values are larger.
- **Body text colour.** `tokens.css` defines `--text-body` as both a colour and a font size (the font size wins);
  the app names the colour `--text-default`.
- **No window chrome.** The macOS title bar goes; the sidebar stays for iPad landscape.
- **Edit forms in a dialog.** The mockups put a record's form beside its list (exercises, routines); the app opens
  every edit form in a dialog over the list.
- **The top bar and the footer stay.** On every page after login only the content between them scrolls (task 97); the
  mockups have no footer.
- **Settings in one column.** The mockup puts the settings cards in two columns; the app stacks them in one, at every
  screen size and no wider than the Home page's column: preferences (which also hold the display name and
  the email), body details, password, Strava, Garmin, export, delete account. All but the last expand and collapse, which
  the mockup's don't; only the preferences are expanded at first (task 134).
- **Theme toggle** moves from the title bar to the sidebar footer (sun / moon).
- **Routines start from the Routines page.** The mockup's start page lists every routine under the suggestion
  ("Inna rutyna"); the app leaves that card out and puts a Start button on each row of the Routines list.
- **Progress page.** The mockup's exercise select, bars and records of one exercise are replaced by two volume charts,
  of the sessions of each training plan ("Sessions volume", task 129) and of the chosen exercises ("Exercises volume", task 74), drawn like the Measures chart, the distance charts (tasks 75 and 87) and, first on the page, fitness and form (tasks 91 and 102); the "Personal records" list
  is gone too (task 76).
- **Dropped:** "Continue with Apple", "Remember me", pause on the rest timer.
- **Changed:** the end of a rest is a dialog, not a full-screen overlay; the rest timer gets +15 s / −15 s next to
  skip; the live session shows one exercise card at a time (the exercise list switches between them), and an
  exercise's note and mark move from its card into a dialog that opens after its last set. The card's target is text
  only, with no steppers: without history the first set sets it (until a set is logged), and every set changes on its
  own otherwise.
- **Not in the mockups** (designed from the existing components when built): the start page's week card (its days' marks: a tick on `--highlight` for a session, on `--accent` for only activities, task 133) and
  "This year" card (its header with previous / next is the week card's, task 110), the dialog with
  a session's or an activity's details over the start page and History (task 120: the mockup's history card's content, with the title and the
  buttons in place while it scrolls; an activity's charts in it, up to four low ones of heart rate, power, cadence and speed, tasks 124 and 125, have the look of the Progress page's charts, with the
  value at the touched moment in each header instead of a box, the average after the name, and an arrow, like the cards' in Settings, that collapses the chart, task 135; the average is a dashed line too, in the grey of the trend over bars, with radinf-ui's switch left of the arrow to hide it, without its text on a phone, task 136), the question before an activity is deleted (task 131: the session's), the dialog with the next training's exercises and targets, which the suggestion's
  "Details" button opens (task 122: the same frame, each row an exercise's name over its target),
  forgotten-session prompt, session summary, "new version" prompt, "check your inbox" and password reset screens, plan archive, editing marks and times in history, legal pages, the
  footer (task 89), the
  "Body details" card in Settings, the progress bar on its Garmin card (task 127: a low rounded bar, `--accent` on `--surface-active`), the Measures page (with the BMI's dialog, task 105) and the charts there and on the Progress page (the weight in kg, the measures in cm, the FTP in W/kg, and the distances of rides, with bars for their total, of rides by year, and of walks and runs, and fitness and form, whose lines differ by stroke instead of markers, the select of a calendar year beside the periods, radinf-ui's, on the Progress page's two charts of volume and those of distances, the select of a training plan before the periods on the sessions volume (task 130), and the dashed trend of the weight, the FTP, the rides by year and each plan's sessions volume; their colours are the `--chart-*` tokens of the app's `tokens.css`).
